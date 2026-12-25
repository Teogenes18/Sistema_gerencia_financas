const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('__ELECTRON__', true);

// Nenhum canal recebe o usuário: o processo principal usa a sessão aberta no
// login (src/server/session.js) para decidir de quem são os dados.
contextBridge.exposeInMainWorld('api', {
  registerUser: (user) => ipcRenderer.invoke('registerUser', user),
  loginUser: (credentials) => ipcRenderer.invoke('loginUser', credentials),
  logoutUser: () => ipcRenderer.invoke('logoutUser'),
  checkUserExists: () => ipcRenderer.invoke('checkUserExists'),
  listCategories: () => ipcRenderer.invoke('listCategories'),
  addCategory: (category) => ipcRenderer.invoke('addCategory', category),
  renameCategory: (id, name) => ipcRenderer.invoke('renameCategory', { id, name }),
  deleteCategory: (id, replacementId) => ipcRenderer.invoke('deleteCategory', { id, replacementId }),
  listBanks: () => ipcRenderer.invoke('listBanks'),
  addBank: (bank) => ipcRenderer.invoke('addBank', bank),
  setBankStatus: (id) => ipcRenderer.invoke('setBankStatus', id),
  updateBank: (id, changes) => ipcRenderer.invoke('updateBank', { id, changes }),
  deleteBank: (id, options) => ipcRenderer.invoke('deleteBank', { id, options }),
  listTransactions: () => ipcRenderer.invoke('listTransactions'),
  addTransaction: (tx) => ipcRenderer.invoke('addTransaction', tx),
  updateTransaction: (id, updates) => ipcRenderer.invoke('updateTransaction', { id, updates }),
  updateTransactionStatus: (id, status) => ipcRenderer.invoke('updateTransactionStatus', { id, status }),
  deleteTransaction: (id) => ipcRenderer.invoke('delete-transaction', { id }),
  createBackup: () => ipcRenderer.invoke('createBackup'),
  chooseBackupToRestore: () => ipcRenderer.invoke('chooseBackupToRestore'),
  restoreBackup: (token) => ipcRenderer.invoke('restoreBackup', token),
  validateImportFile: (transactions) => ipcRenderer.invoke('validateImportFile', transactions),
  checkImportDuplicates: (transactions, bankId) => ipcRenderer.invoke('checkImportDuplicates', { transactions, bankId }),
  importTransactions: (transactions, bankId, options) => ipcRenderer.invoke('importTransactions', { transactions, bankId, options }),
  // Nuvem: os tokens de login ficam no processo principal; aqui só passam e-mail e senhas digitados.
  cloudStatus: () => ipcRenderer.invoke('cloudStatus'),
  cloudSignUp: (credentials) => ipcRenderer.invoke('cloudSignUp', credentials),
  cloudSignIn: (credentials) => ipcRenderer.invoke('cloudSignIn', credentials),
  cloudSignOut: () => ipcRenderer.invoke('cloudSignOut'),
  cloudSyncNow: () => ipcRenderer.invoke('cloudSyncNow'),
  cloudResendAll: () => ipcRenderer.invoke('cloudResendAll'),
  cloudChangePassword: (passwords) => ipcRenderer.invoke('cloudChangePassword', passwords),
  cloudDeleteAccount: (confirmation) => ipcRenderer.invoke('cloudDeleteAccount', confirmation),
  // Só o nome do link vai para o processo principal, que conhece os endereços.
  openHelpLink: (name) => ipcRenderer.invoke('openHelpLink', name)
});
