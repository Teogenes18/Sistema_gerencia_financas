import { isElectronAvailable } from '../api';
import { ElectronPlatformAdapter } from './electron/ElectronPlatformAdapter';
import { WebPlatformAdapter } from './web/WebPlatformAdapter';

/** O app está rodando dentro do Electron, com acesso ao banco de dados local? */
export const isDesktopPlatform = () => isElectronAvailable();

const getPlatformAdapter = () => (isDesktopPlatform() ? new ElectronPlatformAdapter() : new WebPlatformAdapter());

export function createUserRepository() {
  return getPlatformAdapter().createUserRepository();
}

export function createBankRepository() {
  return getPlatformAdapter().createBankRepository();
}

export function createCategoryRepository() {
  return getPlatformAdapter().createCategoryRepository();
}

export function createTransactionRepository() {
  return getPlatformAdapter().createTransactionRepository();
}

export function createBackupRepository() {
  return getPlatformAdapter().createBackupRepository();
}

export function createCloudRepository() {
  return getPlatformAdapter().createCloudRepository();
}

export default createUserRepository;
