/**
 * Core compartilhado: regras de negócio em JavaScript puro, sem Electron, banco de
 * dados ou React. Usado pelo back-end e pelas telas, e no futuro pelas versões
 * web e mobile.
 *
 * Regra: nada aqui pode depender de Node (fs, path...), do Electron, do Sequelize
 * ou do navegador.
 */
module.exports = {
  ...require('./money'),
  ...require('./validation'),
  ...require('./balance'),
  ...require('./reports'),
  ...require('./statement'),
  ...require('./text')
};
