/**
 * Хелперы форматирования - даты в стиле YouTube, компактные числа, длительность.
 */

/** "5min ago", "2w ago", "1y ago" - короткая форма в стиле YouTube. */
export function timeAgo(dateInput: string | Date): string {
  const now = Date.now();
  const then = typeof dateInput === "string" ? new Date(dateInput).getTime() : dateInput.getTime();
  const diff = Math.max(0, Math.floor((now - then) / 1000));

  if (diff < 5) return "just now";
  if (diff < 60) return `${diff}s ago`;

  const min = Math.floor(diff / 60);
  if (min < 60) return `${min}min ago`;

  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;

  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;

  const w = Math.floor(d / 7);
  if (w < 5) return `${w}w ago`;

  const mo = Math.floor(d / 30);
  if (mo < 12) return `${mo}mo ago`;

  const y = Math.floor(d / 365);
  return `${y}y ago`;
}

/**
 * Дата поста в стиле "1 января" (текущий год) или "1 января 2024" (другой год).
 * Локализована под текущий язык интерфейса (ru / en).
 */
export function formatPostDate(dateInput: string | Date, locale: "ru" | "en" = "ru"): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  const opts: Intl.DateTimeFormatOptions = sameYear
    ? { day: "numeric", month: "long" }
    : { day: "numeric", month: "long", year: "numeric" };
  const lc = locale === "ru" ? "ru-RU" : "en-US";
  return new Intl.DateTimeFormat(lc, opts).format(d);
}

/** 1 234 -> "1.2K", 1 234 567 -> "1.2M" */
export function formatCompactNumber(n: number | undefined | null): string {
  if (n == null) return "0";
  if (n < 1000) return String(n);
  if (n < 1_000_000) return (n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "") + "K";
  if (n < 1_000_000_000) return (n / 1_000_000).toFixed(n < 10_000_000 ? 1 : 0).replace(/\.0$/, "") + "M";
  return (n / 1_000_000_000).toFixed(1).replace(/\.0$/, "") + "B";
}

/**
 * Форматирует длительность в "M:SS" или "H:MM:SS".
 * Принимает секунды (number) либо уже отформатированную строку (отдаёт как есть).
 */
export function formatDuration(input: string | number | undefined | null): string {
  if (input == null || input === "") return "";
  if (typeof input === "string") {
    // Если уже похоже на "M:SS" или "H:MM:SS" - возвращаем как есть
    if (/^\d+:\d{2}(:\d{2})?$/.test(input)) return input;
    // Иначе пытаемся распарсить как число секунд
    const n = Number(input);
    if (!Number.isFinite(n)) return "";
    input = n;
  }
  const total = Math.max(0, Math.floor(input));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (x: number) => String(x).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
