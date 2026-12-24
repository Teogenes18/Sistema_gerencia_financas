import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './style.css';

const container = document.getElementById('root');
createRoot(container).render(<App />);

// Só na versão web (e no app Android, que é a versão web dentro do Capacitor).
if (process.env.FINANCE_TARGET === 'web') {
  import('./platform/web/nativeShell').then((shell) => shell.setupNativeShell());
}
