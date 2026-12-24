import { PlatformAdapter } from '../PlatformAdapter';
import { WebUserRepository } from '../../repositories/web/WebUserRepository';
import { WebBankRepository } from '../../repositories/web/WebBankRepository';
import { WebCategoryRepository } from '../../repositories/web/WebCategoryRepository';
import { WebTransactionRepository } from '../../repositories/web/WebTransactionRepository';
import { WebBackupRepository } from '../../repositories/web/WebBackupRepository';
import { WebCloudRepository } from '../../repositories/web/WebCloudRepository';

/**
 * Versão web (build com FINANCE_TARGET=web): o navegador é mais um aparelho, com o
 * próprio banco e o mesmo motor de sincronização (src/platform/web/webRuntime.js).
 */
export class WebPlatformAdapter extends PlatformAdapter {
  createUserRepository() {
    return new WebUserRepository();
  }

  createBankRepository() {
    return new WebBankRepository();
  }

  createCategoryRepository() {
    return new WebCategoryRepository();
  }

  createTransactionRepository() {
    return new WebTransactionRepository();
  }

  createBackupRepository() {
    return new WebBackupRepository();
  }

  createCloudRepository() {
    return new WebCloudRepository();
  }
}

export default WebPlatformAdapter;
