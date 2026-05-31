import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { Mail, Lock, Eye, EyeOff, User, AlertCircle, CheckCircle, Loader2, ArrowLeft, ArrowRight, MailCheck } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { authService } from "../services/auth";

export function Register() {
  const navigate = useNavigate();
  const { register, isAuthenticated } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    agreeToTerms: false,
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // После успешной регистрации показываем экран "проверьте почту" с кнопкой
  // повторной отправки вместо автоматического входа.
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle");

  // Уже залогинены - уводим на /home через Navigate, а не через
  // navigate() в рендере (тот не отрабатывает и оставляет пустой экран).
  if (isAuthenticated) {
    return <Navigate to="/home" replace />;
  }

  // Экран "проверьте почту", который показывается после успешной регистрации.
  if (pendingEmail) {
    const handleResend = async () => {
      setResendState("sending");
      try {
        await authService.resendEmailVerification(pendingEmail);
      } catch {
        // Бэкенд всегда возвращает 200 на этом эндпоинте (анти-энумерация),
        // так что сетевая ошибка тут - редкий случай. Всё равно показываем
        // состояние "отправлено", чтобы UX оставался консистентным.
      }
      setResendState("sent");
    };
    return (
      <div className="relative min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4 sm:px-6 lg:px-8 py-12 overflow-hidden">
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute inset-0 bg-grid-pattern opacity-30" />
          <div className="absolute top-10 right-[-10rem] w-[50vw] max-w-[400px] aspect-square rounded-full bg-emerald-600/20 blur-[120px] animate-blob" />
          <div className="absolute bottom-10 left-[-10rem] w-[50vw] max-w-[400px] aspect-square rounded-full bg-pink-600/20 blur-[120px] animate-blob-slow" />
        </div>
        <div className="relative w-full max-w-md animate-fade-in-up">
          <div className="glass-card rounded-2xl p-8 shadow-2xl shadow-black/40 text-center">
            <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <MailCheck className="w-8 h-8 text-emerald-400" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-white mb-2">
              Проверьте почту
            </h1>
            <p className="text-sm text-gray-400 mb-1">
              Мы отправили письмо со ссылкой для подтверждения на
            </p>
            <p className="text-sm text-white font-medium mb-6 break-all">
              {pendingEmail}
            </p>
            <p className="text-xs text-gray-500 mb-6">
              Ссылка действительна 3 дня. Если письма нет - проверьте папку «Спам».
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

            <Link
              to="/login"
              className="mt-4 inline-block text-sm text-emerald-400 hover:text-emerald-300 font-semibold transition-colors"
            >
              Перейти ко входу
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!formData.name || !formData.email || !formData.password || !formData.confirmPassword) {
      setError("Пожалуйста, заполните все поля"); return;
    }
    if (!formData.email.includes("@")) { setError("Введите корректный email"); return; }
    if (formData.password.length < 8) { setError("Пароль должен содержать минимум 8 символов"); return; }
    if (formData.password !== formData.confirmPassword) { setError("Пароли не совпадают"); return; }
    if (!formData.agreeToTerms) { setError("Необходимо согласиться с условиями использования"); return; }

    setLoading(true);
    try {
      const username = formData.email.split("@")[0].replace(/[^a-zA-Z0-9_]/g, "_");
      const result = await register({
        email: formData.email,
        username,
        display_name: formData.name,
        password: formData.password,
        password_confirm: formData.confirmPassword,
      });
      // Бэкенд возвращает `pending_verification: true` - показываем экран
      // подтверждения вместо перехода в приложение.
      setPendingEmail(result.email || formData.email);
    } catch (err: any) {
      const data = err.response?.data;
      if (data) {
        const messages: string[] = [];
        for (const key of Object.keys(data)) {
          const val = data[key];
          if (Array.isArray(val)) messages.push(...val);
          else if (typeof val === "string") messages.push(val);
        }
        setError(messages.join(" ") || "Ошибка регистрации.");
      } else {
        setError("Ошибка регистрации. Попробуйте позже.");
      }
    } finally {
      setLoading(false);
    }
  };

  const passwordStrength = (password: string) => {
    if (password.length === 0) return { strength: 0, label: "" };
    if (password.length < 8) return { strength: 1, label: "Слабый", color: "bg-red-500" };
    if (password.length < 12) return { strength: 2, label: "Средний", color: "bg-yellow-500" };
    return { strength: 3, label: "Сильный", color: "bg-emerald-500" };
  };
  const strength = passwordStrength(formData.password);

  return (
    <div className="relative min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4 sm:px-6 lg:px-8 py-12 overflow-hidden">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-grid-pattern opacity-30" />
        <div className="absolute top-10 right-[-10rem] w-[50vw] max-w-[400px] aspect-square rounded-full bg-emerald-600/20 blur-[120px] animate-blob" />
        <div className="absolute bottom-10 left-[-10rem] w-[50vw] max-w-[400px] aspect-square rounded-full bg-pink-600/20 blur-[120px] animate-blob-slow" />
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
              Создайте аккаунт
            </h2>
            <p className="text-sm text-gray-400">
              30 секунд - и вы в сети
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex items-start gap-2.5 animate-fade-in-up">
              <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
              <p className="text-sm text-red-300">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="name" className="block text-xs font-mono tracking-wider text-gray-500 mb-2 uppercase">
                Имя
              </label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
                <input
                  id="name"
                  name="name"
                  type="text"
                  value={formData.name}
                  onChange={handleChange}
                  className="w-full pl-11 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
                  placeholder="Ваше имя"
                  disabled={loading}
                />
              </div>
            </div>

            <div>
              <label htmlFor="email" className="block text-xs font-mono tracking-wider text-gray-500 mb-2 uppercase">
                Email
              </label>
              <div className="relative">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleChange}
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
                  name="password"
                  type={showPassword ? "text" : "password"}
                  value={formData.password}
                  onChange={handleChange}
                  className="w-full pl-11 pr-11 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
                  placeholder="Минимум 8 символов"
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

              {formData.password && (
                <div className="mt-2.5">
                  <div className="flex gap-1 mb-1">
                    {[1, 2, 3].map((level) => (
                      <div
                        key={level}
                        className={`h-1 flex-1 rounded-full transition-all ${
                          level <= strength.strength ? strength.color : "bg-white/10"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-gray-500">
                    Надежность:{" "}
                    <span className={strength.strength >= 2 ? "text-emerald-400" : "text-yellow-400"}>
                      {strength.label}
                    </span>
                  </p>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="confirmPassword" className="block text-xs font-mono tracking-wider text-gray-500 mb-2 uppercase">
                Подтвердите пароль
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  className="w-full pl-11 pr-11 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
                  placeholder="Повторите пароль"
                  disabled={loading}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-gray-500 hover:text-white hover:bg-white/5 transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {formData.confirmPassword && formData.password === formData.confirmPassword && (
                <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
                  <CheckCircle className="w-3.5 h-3.5" />
                  Пароли совпадают
                </div>
              )}
            </div>

            <label className="flex items-start cursor-pointer group select-none">
              <input
                type="checkbox"
                name="agreeToTerms"
                checked={formData.agreeToTerms}
                onChange={handleChange}
                className="w-4 h-4 mt-0.5 rounded border-white/20 bg-white/5 text-emerald-500 focus:ring-2 focus:ring-emerald-500 focus:ring-offset-0"
              />
              <span className="ml-3 text-sm text-gray-400 group-hover:text-gray-200 transition-colors">
                Я соглашаюсь с{" "}
                <button type="button" className="text-emerald-400 hover:text-emerald-300">условиями</button>{" "}
                и{" "}
                <button type="button" className="text-emerald-400 hover:text-emerald-300">политикой конфиденциальности</button>
              </span>
            </label>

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
                    Создание...
                  </>
                ) : (
                  <>
                    Создать аккаунт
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
            Регистрация через Google
          </button>

          <p className="mt-7 text-center text-sm text-gray-400">
            Уже есть аккаунт?{" "}
            <Link to="/login" className="text-emerald-400 hover:text-emerald-300 font-semibold transition-colors">
              Войти
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
