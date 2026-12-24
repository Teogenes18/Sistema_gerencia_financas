import { isElectronAvailable } from '../api';
import { ElectronPlatformAdapter } from './electron/ElectronPlatformAdapter';
import { WebPlatformAdapter } from './web/WebPlatformAdapter';
import { UnavailablePlatformAdapter } from './unavailable/UnavailablePlatformAdapter';

/** O app está rodando dentro do Electron, com acesso ao banco de dados local? */
export const isDesktopPlatform = () => isElectronAvailable();

/**
 * É o build da versão web (npm run build:web, com FINANCE_TARGET=web)? O Parcel troca
 * process.env.FINANCE_TARGET pelo valor na hora do build.
 */
export const isWebPlatform = () => !isElectronAvailable() && process.env.FINANCE_TARGET === 'web';

const getPlatformAdapter = () => {
  if (isDesktopPlatform()) return new ElectronPlatformAdapter();
  if (isWebPlatform()) return new WebPlatformAdapter();
  return new UnavailablePlatformAdapter();
};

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
