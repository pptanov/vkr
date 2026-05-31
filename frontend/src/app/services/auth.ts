import api, { setAccessToken, refreshAccessToken } from './api';

export interface AuthUser {
  id: number;
  email: string;
  username: string;
  display_name: string;
  avatar: string;
  cover_image: string;
  bio: string;
  followers_count: number;
  following_count: number;
  is_private: boolean;
  language: string;
  email_verified: boolean;
  created_at: string;
}

export interface LoginData {
  email: string;
  password: string;
}

export interface RegisterData {
  email: string;
  username: string;
  display_name: string;
  password: string;
  password_confirm: string;
}

// Бэк отдаёт только access-токен - refresh живёт в HttpOnly cookie.
interface AuthResponse {
  user: AuthUser;
  tokens: { access: string };
}

// Регистрация не выдаёт токены - сначала надо подтвердить email.
export interface RegisterResponse {
  detail: string;
  email: string;
  pending_verification: boolean;
}

export const authService = {
  async login(data: LoginData) {
    const response = await api.post<AuthResponse>('/auth/login/', data);
    const { user, tokens } = response.data;
    setAccessToken(tokens.access);
    localStorage.setItem('user', JSON.stringify(user));
    return response.data;
  },

  async register(data: RegisterData): Promise<RegisterResponse> {
    const response = await api.post<RegisterResponse>('/auth/register/', data);
    // НЕ сохраняем токены и пользователя - аккаунт создан, но логин
    // заблокирован до подтверждения email.
    return response.data;
  },

  async logout() {
    try {
      // Тело новый бэк игнорирует (читает cookie) - шлём пустое для совместимости.
      await api.post('/auth/logout/', {});
    } catch {
      // Ошибки logout игнорируем
    } finally {
      setAccessToken(null);
      localStorage.removeItem('user');
    }
  },

  /**
   * Bootstrap при загрузке приложения: пытается обменять HttpOnly
   * refresh-cookie (если есть) на новый access-токен. Возвращает `true`,
   * если сессия восстановлена, иначе `false` (юзер анонимный).
   */
  async bootstrap(): Promise<boolean> {
    const access = await refreshAccessToken();
    return !!access;
  },

  async getProfile() {
    const response = await api.get<AuthUser>('/profile/');
    localStorage.setItem('user', JSON.stringify(response.data));
    return response.data;
  },

  async updateProfile(data: Partial<AuthUser>) {
    const response = await api.patch<AuthUser>('/profile/', data);
    localStorage.setItem('user', JSON.stringify(response.data));
    return response.data;
  },

  async changePassword(oldPassword: string, newPassword: string) {
    await api.post('/auth/change-password/', {
      old_password: oldPassword,
      new_password: newPassword,
    });
  },

  // Подтверждение email
  async requestEmailVerification() {
    // Для авторизованных юзеров (если когда-то введём "частичный логин").
    await api.post('/auth/verify-email/request/');
  },

  /**
   * Публичный resend: используется, когда логин блокирован `email_not_verified`.
   * На бэке всегда отдаёт 200, чтобы не было enumeration аккаунтов.
   */
  async resendEmailVerification(email: string) {
    await api.post('/auth/verify-email/resend/', { email });
  },

  async confirmEmailVerification(token: string) {
    await api.post('/auth/verify-email/confirm/', { token });
  },

  // Сброс пароля
  async requestPasswordReset(email: string) {
    await api.post('/auth/password-reset/request/', { email });
  },

  async confirmPasswordReset(token: string, newPassword: string) {
    await api.post('/auth/password-reset/confirm/', {
      token,
      new_password: newPassword,
    });
  },

  getStoredUser(): AuthUser | null {
    const user = localStorage.getItem('user');
    return user ? JSON.parse(user) : null;
  },
};
