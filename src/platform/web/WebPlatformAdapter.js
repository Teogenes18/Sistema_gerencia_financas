import { PlatformAdapter } from '../PlatformAdapter';
import { PlatformUnavailableError } from '../../api';
import { UserRepository } from '../../repositories/UserRepository';
import { BankRepository } from '../../repositories/BankRepository';
import { CategoryRepository } from '../../repositories/CategoryRepository';
import { TransactionRepository } from '../../repositories/TransactionRepository';
import { BackupRepository } from '../../repositories/BackupRepository';
import { CloudRepository } from '../../repositories/CloudRepository';

/**
 * Fora do Electron ainda não há back-end: a versão web (Fase 2) vai trocar
 * este adaptador por um que fale com a API do servidor.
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

export class WebPlatformAdapter extends PlatformAdapter {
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

export default WebPlatformAdapter;
