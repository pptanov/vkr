import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Mail, Lock, Eye, EyeOff, AlertCircle, Loader2, ArrowLeft, ArrowRight, MailCheck, CheckCircle } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { authService } from "../services/auth";

export function Login() {
  const navigate = useNavigate();
  const { login, isAuthenticated } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Если бэкенд отклоняет вход с code=email_not_verified, 
  // переключаем на отдельный экран "подтвердите email" с кнопкой повторной отправки.
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle");

  // Если уже залогинены - сразу уводим на /home через Navigate.
  // Раньше тут был navigate() прямо в рендере + return null - из-за чего
  // при попадании на /login после window.location.href редиректа экран
  // оставался пустым (navigate в рендере не отрабатывал, а компонент уже
  // возвращал null).
  if (isAuthenticated) {
    return <Navigate to="/home" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email || !password) { setError("Пожалуйста, заполните все поля"); return; }
    if (!email.includes("@")) { setError("Введите корректный email"); return; }

    setLoading(true);
    try {
      await login({ email, password });
      navigate("/home");
    } catch (err: any) {
      const data = err.response?.data;
      // Бэкенд сигнализирует о неподтверждённом аккаунте через code=email_not_verified
      // (HTTP 403). Переключаемся на отдельный экран с предложением выслать письмо ещё раз.
      if (data?.code === "email_not_verified") {
        setUnverifiedEmail(data.email || email);
        return;
      }
      const message =
        data?.detail ||
        data?.non_field_errors?.[0] ||
        "Ошибка входа. Проверьте данные и попробуйте снова.";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  // Экран "подтвердите email" - показывается после 403 email_not_verified.
  if (unverifiedEmail) {
    const handleResend = async () => {
      setResendState("sending");
      try {
        await authService.resendEmailVerification(unverifiedEmail);
      } catch {
        // Эндпоинт анти-энумерационный: на сервере всегда успех.
        // Любая сетевая ошибка - редкий случай, всё равно показываем "отправлено" ради UX.
      }
      setResendState("sent");
    };
    return (
      <div className="relative min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4 sm:px-6 lg:px-8 overflow-hidden">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute inset-0 bg-grid-pattern opacity-30" />
          <div className="absolute top-10 left-[-10rem] w-[50vw] max-w-[400px] aspect-square rounded-full bg-emerald-600/20 blur-[120px] animate-blob" />
          <div className="absolute bottom-10 right-[-10rem] w-[50vw] max-w-[400px] aspect-square rounded-full bg-emerald-600/20 blur-[120px] animate-blob-slow" />
        </div>
        <div className="relative w-full max-w-md animate-fade-in-up">
          <div className="glass-card rounded-2xl p-8 shadow-2xl shadow-black/40 text-center">
            <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
              <MailCheck className="w-8 h-8 text-amber-400" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-white mb-2">
              Подтвердите email
            </h1>
            <p className="text-sm text-gray-400 mb-1">
              Чтобы войти, перейдите по ссылке из письма, отправленного на
            </p>
            <p className="text-sm text-white font-medium mb-6 break-all">
              {unverifiedEmail}
            </p>
            <p className="text-xs text-gray-500 mb-6">
              Не видите письмо? Проверьте папку «Спам» или отправьте запрос повторно.
            </p>

            <button
              type="button"
              onClick={handleResend}
              disabled={resendState !== "idle"}
              className="w-full py-3 bg-white/5 hover:bg-white/10 border border-white/10 text-white rounded-xl transition-colors flex items-center justify-center gap-2 text-sm disabled:opacity-50"
            >
              {resendState === "sending" && <><Loader2 className="w-4 h-4 animate-spin" /> Отправляем…</>}
              {resendState === "sent" && <><CheckCircle className="w-4 h-4 text-emerald-400" /> Письмо отправлено повторно</>}
              {resendState === "idle" && <>Отправить письмо ещё раз</>}
            </button>

            <button
              type="button"
              onClick={() => { setUnverifiedEmail(null); setResendState("idle"); }}
              className="mt-4 text-sm text-gray-400 hover:text-white transition-colors"
            >
              Вернуться ко входу
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4 sm:px-6 lg:px-8 overflow-hidden">
      {/* Анимированный фон - изолирован, чтобы пятна не вылезали за viewport */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-grid-pattern opacity-30" />
        <div className="absolute top-10 left-[-10rem] w-[50vw] max-w-[400px] aspect-square rounded-full bg-emerald-600/20 blur-[120px] animate-blob" />
        <div className="absolute bottom-10 right-[-10rem] w-[50vw] max-w-[400px] aspect-square rounded-full bg-emerald-600/20 blur-[120px] animate-blob-slow" />
      </div>

      <div className="relative w-full max-w-md animate-fade-in-up">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-6 text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Назад на главную
        </Link>

        <div className="glass-card rounded-2xl p-8 shadow-2xl shadow-black/40">
          <div className="text-center mb-8">
            <h1 className="font-display italic text-4xl font-bold bg-gradient-to-r from-emerald-300 via-teal-400 to-cyan-400 bg-clip-text text-transparent drop-shadow-[0_0_18px_rgba(52,211,153,0.35)] mb-2">
              Attentio
            </h1>
            <h2 className="font-display text-2xl font-semibold text-white mb-1">
              С возвращением
            </h2>
            <p className="text-sm text-gray-400">Войдите в свой аккаунт</p>
          </div>

          {error && (
            <div className="mb-5 p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex items-start gap-2.5 animate-fade-in-up">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-red-300">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="email" className="block text-xs font-mono tracking-wider text-gray-500 mb-2 uppercase">
                Email
              </label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
                  placeholder="your@email.com"
                  disabled={loading}
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-mono tracking-wider text-gray-500 mb-2 uppercase">
                Пароль
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-11 pr-11 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
                  placeholder="••••••••"
                  disabled={loading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-gray-500 hover:text-white hover:bg-white/5 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center cursor-pointer group select-none">
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded border-white/20 bg-white/5 text-emerald-500 focus:ring-2 focus:ring-emerald-500 focus:ring-offset-0"
                />
                <span className="ml-2 text-gray-400 group-hover:text-gray-200 transition-colors">
                  Запомнить меня
                </span>
              </label>
              <Link to="/forgot-password" className="text-emerald-400 hover:text-emerald-300 transition-colors">
                Забыли пароль?
              </Link>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="group relative w-full py-3 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-semibold rounded-xl overflow-hidden transition-all hover:scale-[1.02] shadow-[0_0_24px_rgba(16, 185, 129,0.4)] disabled:opacity-50 disabled:hover:scale-100 flex items-center justify-center gap-2"
            >
              <span className="absolute inset-0 bg-gradient-to-r from-teal-500 to-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity" />
              <span className="relative flex items-center gap-2">
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Вход...
                  </>
                ) : (
                  <>
                    Войти
                    <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </>
                )}
              </span>
            </button>
          </form>

          <div className="relative my-7">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/10" />
            </div>
            <div className="relative flex justify-center">
              <span className="px-4 bg-[#0a0a0a] text-xs font-mono tracking-wider text-gray-500 uppercase">
                или
              </span>
            </div>
          </div>

          <button
            type="button"
            className="w-full py-3 bg-white/5 hover:bg-white/10 border border-white/10 text-white rounded-xl transition-colors flex items-center justify-center gap-3 text-sm"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
              <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Войти через Google
          </button>

          <p className="mt-7 text-center text-sm text-gray-400">
            Нет аккаунта?{" "}
            <Link to="/register" className="text-emerald-400 hover:text-emerald-300 font-semibold transition-colors">
              Зарегистрируйтесь
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
