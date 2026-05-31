import { useState, useRef } from "react";
import { useNavigate } from "react-router";
import type { FeedItem } from "../services/studio";
import { Play, Heart, MessageCircle, Eye, Loader2, MoreVertical } from "lucide-react";
import { mediaUrl } from "../../config";
import { timeAgo, formatCompactNumber, formatDuration, formatPostDate } from "../utils/format";
import { renderMarkdown, renderInline, flattenForTitle } from "../utils/markdown";
import { DopamineIcon } from "./DopamineIcon";
import { PlaylistPicker } from "./PlaylistPicker";
import { PostImageGrid } from "./PostImageGrid";

// Прячем сломанные аватарки и превью вместо стандартной иконки браузера.
// Покрывает истёкшие подписанные URL и ERR_CONNECTION_RESET.
const hideOnError: React.ReactEventHandler<HTMLImageElement> = (e) => {
  (e.currentTarget as HTMLImageElement).style.display = "none";
};

export function ApiPostCard({ item }: { item: FeedItem }) {
  const navigate = useNavigate();
  const imageUrls = item.images.map((u) => mediaUrl(u));
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => navigate(`/home/post/${item.public_id ?? item.id}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate(`/home/post/${item.public_id ?? item.id}`);
        }
      }}
      className="group relative bg-transparent rounded-lg p-4 sm:p-6 border-2 border-dashed border-white/10 cursor-pointer hover:border-solid hover:bg-emerald-500/5 hover:border-emerald-400/80 hover:shadow-[0_0_32px_rgba(52,211,153,0.4)] transition-all duration-200 text-left"
    >
      <div
        className="flex items-center gap-3 mb-4 cursor-pointer"
        onClick={(e) => { e.stopPropagation(); navigate(`/home/author/${item.author_id}`); }}
      >
        {item.author_avatar ? (
          <img
            src={item.author_avatar}
            alt={item.author_name}
            className="w-10 h-10 rounded-full object-cover" onError={hideOnError}
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 font-bold">
            {item.author_name.charAt(0)}
          </div>
        )}
        <div>
          <h4 className="text-white font-medium hover:text-emerald-400 transition-colors">{item.author_name}</h4>
          <p className="text-xs text-gray-400">{formatPostDate(item.created_at)}</p>
        </div>
      </div>

      {item.title && (
        <h3 className="text-white font-bold text-lg mb-2 leading-tight">
          {renderInline(flattenForTitle(item.title))}
        </h3>
      )}
      {item.content && (
        // Подсыхающий хвост: маска-градиент гасит последнюю строку текста
        // до ~50%, давая визуальный сигнал "текст обрезан, есть продолжение".
        // Совмещаем с line-clamp-4, чтобы блок не вылезал по высоте.
        <div
          className="text-white mb-4 line-clamp-4 [&_p]:inline"
          style={{
            WebkitMaskImage:
              "linear-gradient(to bottom, black 75%, rgba(0,0,0,0.5) 100%)",
            maskImage:
              "linear-gradient(to bottom, black 75%, rgba(0,0,0,0.5) 100%)",
          }}
        >
          {renderMarkdown(item.content)}
        </div>
      )}

      {imageUrls.length > 0 && (
        <div className="mb-4">
          <PostImageGrid images={imageUrls} disabled />
        </div>
      )}

      {/* Статистика: без верхней разделительной линии, выключка вправо. */}
      <div className="flex items-center justify-end gap-6 text-gray-400 text-sm">
        <span className="flex items-center gap-1.5">
          <Heart className="w-4 h-4" /> {item.likes_count}
        </span>
        <span className="flex items-center gap-1.5">
          <MessageCircle className="w-4 h-4" /> {item.comments_count}
        </span>
        <span className="flex items-center gap-1.5">
          <Eye className="w-4 h-4" /> {item.views_count}
        </span>
      </div>

      {/* Троеточие справа сверху; меню открывается на hover, выпадает вниз */}
      <PlaylistMenuTrigger
        kind="post"
        objectId={item.id}
        open={menuOpen}
        setOpen={setMenuOpen}
        className="absolute top-3 right-3"
        placement="bottom"
        align="right"
      />
    </div>
  );
}

// Триггер 3-точечного меню с hover-логикой:
// курсор зашёл на иконку или на сам выпадающий список - меню открыто;
// ушёл - закрываем через короткий таймаут, чтобы не "дёргалось"
// при пересечении пустого зазора между триггером и попапом.
function PlaylistMenuTrigger({
  kind, objectId, open, setOpen, className, placement, align,
}: {
  kind: "video" | "post";
  objectId: number;
  open: boolean;
  setOpen: (v: boolean) => void;
  className?: string;
  placement: "top" | "bottom";
  align: "left" | "right";
}) {
  // Hover-intent: открываем не сразу, а с задержкой 300мс - чтобы случайный
  // проход курсора не дёргал меню. Закрытие тоже с короткой задержкой,
  // чтобы успеть перевести курсор с кнопки в попап через зазор.
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);
  const clearTimers = () => {
    if (openTimer.current) { window.clearTimeout(openTimer.current); openTimer.current = null; }
    if (closeTimer.current) { window.clearTimeout(closeTimer.current); closeTimer.current = null; }
  };
  const onEnter = () => {
    clearTimers();
    if (open) return;
    openTimer.current = window.setTimeout(() => {
      setOpen(true);
      openTimer.current = null;
    }, 250);
  };
  const onLeave = () => {
    clearTimers();
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      closeTimer.current = null;
    }, 200);
  };
  return (
    <div
      className={className}
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen(!open); }}
        aria-label="More options"
        className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
          open
            ? "bg-white/15 text-white"
            : "text-gray-500 opacity-0 group-hover:opacity-100 hover:bg-white/10 hover:text-white"
        }`}
      >
        <MoreVertical className="w-4 h-4" />
      </button>
      <PlaylistPicker
        kind={kind}
        objectId={objectId}
        open={open}
        onClose={() => setOpen(false)}
        placement={placement}
        align={align}
      />
    </div>
  );
}

