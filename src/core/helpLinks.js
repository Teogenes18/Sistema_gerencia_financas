/**
 * Links de ajuda do app ("Ajuda e sugestões"): o contato da equipe, os formulários de
 * problemas e de sugestões no GitHub, o manual e o site.
 *
 * As telas pedem um link pelo nome (ex.: "contato"), nunca por um endereço. No desktop, o
 * processo principal só abre os endereços desta lista (main.js, canal openHelpLink): uma
 * tela não consegue mandar abrir um endereço qualquer.
 */
const CONTACT_EMAIL = 'contato.gerenciadorfinancas@gmail.com';
const REPO = 'https://github.com/Teogenes18/Sistema_gerencia_financas';
const SITE = 'https://teogenes18.github.io/Sistema_gerencia_financas/';

const HELP_LINKS = Object.freeze({
  contato: `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Gerenciador de Finanças')}`,
  problema: `${REPO}/issues/new?template=problema.yml`,
  sugestao: `${REPO}/issues/new?template=sugestao.yml`,
  manual: `${REPO}/blob/main/usage.md`,
  site: SITE,
  privacidade: `${SITE}privacidade.html`
});

/** O endereço de um link de ajuda, ou null se o nome não for conhecido. */
function helpLink(name) {
  return Object.prototype.hasOwnProperty.call(HELP_LINKS, name) ? HELP_LINKS[name] : null;
}

module.exports = { CONTACT_EMAIL, HELP_LINKS, helpLink };
