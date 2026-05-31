import { useEffect, useRef, useState } from "react";
import { Clock, Check, ListMusic, Loader2 } from "lucide-react";
import { playlistsService, type PlaylistSummary } from "../services/playlists";

type Props = {
  /** Тип контента для toggle. */
  kind: "video" | "post";
  /** Числовой PK контента. */
  objectId: number;
  /** Управляется снаружи. */
  open: boolean;
  /** Колбек закрытия (клик вне / выбор пункта). */
  onClose: () => void;
  /** Куда пристыковать дропдаун: top - выпадает вверх, bottom - вниз. */
  placement?: "top" | "bottom";
  /** Выравнивание по горизонтали. */
  align?: "left" | "right";
  /** Класс для абсолютной обёртки (даёт смещение и/или отступ от триггера). */
  className?: string;
  /** Колбек, срабатывает после загрузки списка и после каждого toggle.
   *  Передаёт `true`, если контент сейчас в хотя бы одном плейлисте. */
  onContainsChange?: (inAny: boolean) => void;
};

/**
 * Компактный дропдаун-выбор плейлиста: "Watch later" вверху, ниже -
 * существующие плейлисты пользователя. Создание нового делается на странице
 * Library (здесь уже не лезем, чтобы держать минимализм).
 *
 * Дропдаун рендерит сам себя относительно ближайшего relative-родителя -
 * управляющий компонент сам решает, где его разместить.
 */
export function PlaylistPicker({
  kind,
  objectId,
  open,
  onClose,
  placement = "bottom",
  align = "right",
  className = "",
  onContainsChange,
}: Props) {
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Закрытие по клику вне.
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, onClose]);

  // Подгружаем плейлисты при открытии.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    playlistsService
      .list(kind, objectId)
      .then((data) => {
        if (cancelled) return;
        setPlaylists(data);
        onContainsChange?.(data.some((p) => p.contains === true));
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open, kind, objectId, onContainsChange]);

  const toggle = async (p: PlaylistSummary) => {
    if (busyId !== null) return;
    setBusyId(p.id);
    try {
      const res = await playlistsService.toggleItem(p.id, kind, objectId);
      setPlaylists((arr) => {
        const next = arr.map((x) => x.id === p.id
          ? { ...x, contains: res.added, items_count: res.items_count }
          : x);
        onContainsChange?.(next.some((y) => y.contains === true));
        return next;
      });
    } finally {
      setBusyId(null);
    }
  };

  // "Watch later" - обычный плейлист с зарезервированным именем; если его
  // ещё нет - создаём при первом тоггле.
  const onWatchLater = async () => {
    let wl = playlists.find((p) => p.name === "Watch later");
    if (!wl) {
      try {
        wl = await playlistsService.create("Watch later");
        setPlaylists((arr) => [{ ...wl!, contains: false }, ...arr]);
      } catch {
        return;
      }
    }
    toggle(wl);
  };

  if (!open) return null;

  const watchLater = playlists.find((p) => p.name === "Watch later");
  const others = playlists.filter((p) => p.name !== "Watch later");

  // Позиционирование от родителя-триггера. Управляется через placement+align.
  const posClass = [
    placement === "top" ? "bottom-full mb-1.5" : "top-full mt-1.5",
    align === "right" ? "right-0" : "left-0",
  ].join(" ");

  // Меню "выезжает" противоположно triggers'у: для bottom-placement ползёт
  // вниз (slide-in-from-top), для top - вверх (slide-in-from-bottom).
  // tw-animate-css уже подключён в проекте.
  const slideClass = placement === "top"
    ? "animate-in fade-in-0 slide-in-from-bottom-2"
    : "animate-in fade-in-0 slide-in-from-top-2";

  return (
    <div
      ref={ref}
      className={`absolute z-30 w-40 rounded-xl bg-gradient-to-br from-black/95 to-[#0a0a0a]/95 backdrop-blur-2xl border border-white/15 ring-1 ring-white/5 shadow-2xl shadow-black/70 py-1.5 duration-200 ease-out ${slideClass} ${posClass} ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onWatchLater}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-200 hover:bg-white/5 transition-colors text-left"
      >
        <Clock className="w-4 h-4 text-emerald-400 flex-shrink-0" />
        <span className="flex-1 truncate">Watch later</span>
        {watchLater?.contains && (
          <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
        )}
      </button>

      {(others.length > 0 || loading) && (
        <>
          <div className="my-1 border-t border-white/10" />
          <p className="px-3 pt-1 pb-0.5 text-[10px] uppercase tracking-wider text-gray-500 font-mono">
            Плейлисты
          </p>
        </>
      )}

      {loading && others.length === 0 && (
        <div className="px-3 py-3 flex items-center justify-center">
          <Loader2 className="w-4 h-4 text-gray-500 animate-spin" />
        </div>
      )}

      <div className="max-h-56 overflow-y-auto">
        {others.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => toggle(p)}
            disabled={busyId === p.id}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-gray-200 hover:bg-white/5 transition-colors text-left disabled:opacity-50"
          >
            <ListMusic className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span className="flex-1 truncate">{p.name}</span>
            <span className="text-[10px] text-gray-500 font-mono">{p.items_count}</span>
            {p.contains && <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />}
          </button>
        ))}
      </div>
    </div>
  );
}
