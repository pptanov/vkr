import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL } from '../../config';

/**
 * Axios-инстанс с cookie-based refresh-токеном:
 *
 *  - `withCredentials: true`: браузер сам прицепляет HttpOnly refresh-cookie
 *    к запросам refresh. Прикладной JS его не читает и не пишет.
 *  - Access-токен живёт в памяти (через `setAccessToken`) и подкладывается
 *    в заголовок Authorization каждого запроса.
 *  - На 401 идём в /auth/token/refresh/ (cookie уйдёт сам), получаем
 *    новый access-токен и ретраим исходный запрос.
 *
 *  Так refresh-токен не лежит в localStorage (XSS-safe), а короткоживущий
 *  access-токен переустанавливается перед каждым запросом.
 */

let accessToken: string | null = null;
const authChangeListeners = new Set<(token: string | null) => void>();

export function setAccessToken(token: string | null) {
  accessToken = token;
  authChangeListeners.forEach((cb) => cb(token));
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function onAuthChange(cb: (token: string | null) => void): () => void {
  authChangeListeners.add(cb);
  return () => { authChangeListeners.delete(cb); };
}

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,                  // отправлять HttpOnly cookies
  headers: { 'Content-Type': 'application/json' },
});

// Подкладываем access-токен в каждый исходящий запрос.
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Refresh-флоу (single-flight)
// Если разом залетает несколько 401 - refresh должен быть РОВНО один.
let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      // Без тела - бэк читает refresh из HttpOnly cookie.
      const { data } = await axios.post<{ access: string }>(
        `${API_BASE_URL}/auth/token/refresh/`,
        {},
        { withCredentials: true },
      );
      setAccessToken(data.access);
      return data.access;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export { refreshAccessToken };

// На 401: один раз пробуем refresh и ретраим исходный запрос.
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;

    if (
      error.response?.status === 401 &&
      original &&
      !original._retry &&
      !original.url?.includes('/auth/token/refresh/') &&
      !original.url?.includes('/auth/login/')
    ) {
      original._retry = true;
      const newAccess = await refreshAccessToken();
      if (newAccess) {
        original.headers.Authorization = `Bearer ${newAccess}`;
        return api(original);
      }

      // Refresh не удался: мы не авторизованы. Редиректим на логин,
      // если только не на публичной странице.
      const publicPaths = ['/', '/login', '/register'];
      if (!publicPaths.includes(window.location.pathname)) {
        localStorage.removeItem('user');
        window.location.href = '/login';
      }
    }

    return Promise.reject(error);
  },
);

export default api;
