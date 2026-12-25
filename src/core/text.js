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

/**
 * Quantidade com a palavra no singular ou no plural: contar(1, 'banco', 'bancos') → "1 banco",
 * contar(3, 'banco', 'bancos') → "3 bancos". Em português, 0 vai no plural ("0 bancos").
 * Evita "banco(s)" e "transação(ões)" nas mensagens.
 */
function contar(n, singular, plural) {
  return `${n} ${n === 1 ? singular : plural}`;
}

module.exports = { simplify, sameName, matchesSearch, contar };
