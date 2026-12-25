import { apiClient } from '../api';
import { isDesktopPlatform } from '../platform/RepositoryFactory';
import { helpLink } from '../core/helpLinks';

/** O app Android (Capacitor), que abre os links externos no navegador do celular. */
const isNativeApp = () => typeof window !== 'undefined' && Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

/**
 * Abre um link de ajuda ("contato", "problema", "sugestao", "manual"...) de src/core/helpLinks.js.
 * - Desktop: pelo processo principal, que só abre os endereços da lista.
 * - Android: o Capacitor manda os endereços externos para o navegador do celular.
 * - Navegador: numa aba nova (o e-mail abre o programa de e-mail).
 */
export async function openHelpLink(name) {
  const url = helpLink(name);
  if (!url) return { success: false };
  if (isDesktopPlatform()) return apiClient.openHelpLink(name);
  if (url.startsWith('mailto:') || isNativeApp()) window.location.href = url;
  else window.open(url, '_blank', 'noopener,noreferrer');
  return { success: true };
}

export default { openHelpLink };