export function ApiVideoCard({ item }: { item: FeedItem }) {
  const navigate = useNavigate();
  const thumbnailUrl = item.thumbnail ? mediaUrl(item.thumbnail) : "";
  const duration = formatDuration(item.duration);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div
      className="group relative cursor-pointer"
      role="button"
      tabIndex={0}
      onClick={() => navigate(`/home/video/${item.public_id ?? item.id}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate(`/home/video/${item.public_id ?? item.id}`);
        }
      }}
    >
      <div className="relative aspect-video bg-black rounded-xl overflow-hidden mb-3 ring-1 ring-white/5 group-hover:ring-[3px] group-hover:ring-emerald-400/80 group-hover:ring-offset-2 group-hover:ring-offset-[#0a0a0a] group-hover:shadow-[0_0_32px_rgba(52,211,153,0.4)] transition-all duration-200">
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-500 ease-out" onError={hideOnError}
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-emerald-500/20 to-teal-500/20 flex items-center justify-center">
            <Play className="w-12 h-12 text-gray-500" />
          </div>
        )}

        {/* Оверлей play на ховер - прозрачный, белая жирная иконка */}
        <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
          <Play
            className="w-16 h-16 text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]"
            strokeWidth={2.5}
            fill="none"
          />
        </div>

        {/* Сверху по центру (только на ховере): дата */}
        <div className="absolute top-2 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 translate-y-[-4px] group-hover:translate-y-0 transition-all duration-200 pointer-events-none">
          <span className="px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md border border-white/10 text-white text-[11px] font-medium">
            {timeAgo(item.created_at)}
          </span>
        </div>

        {/* Слева сверху: статус обработки (только пока идёт) */}
        {item.processing_status && item.processing_status !== "completed" && (
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/90 text-white flex items-center gap-1 backdrop-blur-sm">
            <Loader2 className="w-3 h-3 animate-spin" />
            {item.processing_status === "pending" ? "In queue" : item.processing_status === "failed" ? "Error" : "Processing"}
          </div>
        )}

        {/* Слева снизу: просмотры */}
        <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md text-white text-[11px] font-medium flex items-center gap-1 pointer-events-none">
          <Eye className="w-3 h-3" />
          {formatCompactNumber(item.views_count)}
        </span>

        {/* По центру снизу: DI (glass, иконка молекулы дофамина + число) */}
        {(!item.processing_status || item.processing_status === "completed") && item.dopamine_index > 0 && (() => {
          // Рамка и фон остаются семантичными (зелёный/жёлтый/красный по уровню DI);
          // само число - нейтральный бело-металлический градиент, чтобы
          // читалось как "оценка", а не дублировало цвет дважды.
          const lowC = "border-emerald-400/30 bg-emerald-500/15";
          const midC = "border-yellow-400/30 bg-yellow-500/15";
          const highC = "border-red-400/30 bg-red-500/15";
          const cls = item.dopamine_index <= 33 ? lowC : item.dopamine_index <= 66 ? midC : highC;
          const iconColor = item.dopamine_index <= 33 ? "#a7f3d0" : item.dopamine_index <= 66 ? "#fef08a" : "#fecaca";
          const glow = item.dopamine_index <= 33 ? "rgba(52,211,153,0.8)" : item.dopamine_index <= 66 ? "rgba(250,204,21,0.8)" : "rgba(248,113,113,0.9)";
          return (
            <div
              className={`absolute bottom-2 left-1/2 -translate-x-1/2 pl-1.5 pr-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono tracking-wider backdrop-blur-md border pointer-events-none flex items-center gap-1 ${cls}`}
            >
              <DopamineIcon className="w-5 h-3.5" color={iconColor} glow={glow} />
              <span className="text-metallic-light">{item.dopamine_index}</span>
            </div>
          );
        })()}

        {/* Справа снизу: длительность */}
        {duration && (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 backdrop-blur-sm text-white text-[11px] font-semibold font-mono pointer-events-none">
            {duration}
          </span>
        )}
      </div>

      {/* Мета: заголовок по центру, ниже строка [аватар | имя канала] */}
      <div className="px-1 flex flex-col items-center text-center">
        <h3 className="text-white font-medium line-clamp-2 mb-2 leading-snug">
          {item.title}
        </h3>
        <div className="flex items-center justify-center gap-2.5 max-w-full">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); navigate(`/home/author/${item.author_id}`); }}
            className="flex-shrink-0"
          >
            {item.author_avatar ? (
              <img
                src={item.author_avatar}
                alt={item.author_name}
                className="w-9 h-9 rounded-full object-cover ring-1 ring-white/10 hover:ring-emerald-400 transition-all" onError={hideOnError}
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-500/40 to-teal-500/40 flex items-center justify-center text-white font-bold text-sm ring-1 ring-white/10 hover:ring-emerald-400 transition-all">
                {item.author_name.charAt(0)}
              </div>
            )}
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); navigate(`/home/author/${item.author_id}`); }}
            className="text-sm text-gray-400 hover:text-emerald-300 transition-colors truncate"
          >
            {item.author_name}
          </button>
        </div>
      </div>

      {/* Троеточие справа снизу карточки; меню открывается на hover, выпадает вверх */}
      <PlaylistMenuTrigger
        kind="video"
        objectId={item.id}
        open={menuOpen}
        setOpen={setMenuOpen}
        className="absolute bottom-2 right-2"
        placement="top"
        align="right"
      />
    </div>
  );
}
