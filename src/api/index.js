/**
 * Ponte entre as telas e o processo principal do Electron.
 *
 * `window.api` é criado pelo preload.js. Fora do Electron (por exemplo, no
 * navegador) ele não existe, e cada chamada falha com PlatformUnavailableError;
 * o app mostra então uma tela explicando como abri-lo (ver src/platform).
 *
 * Nenhuma chamada envia o usuário: o processo principal sabe quem está
 * conectado pela sessão aberta no login.
 */
export class PlatformUnavailableError extends Error {
  constructor(methodName) {
    super(`A API "${methodName}" só está disponível no aplicativo desktop (Electron).`);
    this.name = 'PlatformUnavailableError';
  }
}

export const isElectronAvailable = () =>
  typeof window !== 'undefined' && window.__ELECTRON__ === true && typeof window.api === 'object' && window.api !== null;

const call = (methodName, ...args) => {
  if (!isElectronAvailable() || typeof window.api[methodName] !== 'function') {
    return Promise.reject(new PlatformUnavailableError(methodName));
  }
  return window.api[methodName](...args);
};

export const apiClient = {
  registerUser: (user) => call('registerUser', user),
  loginUser: (credentials) => call('loginUser', credentials),
  logoutUser: () => call('logoutUser'),
  checkUserExists: () => call('checkUserExists'),
  listCategories: () => call('listCategories'),
  addCategory: (category) => call('addCategory', category),
  renameCategory: (id, name) => call('renameCategory', id, name),
  deleteCategory: (id, replacementId) => call('deleteCategory', id, replacementId),
  listBanks: () => call('listBanks'),
  addBank: (bank) => call('addBank', bank),
  setBankStatus: (id) => call('setBankStatus', id),
  updateBank: (id, changes) => call('updateBank', id, changes),
  deleteBank: (id, options) => call('deleteBank', id, options),
  listTransactions: () => call('listTransactions'),
  addTransaction: (transaction) => call('addTransaction', transaction),
  updateTransaction: (id, updates) => call('updateTransaction', id, updates),
  updateTransactionStatus: (id, status) => call('updateTransactionStatus', id, status),
  deleteTransaction: (id) => call('deleteTransaction', id),
  createBackup: () => call('createBackup'),
  chooseBackupToRestore: () => call('chooseBackupToRestore'),
  restoreBackup: (token) => call('restoreBackup', token),
  validateImportFile: (transactions) => call('validateImportFile', transactions),
  checkImportDuplicates: (transactions, bankId) => call('checkImportDuplicates', transactions, bankId),
  importTransactions: (transactions, bankId, options) => call('importTransactions', transactions, bankId, options),
  cloudStatus: () => call('cloudStatus'),
  cloudSignUp: (credentials) => call('cloudSignUp', credentials),
  cloudSignIn: (credentials) => call('cloudSignIn', credentials),
  cloudSignOut: () => call('cloudSignOut'),
  cloudSyncNow: () => call('cloudSyncNow'),
  cloudResendAll: () => call('cloudResendAll'),
  cloudChangePassword: (passwords) => call('cloudChangePassword', passwords),
  cloudDeleteAccount: (confirmation) => call('cloudDeleteAccount', confirmation),
  openHelpLink: (name) => call('openHelpLink', name)
};

export default apiClient;
