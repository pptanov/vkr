import { useState } from "react";
import { Link } from "react-router";
import { Mail, ArrowLeft, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { authService } from "../services/auth";

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email.includes("@")) {
      setError("Введите корректный email");
      return;
    }
    setLoading(true);
    try {
      await authService.requestPasswordReset(email);
      setSent(true);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Ошибка. Попробуйте позже.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4 overflow-hidden">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-grid-pattern opacity-30" />
        <div className="absolute top-10 -right-40 w-[50vw] max-w-[400px] aspect-square rounded-full bg-emerald-600/20 blur-[120px] animate-blob" />
        <div className="absolute bottom-10 -left-40 w-[50vw] max-w-[400px] aspect-square rounded-full bg-emerald-600/20 blur-[120px] animate-blob-slow" />
      </div>

      <div className="relative w-full max-w-md animate-fade-in-up">
        <Link
          to="/login"
          className="inline-flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-6 text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Назад ко входу
        </Link>

        <div className="glass-card rounded-2xl p-8">
          <h1 className="font-display italic text-4xl font-bold bg-gradient-to-r from-emerald-300 via-teal-400 to-cyan-400 bg-clip-text text-transparent text-center mb-2">
            Attentio
          </h1>
          <h2 className="font-display text-2xl font-semibold text-white text-center mb-1">
            Сброс пароля
          </h2>

          {sent ? (
            <div className="mt-6 text-center">
              <div className="w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-7 h-7 text-emerald-400" />
              </div>
              <p className="text-white font-medium mb-2">Проверьте почту</p>
              <p className="text-sm text-gray-400">
                Если <span className="text-white">{email}</span> зарегистрирован на Attentio,
                вы получите ссылку для сброса. Ссылка действует 1 час.
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-400 text-center mb-6">
                Введите email - отправим ссылку для установки нового пароля.
              </p>
              {error && (
                <div className="mb-5 p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-red-300">{error}</p>
                </div>
              )}
              <form onSubmit={submit} className="space-y-5">
                <div>
                  <label className="block text-xs font-mono tracking-wider text-gray-500 mb-2 uppercase">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500 pointer-events-none" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={loading}
                      placeholder="your@email.com"
                      className="w-full pl-11 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500/60 focus:ring-1 focus:ring-emerald-500/30 transition-colors"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-semibold rounded-xl hover:scale-[1.02] transition-transform disabled:opacity-50 disabled:hover:scale-100 flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(16, 185, 129,0.4)]"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  Отправить ссылку
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
