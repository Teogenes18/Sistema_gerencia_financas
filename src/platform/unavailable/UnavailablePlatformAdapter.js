import { PlatformAdapter } from '../PlatformAdapter';
import { PlatformUnavailableError } from '../../api';
import { UserRepository } from '../../repositories/UserRepository';
import { BankRepository } from '../../repositories/BankRepository';
import { CategoryRepository } from '../../repositories/CategoryRepository';
import { TransactionRepository } from '../../repositories/TransactionRepository';
import { BackupRepository } from '../../repositories/BackupRepository';
import { CloudRepository } from '../../repositories/CloudRepository';

/**
 * Telas da versão desktop abertas fora do Electron (por exemplo, o dist/ num
 * navegador): não há onde guardar os dados. A versão web é outro build
 * (FINANCE_TARGET=web) e usa src/platform/web.
 *
 * Criar os repositórios não pode falhar, porque os serviços são criados quando
 * os módulos carregam; se falhasse, o app inteiro ficaria com a tela branca.
 * Por isso cada método só falha quando é chamado, com PlatformUnavailableError.
 * As telas nem chegam a chamá-los: o Router mostra antes a tela
 * PlatformUnavailable.
 */
function unavailable(RepositoryClass) {
  const repository = Object.create(RepositoryClass.prototype);
  for (const name of Object.getOwnPropertyNames(RepositoryClass.prototype)) {
    if (name === 'constructor') continue;
    repository[name] = async () => {
      throw new PlatformUnavailableError(name);
    };
  }
  return repository;
}

export class UnavailablePlatformAdapter extends PlatformAdapter {
  createUserRepository() {
    return unavailable(UserRepository);
  }

  createBankRepository() {
    return unavailable(BankRepository);
  }

  createCategoryRepository() {
    return unavailable(CategoryRepository);
  }

  createTransactionRepository() {
    return unavailable(TransactionRepository);
  }

  createBackupRepository() {
    return unavailable(BackupRepository);
  }

  createCloudRepository() {
    return unavailable(CloudRepository);
  }
}

export default UnavailablePlatformAdapter;
