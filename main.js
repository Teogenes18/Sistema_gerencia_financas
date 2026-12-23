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
  transactionController,
  userController
} = require('./src/server/controllers');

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
function registerIpcHandlers() {
  ipcMain.handle('addTransaction', async (event, tx) => {
    return transactionController.addTransaction(tx);
  });

  ipcMain.handle('listTransactions', async (event, userEmail) => {
    return transactionController.listTransactions(userEmail);
  });

  ipcMain.handle('delete-transaction', async (event, payload) => {
    return transactionController.deleteTransaction(payload);
  });

  ipcMain.handle('addBank', async (event, bank) => {
    return bankController.addBank(bank);
  });

  ipcMain.handle('listBanks', async () => {
    const { bankController: bc } = require('./src/server/controllers');
    return bc.listBanks();
  });

  ipcMain.handle('registerUser', async (event, user) => {
    return userController.registerUser(user);
  });

  ipcMain.handle('loginUser', async (event, credentials) => {
    return userController.loginUser(credentials);
  });

  ipcMain.handle('checkUserExists', async () => {
    return userController.checkUserExists();
  });

  ipcMain.handle('listCategories', async () => {
    const { categoryController } = require('./src/server/controllers');
    return require('./src/server/controllers').categoryController.listCategories();
  });

  ipcMain.handle('setBankStatus', async (event, id) => {
    const { bankController } = require('./src/server/controllers');
    return bankController.setBankStatus(id);
  });

  ipcMain.handle('updateTransactionStatus', async (event, { id, userEmail, status }) => {
    try {
      const { transactionController } = require('./src/server/controllers');
      const result = await transactionController.updateTransactionStatus(id, userEmail, status);
      return result;
    } catch (error) {
      console.error('Erro ao atualizar status:', error);
      return { success: false, message: 'Erro ao atualizar status.' };
    }
  });

  ipcMain.handle('updateTransaction', async (event, { id, userEmail, updates }) => {
    try {
      const { transactionController } = require('./src/server/controllers');
      const result = await transactionController.updateTransaction(id, userEmail, updates);
      return result;
    } catch (error) {
      console.error('Erro ao atualizar transação:', error);
      return { success: false, message: 'Erro ao atualizar transação.' };
    }
  });

  ipcMain.handle('validateImportFile', async (event, transactions) => {
    try {
      const { importController } = require('./src/server/controllers');
      return importController.validateImportFile(transactions);
    } catch (error) {
      console.error('Erro ao validar arquivo:', error);
      return { success: false, message: 'Erro ao validar arquivo.' };
    }
  });

  ipcMain.handle('importTransactions', async (event, { userEmail, transactions, bankId }) => {
    try {
      const { importController } = require('./src/server/controllers');
      return importController.importTransactions(userEmail, transactions, bankId);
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
