import React from "react";

/**
 * Простейший рендерер markdown в React-узлы.
 * Поддерживает:
 *   **жирный**
 *   *курсив*
 *   [текст](url)
 *   - элемент списка (если строка начинается с "- ")
 *
 * Полный синтаксис не нужен: тулбар редактора генерирует ровно эти конструкции.
 */

/**
 * Глобальное событие "перемотать видео" на странице. Любой кликабельный
 * таймкод диспатчит его, VideoPlayer ловит и делает seek + play.
 */
export const SEEK_EVENT = "attentio:seek";

export function dispatchSeek(seconds: number) {
  window.dispatchEvent(new CustomEvent(SEEK_EVENT, { detail: { seconds } }));
}

// Парсит "M:SS" / "H:MM:SS" в секунды. Возвращает null если паттерн некорректен.
function parseTimecode(s: string): number | null {
  const parts = s.split(":").map((x) => parseInt(x, 10));
  if (parts.some((n) => isNaN(n))) return null;
  if (parts.length === 2) {
    const [m, sec] = parts;
    if (m < 0 || sec < 0 || sec >= 60) return null;
    return m * 60 + sec;
  }
  if (parts.length === 3) {
    const [h, m, sec] = parts;
    if (h < 0 || m < 0 || m >= 60 || sec < 0 || sec >= 60) return null;
    return h * 3600 + m * 60 + sec;
  }
  return null;
}

/**
 * Перебирает строку и подменяет любые таймкоды формата "M:SS" / "H:MM:SS"
 * на кликабельные кнопки. По клику диспатчит SEEK_EVENT.
 */
export function renderWithTimecodes(text: string): React.ReactNode[] {
  if (!text) return [];
  const re = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/g;
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text)) !== null) {
    const seconds = parseTimecode(m[0]);
    if (seconds === null) continue;
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(
      <button
        key={`tc-${key++}`}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          dispatchSeek(seconds);
        }}
        className="text-emerald-400 hover:text-emerald-300 hover:underline font-mono tabular-nums"
      >
        {m[0]}
      </button>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * Готовит заголовок к показу в одну строку: убирает "list-style" префиксы
 * у строк ("- " / "* "), вырезает обёртки списка/абзацев, склеивает строки
 * через "*". Применять перед renderInline для полей вроде title.
 */
export function flattenForTitle(text: string): string {
  if (!text) return "";
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-*]\s+/, "").trim())
    .filter((l) => l.length > 0);
  return lines.join(" • ");
}

// Обрабатывает inline-разметку внутри одной строки.
// Опционально внутри plain-text сегментов превращает "M:SS" / "H:MM:SS"
// в кликабельные таймкоды (для описания/комментов видео).
export function renderInline(
  text: string,
  opts: { withTimecodes?: boolean } = {},
): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  // Регулярка ловит **bold**, *italic*, [text](url) - в порядке приоритета.
  // Жадность отключена: \*\*([^*]+?)\*\* - короткое совпадение.
  const re = /(\*\*([^*]+?)\*\*|\*([^*]+?)\*|\[([^\]]+?)\]\(([^)]+?)\))/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  // Хелпер: добавить plain-фрагмент текста, при необходимости подменив таймкоды.
  const pushText = (s: string) => {
    if (!s) return;
    if (opts.withTimecodes) {
      out.push(<React.Fragment key={`pt-${key++}`}>{renderWithTimecodes(s)}</React.Fragment>);
    } else {
      out.push(s);
    }
  };
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      pushText(text.slice(last, m.index));
    }
    if (m[2] !== undefined) {
      out.push(<strong key={key++}>{m[2]}</strong>);
    } else if (m[3] !== undefined) {
      out.push(<em key={key++}>{m[3]}</em>);
    } else if (m[4] !== undefined && m[5] !== undefined) {
      // Если у URL нет протокола - добавляем https://, иначе браузер
      // считает ссылку относительной и делает редирект на /home/post/<host>.
      const raw = m[5].trim();
      const href = /^([a-z][a-z0-9+.-]*):/i.test(raw) ? raw : `https://${raw}`;
      out.push(
        <a
          key={key++}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-400 hover:text-emerald-300 underline break-all"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {m[4]}
        </a>,
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    pushText(text.slice(last));
  }
  return out;
}

/**
 * Рендерит блок текста с markdown:
 * - группирует подряд идущие "- " строки в <ul>
 * - остальные строки рендерит как параграфы с inline-разметкой
 *
 * Параметр withTimecodes - если true, "M:SS"/"H:MM:SS" внутри plain-текста
 * становятся кликабельными (для описания / комментов на странице видео).
 */
export function renderMarkdown(
  text: string,
  opts: { withTimecodes?: boolean } = {},
): React.ReactNode {
  if (!text) return null;
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];
  let listBuf: string[] = [];
  let key = 0;

  const flushList = () => {
    if (listBuf.length === 0) return;
    blocks.push(
      <ul key={key++} className="list-disc pl-6 space-y-1 my-2">
        {listBuf.map((item, i) => (
          <li key={i}>{renderInline(item, opts)}</li>
        ))}
      </ul>,
    );
    listBuf = [];
  };

  for (const line of lines) {
    if (line.startsWith("- ")) {
      listBuf.push(line.slice(2));
    } else {
      flushList();
      if (line.trim() === "") {
        blocks.push(<br key={key++} />);
      } else {
        blocks.push(<p key={key++}>{renderInline(line, opts)}</p>);
      }
    }
  }
  flushList();

  return <>{blocks}</>;
}
