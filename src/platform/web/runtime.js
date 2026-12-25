import { createClient } from '@supabase/supabase-js';
import { CLOUD_PROJECT } from '../../core/cloudProject';
import { createWebRuntime } from './webRuntime';
import { indexedDbState, memoryState } from './webState';

/**
 * O runtime da versão web com as peças do navegador. Carregado sob demanda pelos
 * repositórios da web (import dinâmico): o app desktop nunca o carrega.
 *
 * O projeto da nuvem é o do app (src/core/cloudProject.js). O site pode trocá-lo por
 * um config.json ao lado do index.html (os testes usam isso para apontar para um
 * Supabase falso).
 */
async function loadConfig() {
  try {
    const response = await fetch('./config.json', { cache: 'no-store' });
    if (response.ok) {
      const config = await response.json();
      if (config && config.url && config.publishableKey) return config;
    }
  } catch {
    // Sem config.json: usa o projeto do app.
  }
  return CLOUD_PROJECT;
}

/** O localStorage, se o navegador deixar usar (no modo anônimo de alguns, não deixa). */
function browserStorage() {
  try {
    const storage = window.localStorage;
    const probe = '__financas__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

let runtime = null;

export function getWebRuntime() {
  if (!runtime) {
    runtime = loadConfig().then((config) =>
      createWebRuntime({
        createClient,
        config,
        persistence: typeof indexedDB !== 'undefined' ? indexedDbState : memoryState(),
        // O login guardado ("Continuar conectado"). No app Android, o localStorage da
        // WebView também fica guardado entre uma abertura e outra.
        authStorage: browserStorage()
      })
    );
    // Quando a internet volta, envia o que ficou pendente.
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => runtime.then((r) => r.changed()));
    }
  }
  return runtime;
}
