import { HashRouter, Routes, Route, Navigate } from 'react-router';
import Login from '../pages/Login';
import Register from '../pages/Register';
import Welcome from '../pages/Welcome';
import Home from '../pages/Home';
import Bank from '../pages/Bank';
import Charts from '../pages/Charts';
import Categories from '../pages/Categories';
import Backup from '../pages/Backup';
import Sync from '../pages/Sync';
import PlatformUnavailable from '../pages/PlatformUnavailable';
import { isDesktopPlatform, isWebPlatform } from '../platform/RepositoryFactory';
import { AuthProvider, useAuth } from '../context/AuthContext';
import AppShell from '../components/AppShell';

function ProtectedRoute({ children }) {
  const { user } = useAuth();
  // No celular, a moldura acrescenta a barra de navegação inferior.
  return user ? <AppShell>{children}</AppShell> : <Navigate to="/login" replace />;
}

function PublicRoute({ children }) {
  const { user } = useAuth();
  return !user ? children : <Navigate to="/home" replace />;
}

function RegistrationRoute({ children }) {
  const { user } = useAuth();
  
  if (user) {
    return <Navigate to="/home" replace />;
  }
  
 
  
  return children;
}

export default function Router() {
  // As telas do desktop abertas fora do Electron não têm onde guardar os dados:
  // explica em vez de quebrar. (A versão web é outro build.)
  if (!isDesktopPlatform() && !isWebPlatform()) {
    return <PlatformUnavailable />;
  }

  return (
    <HashRouter>
      <AuthProvider>
        <Routes>
          {/* Boas-vindas, antes do login e do cadastro (quem está conectado vai para o Início). */}
          <Route
            path="/"
            element={
              <PublicRoute>
                <Welcome />
              </PublicRoute>
            }
          />
          
          <Route 
            path="/login" 
            element={
              <PublicRoute>
                <Login />
              </PublicRoute>
            } 
          />
          
          <Route 
            path="/register" 
            element={
              <RegistrationRoute>
                <Register />
              </RegistrationRoute>
            } 
          />
          
          <Route 
            path="/home" 
            element={
              <ProtectedRoute>
                <Home />
              </ProtectedRoute>
            } 
          />
          
          <Route 
            path="/bank" 
            element={
              <ProtectedRoute>
                <Bank />
              </ProtectedRoute>
            } 
          />
          
          <Route 
            path="/charts" 
            element={
              <ProtectedRoute>
                <Charts />
              </ProtectedRoute>
            } 
          />
          
          <Route
            path="/categories"
            element={
              <ProtectedRoute>
                <Categories />
              </ProtectedRoute>
            }
          />

          <Route
            path="/backup"
            element={
              <ProtectedRoute>
                <Backup />
              </ProtectedRoute>
            }
          />

          <Route
            path="/sincronizacao"
            element={
              <ProtectedRoute>
                <Sync />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </HashRouter>
  );
}