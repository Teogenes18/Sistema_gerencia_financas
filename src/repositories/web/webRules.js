/**
 * Acesso dos repositórios da web ao runtime (src/platform/web/runtime.js), carregado
 * sob demanda: o app desktop nunca carrega o código da web nem a biblioteca do Supabase.
 */
export const loadRuntime = () => import('../../platform/web/runtime').then((module) => module.getWebRuntime());

/**
 * Roda uma regra do core com a sessão da conta conectada. Gravações (write: true)
 * guardam os dados no navegador e agendam a sincronização.
 */
export async function withRules(action, { write = false } = {}) {
  const runtime = await loadRuntime();
  const { rules, session } = runtime.open();
  const result = await action(rules, session);
  // Espera a gravação no navegador: se a aba fechar logo depois, nada se perde.
  if (write) await runtime.changed();
  return result;
}
