/**
 * Router guard для защищённых маршрутов.
 *
 * Модель авторизации:
 *  - Refresh-токен: HttpOnly cookie (ставит сервер, JS его не видит).
 *  - Access-токен : в памяти (модульная переменная в services/api.ts).
 *  - Профиль юзера: localStorage (несекретный - просто кеш для UI).
 *
 *  Источник правды - сервер: любой 401 от API запускает автоматический
 *  refresh по cookie, а при неудаче редиректит на /login
 *  (см. interceptor в services/api.ts).
 *
 *  checkAuth() - быстрая синхронная подсказка для роутера, чтобы при
 *  перезагрузке не было "вспышки" страницы логина. Оптимистичная:
 *  если есть закешированный `user`, считаем, что сессия, возможно, жива,
 *  и пускаем приложение в bootstrap.
 */

const SESSION_KEY = 'attentio_session';

export function setSessionAlive(alive: boolean) {
  if (alive) {
    sessionStorage.setItem(SESSION_KEY, '1');
  } else {
    sessionStorage.removeItem(SESSION_KEY);
  }
}

export function checkAuth(): boolean {
  // Либо живой флаг сессии (после bootstrap/логина), либо закешированный
  // профиль с прошлой сессии. Если протух - сервер вернёт 401, и axios-
  // interceptor отправит на /login.
  return sessionStorage.getItem(SESSION_KEY) === '1'
    || !!localStorage.getItem('user');
}
