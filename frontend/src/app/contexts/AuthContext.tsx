import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { authService, type AuthUser, type LoginData, type RegisterData, type RegisterResponse } from '../services/auth';
import { setSessionAlive } from '../utils/authGuard';

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (data: LoginData) => Promise<void>;
  register: (data: RegisterData) => Promise<RegisterResponse>;
  logout: () => Promise<void>;
  updateUser: (data: Partial<AuthUser>) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(authService.getStoredUser());
  const [isLoading, setIsLoading] = useState(true);

  const isAuthenticated = !!user;

  /**
   * При монтировании пытаемся восстановить сессию по HttpOnly refresh-cookie.
   * Если получилось - подтягиваем свежий профиль и помечаем сессию живой,
   * чтобы router guards пропускали пользователя. Иначе сбрасываем
   * закэшированного юзера.
   */
  useEffect(() => {
    const init = async () => {
      const restored = await authService.bootstrap();
      if (restored) {
        try {
          const profile = await authService.getProfile();
          setUser(profile);
          setSessionAlive(true);
        } catch {
          setUser(null);
          localStorage.removeItem('user');
          setSessionAlive(false);
        }
      } else {
        setUser(null);
        localStorage.removeItem('user');
        setSessionAlive(false);
      }
      setIsLoading(false);
    };
    init();
  }, []);

  const login = useCallback(async (data: LoginData) => {
    const result = await authService.login(data);
    setUser(result.user);
    setSessionAlive(true);
  }, []);

  const register = useCallback(async (data: RegisterData) => {
    // Регистрация не создаёт сессию - сначала нужно подтвердить email.
    // Вызывающая сторона (страница Register) смотрит на флаг
    // `pending_verification` и показывает экран "проверьте почту".
    return authService.register(data);
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
    setSessionAlive(false);
  }, []);

  const updateUser = useCallback(async (data: Partial<AuthUser>) => {
    const updated = await authService.updateProfile(data);
    setUser(updated);
  }, []);

  const refreshProfile = useCallback(async () => {
    const profile = await authService.getProfile();
    setUser(profile);
  }, []);

  // Не рендерим детей до завершения bootstrap - иначе защищённые страницы
  // успевают стрельнуть запросами до того, как access-токен окажется в памяти,
  // и получаем шумные 401 + лишний round-trip на первый рендер.
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0a0a0a]">
        <div className="w-8 h-8 rounded-full border-2 border-emerald-400/30 border-t-emerald-400 animate-spin" />
      </div>
    );
  }

  return (
    <AuthContext.Provider
      value={{ user, isAuthenticated, isLoading, login, register, logout, updateUser, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
