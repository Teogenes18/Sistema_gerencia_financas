const bcrypt = require('bcryptjs');
const { createRules } = require('../../core/rules');
const store = require('../store/sequelizeStore');

/**
 * As regras do app (src/core/rules) ligadas ao armazenamento do desktop (SQLite
 * pelo Sequelize). Os controllers só repassam estas funções ao processo principal.
 */
const passwords = {
  hash: (senha) => bcrypt.hashSync(senha, 10),
  verify: (senha, hash) => bcrypt.compareSync(senha, hash)
};

module.exports = createRules(store, { passwords });
