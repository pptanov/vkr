import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CheckCircle2, AlertCircle, Loader2, ArrowRight } from "lucide-react";
import { authService } from "../services/auth";

type State = "loading" | "success" | "error";

export function VerifyEmail() {
  const [params] = useSearchParams();
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    const token = params.get("token") || "";
    if (!token) {
      setState("error");
      setError("Токен отсутствует в ссылке.");
      return;
    }
    authService
      .confirmEmailVerification(token)
      .then(() => setState("success"))
      .catch((e) => {
        setState("error");
        setError(e?.response?.data?.detail || "Не удалось подтвердить email.");
      });
  }, [params]);

  return (
    <div className="relative min-h-screen bg-[#0a0a0a] flex items-center justify-center px-4 overflow-hidden">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute inset-0 bg-grid-pattern opacity-30" />
        <div className="absolute top-10 -left-40 w-[50vw] max-w-[400px] aspect-square rounded-full bg-emerald-600/20 blur-[120px] animate-blob" />
      </div>

      <div className="relative w-full max-w-md animate-fade-in-up">
        <div className="glass-card rounded-2xl p-8 text-center">
          <h1 className="font-display italic text-3xl font-bold bg-gradient-to-r from-emerald-300 via-teal-400 to-cyan-400 bg-clip-text text-transparent mb-6">
            Attentio
          </h1>

          {state === "loading" && (
            <>
              <Loader2 className="w-12 h-12 text-emerald-400 animate-spin mx-auto mb-4" />
              <p className="text-white">Проверяем ссылку…</p>
            </>
          )}

          {state === "success" && (
            <>
              <div className="w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-7 h-7 text-emerald-400" />
              </div>
              <h2 className="font-display text-xl font-semibold text-white mb-2">Email подтверждён</h2>
              <p className="text-sm text-gray-400 mb-6">Теперь вы можете пользоваться всеми возможностями Attentio.</p>
              <Link
                to="/home"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-semibold hover:scale-105 transition-transform"
              >
                Перейти на главную
                <ArrowRight className="w-4 h-4" />
              </Link>
            </>
          )}

          {state === "error" && (
            <>
              <div className="w-14 h-14 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-7 h-7 text-red-400" />
              </div>
              <h2 className="font-display text-xl font-semibold text-white mb-2">Не удалось подтвердить</h2>
              <p className="text-sm text-red-300 mb-6">{error}</p>
              <Link to="/login" className="text-emerald-400 hover:text-emerald-300 text-sm">
                Вернуться ко входу
              </Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
