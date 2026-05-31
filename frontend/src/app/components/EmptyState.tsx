import type { LucideIcon } from "lucide-react";

type Props = {
  icon: LucideIcon;
  title: string;
  hint?: string;
  /** доп. дей­ствие справа от текста - кнопка/линк */
  action?: React.ReactNode;
  /** оттенок акцента - emerald (по умолчанию), violet, rose ... */
  accent?: "emerald" | "pink" | "amber" | "violet";
  className?: string;
};

const ACCENTS: Record<NonNullable<Props["accent"]>, { ring: string; bg: string; icon: string }> = {
  emerald: {
    ring: "ring-emerald-500/20",
    bg: "from-emerald-500/15 to-teal-500/10",
    icon: "text-emerald-300",
  },
  pink: {
    ring: "ring-pink-500/20",
    bg: "from-pink-500/15 to-rose-500/10",
    icon: "text-pink-300",
  },
  amber: {
    ring: "ring-amber-500/20",
    bg: "from-amber-500/15 to-orange-500/10",
    icon: "text-amber-300",
  },
  violet: {
    ring: "ring-violet-500/20",
    bg: "from-violet-500/15 to-fuchsia-500/10",
    icon: "text-violet-300",
  },
};

/**
 * Универсальная заглушка "здесь пока пусто" - кружок с иконкой,
 * заголовок и опциональная подсказка/действие. Используется в фидах,
 * комментариях, библиотеке и т.п.
 */
export function EmptyState({ icon: Icon, title, hint, action, accent = "emerald", className = "" }: Props) {
  const a = ACCENTS[accent];
  return (
    <div className={`flex flex-col items-center justify-center text-center py-10 px-4 ${className}`}>
      <div
        className={`w-20 h-20 rounded-full bg-gradient-to-br ${a.bg} ring-1 ${a.ring} flex items-center justify-center mb-4 shadow-lg shadow-black/20`}
      >
        <Icon className={`w-9 h-9 ${a.icon}`} strokeWidth={1.5} />
      </div>
      <p className="text-white font-medium text-base">{title}</p>
      {hint && <p className="text-gray-500 text-sm mt-1.5 max-w-md">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
