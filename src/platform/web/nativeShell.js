import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

/**
 * Ajustes do app Android (a versão web dentro do Capacitor). No navegador, não faz nada.
 *
 * Botão "voltar" do Android: volta para a tela anterior do app; na primeira tela,
 * fecha o app. Sem isso, ele fecharia o app em qualquer tela.
 */
export function setupNativeShell() {
  if (!Capacitor.isNativePlatform()) return false;
  App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else App.exitApp();
  });
  return true;
}
