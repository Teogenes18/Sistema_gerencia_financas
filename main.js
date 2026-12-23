const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const { getDataDirectory, prepareDatabaseFile } = require('./src/server/database/location');

// O banco fica na pasta de dados do usuário (no Windows, %APPDATA%\gerencia-financas\data),
// e não na pasta do aplicativo, que é somente leitura depois de instalado e é
// substituída a cada atualização. Precisa ser definido antes de carregar
// ./src/server/database, que lê FINANCE_DB_STORAGE ao ser carregado.
// Se a variável já vier definida (testes ou depuração), ela é respeitada.
if (!process.env.FINANCE_DB_STORAGE) {
  try {
    const { path: databasePath, migratedFrom } = prepareDatabaseFile({
      dataDir: getDataDirectory(app.getPath('appData')),
      legacyPath: path.join(__dirname, 'finance.sqlite')
    });
    process.env.FINANCE_DB_STORAGE = databasePath;

    if (migratedFrom) {
      console.info(`Banco de dados copiado de ${migratedFrom} para ${databasePath}. O arquivo antigo foi mantido.`);
    }
  } catch (error) {
    console.error('Erro ao preparar o banco de dados:', error);
    dialog.showErrorBox(
      'Erro ao abrir os dados',
      `Não foi possível preparar o banco de dados do aplicativo.\n\n${error.message}`
    );
    // Encerra antes de carregar o módulo do banco, para não abrir um banco no local errado.
    process.exit(1);
  }
}

const { initializeDatabase } = require('./src/server/database');
const {
  bankController,
  categoryController,
  importController,
  transactionController,
  userController
} = require('./src/server/controllers');
const session = require('./src/server/session');

let mainWindow;
const dbReady = initializeDatabase();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    icon: path.join(__dirname, 'assets', 'logo.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  const isDev = process.env.NODE_ENV === 'development';
  const devtoolsDisabled = process.env.DISABLE_DEVTOOLS === 'true';

  if (isDev) {
    mainWindow.loadURL('http://localhost:1234');
    if (!devtoolsDisabled) mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
  }
}
/**
 * Canais de IPC entre as telas e o back-end.
 *
 * De quem são os dados é decidido AQUI, pela sessão registrada no login
 * (src/server/session.js). As telas não enviam o usuário, e qualquer
 * identificador de usuário que chegue nos argumentos é ignorado de propósito:
 * uma tela não pode pedir os dados de outra pessoa.
 */
function registerIpcHandlers() {
  const current = () => session.requireSession();

  // Conta e sessão
  ipcMain.handle('registerUser', async (event, user) => {
    return userController.registerUser(user);
  });

  ipcMain.handle('loginUser', async (event, credentials) => {
    const result = await userController.loginUser(credentials);
    if (!result.success) {
      session.clearSession();
      return result;
    }
    session.setSession({ userId: result.userId, workspaceId: result.workspaceId });
    // O workspace fica só no processo principal; as telas não precisam dele.
    const { workspaceId, ...forRenderer } = result;
    return forRenderer;
  });

  ipcMain.handle('logoutUser', async () => {
    session.clearSession();
    return { success: true };
  });

  ipcMain.handle('checkUserExists', async () => {
    return userController.checkUserExists();
  });

  // Categorias: as 8 padrão (comuns a todos) e as próprias do workspace
  ipcMain.handle('listCategories', async () => {
    return categoryController.listCategories(current());
  });

  ipcMain.handle('addCategory', async (event, category) => {
    return categoryController.addCategory(current(), category);
  });

  ipcMain.handle('renameCategory', async (event, { id, name }) => {
    return categoryController.renameCategory(current(), id, { name });
  });

  ipcMain.handle('deleteCategory', async (event, { id, replacementId }) => {
    return categoryController.deleteCategory(current(), id, { replacementId });
  });

  // Bancos
  ipcMain.handle('addBank', async (event, bank) => {
    return bankController.addBank(current(), bank);
  });

  ipcMain.handle('listBanks', async () => {
    return bankController.listBanks(current());
  });

  ipcMain.handle('setBankStatus', async (event, id) => {
    return bankController.setBankStatus(current(), id);
  });

  ipcMain.handle('updateBank', async (event, { id, changes }) => {
    return bankController.updateBank(current(), id, changes);
  });

  ipcMain.handle('deleteBank', async (event, { id, options }) => {
    return bankController.deleteBank(current(), id, options);
  });

  // Transações
  ipcMain.handle('addTransaction', async (event, tx) => {
    return transactionController.addTransaction(current(), tx);
  });

  ipcMain.handle('listTransactions', async () => {
    return transactionController.listTransactions(current());
  });

  ipcMain.handle('delete-transaction', async (event, { id }) => {
    return transactionController.deleteTransaction(current(), id);
  });

  ipcMain.handle('updateTransactionStatus', async (event, { id, status }) => {
    try {
      return await transactionController.updateTransactionStatus(current(), id, status);
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      return { success: false, message: 'Erro ao atualizar status.' };
    }
  });

  ipcMain.handle('updateTransaction', async (event, { id, updates }) => {
    try {
      return await transactionController.updateTransaction(current(), id, updates);
    } catch (error) {
      console.error('Erro ao atualizar transação:', error);
      return { success: false, message: 'Erro ao atualizar transação.' };
    }
  });

  // Importação
  ipcMain.handle('validateImportFile', async (event, transactions) => {
    try {
      return await importController.validateImportFile(transactions);
    } catch (error) {
      console.error('Erro ao validar arquivo:', error);
      return { success: false, message: 'Erro ao validar arquivo.' };
    }
  });

  ipcMain.handle('checkImportDuplicates', async (event, { transactions, bankId }) => {
    try {
      return await importController.checkImportDuplicates(current(), transactions, bankId);
    } catch (error) {
      console.error('Erro ao procurar transações repetidas:', error);
      return { success: false, message: 'Erro ao procurar transações repetidas.', duplicates: [] };
    }
  });

  ipcMain.handle('importTransactions', async (event, { transactions, bankId, options }) => {
    try {
      return await importController.importTransactions(current(), transactions, bankId, {
        importDuplicates: Boolean(options && options.importDuplicates)
      });
    } catch (error) {
      console.error('Erro ao importar transações:', error);
      return { success: false, message: 'Erro ao importar transações.' };
    }
  });
}

dbReady
  .then(() => app.whenReady())
  .then(() => {
    registerIpcHandlers();
    createWindow();
  })
  .catch(async error => {
    console.error('Erro ao inicializar a aplicação:', error);
    // Sem esta mensagem o app simplesmente não abriria, sem explicar o motivo.
    await app.whenReady();
    dialog.showErrorBox(
      'Erro ao abrir os dados',
      'Não foi possível abrir ou atualizar o banco de dados do aplicativo.\n\n' +
        `${error.message}\n\n` +
        `Seus dados não foram apagados. Se uma atualização do banco estava sendo aplicada, ` +
        `há uma cópia de segurança em:\n${path.join(path.dirname(process.env.FINANCE_DB_STORAGE), 'backups')}`
    );
    app.quit();
  });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  dbReady
    .then(() => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    })
    .catch(error => {
      console.error('Erro ao reativar a aplicação:', error);
    });
});
