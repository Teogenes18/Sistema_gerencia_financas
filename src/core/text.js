/**
 * Comparação de textos digitados por pessoas. Faz parte do core: JavaScript puro.
 */

/** Minúsculas, sem acentos e sem espaços nas pontas: "Saída " → "saida". */
function simplify(text) {
  return String(text === null || text === undefined ? '' : text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Mesmo nome para uma pessoa: ignora acentos, maiúsculas e espaços repetidos. */
function sameName(a, b) {
  return simplify(a).replace(/\s+/g, ' ') === simplify(b).replace(/\s+/g, ' ');
}

/** Contém o termo de busca, sem diferenciar acentos nem maiúsculas. Termo vazio: sempre. */
function matchesSearch(text, term) {
  const needle = simplify(term).replace(/\s+/g, ' ');
  return !needle || simplify(text).replace(/\s+/g, ' ').includes(needle);
}

module.exports = { simplify, sameName, matchesSearch };
