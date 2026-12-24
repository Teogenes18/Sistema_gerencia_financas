/**
 * Projeto do Supabase usado pela sincronização.
 *
 * A URL e a chave publishable são públicas: são feitas para ir dentro do app. Quem
 * protege os dados são as regras de acesso do banco (Row Level Security, em
 * supabase/migrations). A chave secret e a senha do banco NUNCA vão aqui.
 *
 * Variáveis de ambiente (testes e desenvolvimento):
 * - FINANCE_CLOUD_URL e FINANCE_CLOUD_KEY: outro projeto (ou o servidor falso dos testes);
 * - FINANCE_DISABLE_CLOUD=1: app sem sincronização.
 */
const PROJECT = {
  url: 'https://yzlnjqjeljrfzxfmvzno.supabase.co',
  publishableKey: 'sb_publishable_qHOTHNounPFMV5pq1GS0wQ_1X5yp2_9'
};

/** @returns {{ url: string, publishableKey: string } | null} null = sem sincronização */
function loadCloudConfig(env = process.env) {
  if (env.FINANCE_DISABLE_CLOUD === '1') return null;
  return {
    url: env.FINANCE_CLOUD_URL || PROJECT.url,
    publishableKey: env.FINANCE_CLOUD_KEY || PROJECT.publishableKey
  };
}

module.exports = { loadCloudConfig, PROJECT };
