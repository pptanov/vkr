/**
 * Локальный генератор плейсхолдеров.
 * Заменяет старую зависимость от Unsplash API детерминированными SVG data-URI.
 * Без внешних HTTP-запросов - работает офлайн, API-ключ не нужен.
 */

const cache = new Map<string, string>();

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/** Генерирует data-URI с градиентным SVG на основе строки-запроса. */
function generatePlaceholder(query: string): string {
  const h = hashCode(query);
  const hue1 = h % 360;
  const hue2 = (hue1 + 40) % 360;
  const initials = query
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
    <defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="hsl(${hue1},60%,35%)"/>
      <stop offset="100%" stop-color="hsl(${hue2},50%,25%)"/>
    </linearGradient></defs>
    <rect width="400" height="400" fill="url(#g)"/>
    <text x="200" y="215" text-anchor="middle" font-family="Arial,sans-serif"
      font-size="96" font-weight="bold" fill="rgba(255,255,255,0.3)">${initials}</text>
  </svg>`;

  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Возвращает URL плейсхолдера для заданного запроса.
 * Drop-in замена старой функции на базе Unsplash.
 * Оставлен async для обратной совместимости с вызывающим кодом.
 */
export async function unsplash_tool(query: string): Promise<string> {
  if (cache.has(query)) return cache.get(query)!;
  const url = generatePlaceholder(query);
  cache.set(query, url);
  return url;
}
