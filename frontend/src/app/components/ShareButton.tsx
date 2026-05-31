import { useEffect, useState } from "react";
import { Link2 } from "lucide-react";

type Props = {
  /** URL для копирования. По умолчанию - текущий window.location.href. */
  url?: string;
  /** Подпись под обычной иконкой. */
  label?: string;
  /** Подпись после копирования. */
  copiedLabel?: string;
  className?: string;
};

/**
 * Pill-кнопка "поделиться": на клик копирует ссылку и анимированно
 * подменяет содержимое на ✓ Copied! с emerald-tint, затем возвращает
 * исходное состояние через 1.5s.
 */
export function ShareButton({
  url,
  label = "Link",
  copiedLabel = "Copied!",
  className = "",
}: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(t);
  }, [copied]);

  const onClick = async () => {
    const target = url ?? window.location.href;
    try {
      await navigator.clipboard.writeText(target);
    } catch {
      // если clipboard недоступен - фолбэк через временный textarea
      const ta = document.createElement("textarea");
      ta.value = target;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch { /* пропускаем */ }
      document.body.removeChild(ta);
    }
    setCopied(true);
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex items-center gap-2 px-4 py-2 rounded-full transition-colors border overflow-hidden ${
        copied
          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
          : "bg-white/5 text-gray-300 hover:bg-white/10 border-white/10"
      } ${className}`}
      aria-label={copied ? copiedLabel : label}
    >
      {/* Слой исходной иконки/подписи: fade+slide-up уходит при copied */}
      <span
        className={`flex items-center gap-2 transition-all duration-200 ease-out ${
          copied ? "opacity-0 -translate-y-1" : "opacity-100 translate-y-0"
        }`}
      >
        <Link2 className="w-4 h-4" />
        <span>{label}</span>
      </span>

      {/* Слой подтверждения: "Copied!" по центру кнопки, без иконки */}
      <span
        className={`absolute inset-0 flex items-center justify-center transition-all duration-200 ease-out ${
          copied ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1 pointer-events-none"
        }`}
      >
        <span>{copiedLabel}</span>
      </span>
    </button>
  );
}
