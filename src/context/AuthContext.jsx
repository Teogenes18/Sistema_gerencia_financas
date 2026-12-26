import { createContext, useContext, useState, useEffect } from 'react';
import { userService } from '../services/UserService';
import SplashScreen from '../components/SplashScreen';

const AuthContext = createContext();

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [userExists, setUserExists] = useState(true);
  const [loading, setLoading] = useState(true);
  // Aviso para a tela de login depois de sair (ex.: alterações guardadas no navegador, ou
  // conta excluída). Fica aqui, e não na navegação: quando a sessão acaba, a proteção das
  // rotas já leva para o login, e um aviso passado na navegação se perderia no caminho.
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    (async () => {
      await checkUserExists({ keepLoading: true });
      await restoreSession();
      setLoading(false);
    })();
  }, []);

  const checkUserExists = async ({ keepLoading = false } = {}) => {
    try {
      const result = await userService.checkUserExists();
      setUserExists(Boolean(result?.userExists));
      if (result?.userExists === false) {
        setUser(null);
      }
    } catch (error) {
      console.error('Erro ao verificar usuário existente:', error);
      setUserExists(true);
    } finally {
      if (!keepLoading) setLoading(false);
    }
  };

  /** Na web e no Android, entra sozinho com o login guardado ("Continuar conectado"). */
  const restoreSession = async () => {
    try {
      const result = await userService.restoreSession();
      if (result?.success) setUser({ id: result.userId, nome: result.nome });
    } catch (error) {
      console.error('Erro ao voltar com o login guardado:', error);
    }
  };

  const login = async (credentials) => {
    try {
      const result = await userService.loginUser(credentials);
      if (result.success) {
        setUser({
          id: result.userId,
          nome: result.nome
        });
      }
      return result;
    } catch (error) {
      console.error('Erro ao fazer login:', error);
      throw error;
    }
  };

  const register = async (userData) => {
    try {
      const result = await userService.registerUser(userData);
      return result;
    } catch (error) {
      console.error('Erro ao registrar:', error);
      throw error;
    }
  };

  /** Sai da conta. options.notice: aviso para a tela de login (senão, o do próprio "Sair"). */
  const logout = async (options = {}) => {
    // Encerra a sessão no processo principal; sem isso, ele continuaria
    // respondendo como o último usuário conectado.
    let result = null;
    try {
      result = await userService.logoutUser();
    } catch (error) {
      console.error('Erro ao encerrar a sessão:', error);
    }
    // Na web, avisa se alterações ficaram guardadas no navegador sem enviar.
    setNotice(options.notice || (result && result.message) || null);
    setUser(null);
    return result;
  };

  const value = {
    user,
    userExists,
    loading,
    login,
    register,
    logout,
    notice,
    clearNotice: () => setNotice(null),
    checkUserExists
  };

  // Enquanto confere o login guardado: a marca no centro, como na abertura do Android.
  if (loading) {
    return <SplashScreen />;
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}