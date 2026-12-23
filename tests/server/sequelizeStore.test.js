import { createRequire } from 'node:module';
import { setupDatabase, resetData } from '../helpers/db.js';
import { describeStoreContract } from '../helpers/storeContract.js';

const require = createRequire(import.meta.url);

describeStoreContract('SQLite (Sequelize, desktop)', {
  store: () => require('../../src/server/store/sequelizeStore'),
  setup: setupDatabase,
  reset: resetData
});
