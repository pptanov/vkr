/**
 * VITE_API_ORIGIN - полный origin бэкенда, если фронт на другом хосте.
 * Пусто (по умолчанию в Docker) - запросы идут на тот же хост (/api, /media).
 */
const origin = (import.meta.env.VITE_API_ORIGIN ?? "").replace(/\/$/, "");

export const API_BASE_URL = origin ? `${origin}/api` : "/api";

/** URL файла из API (часто путь вида /media/...). */
export function mediaUrl(path: string | undefined | null): string {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return `${origin}${path}`;
}
