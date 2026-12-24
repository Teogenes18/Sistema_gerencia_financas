/**
 * As 8 categorias padrão, iguais em todos os aparelhos e na nuvem (sem dono,
 * workspaceId null). Os UUIDs são fixos: nunca os altere.
 *
 * As mesmas categorias são criadas pelas migrações do desktop (0002 e 0005) e da
 * nuvem (supabase/migrations); um teste confere que as três listas são iguais.
 */
const DEFAULT_CATEGORIES = Object.freeze([
  { id: '87c56339-51ca-43c7-a7b3-beb6d4e127b7', legacyId: 1, name: 'Salário' },
  { id: '97665c61-5ddf-4f5d-a9e9-e6b040f2ecef', legacyId: 2, name: 'Conta' },
  { id: 'cb64ec7d-51fc-4204-b1bd-1fc0312f4103', legacyId: 3, name: 'Alimentação' },
  { id: '8b46b9a3-6a85-4d8e-9bf8-2d3bed5777ba', legacyId: 4, name: 'Saúde' },
  { id: 'b4ca6d66-0815-4229-be11-a82a5fa35a4b', legacyId: 5, name: 'Transporte' },
  { id: 'f308b1e5-26af-4441-9a95-54adec62580f', legacyId: 6, name: 'Lazer' },
  { id: '360afbe6-9856-4657-be0e-c10b5879005d', legacyId: 7, name: 'Aluguel' },
  { id: '31ad2723-a1f1-49d6-8774-b162291fdcdb', legacyId: 8, name: 'Investimento' }
].map((category) => Object.freeze(category)));

module.exports = { DEFAULT_CATEGORIES };
