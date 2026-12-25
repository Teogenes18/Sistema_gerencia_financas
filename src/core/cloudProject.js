/**
 * Projeto do Supabase usado pela sincronização (desktop, web e Android).
 *
 * A URL e a chave publishable são públicas: são feitas para ir dentro do app. Quem
 * protege os dados são as regras de acesso do banco (Row Level Security, em
 * supabase/migrations). A chave secret e a senha do banco NUNCA vão aqui.
 */
const CLOUD_PROJECT = Object.freeze({
  url: 'https://yzlnjqjeljrfzxfmvzno.supabase.co',
  publishableKey: 'sb_publishable_qHOTHNounPFMV5pq1GS0wQ_1X5yp2_9'
});

module.exports = { CLOUD_PROJECT };
