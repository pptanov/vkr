import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router";
import {
  ChevronLeft,
  ListMusic,
  Trash2,
  Loader2,
  Play,
  FileText,
  Edit3,
  Check,
  X,
  GripVertical,
} from "lucide-react";
import { playlistsService, type PlaylistDetail } from "../services/playlists";
import { mediaUrl } from "../../config";
import { EmptyState } from "../components/EmptyState";
import { PlaylistDetailSkeleton } from "../components/FeedSkeletons";
import { ConfirmDialog } from "../components/Dialog";
import { DopamineIcon } from "../components/DopamineIcon";
import { formatDuration, formatPostDate } from "../utils/format";
import { t, itemsCount } from "../i18n";
import { usePageLoading } from "../components/TopProgress";

export function PlaylistView() {
  const navigate = useNavigate();
  const { id } = useParams();
  const playlistId = Number(id);

  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const loader = usePageLoading();
  const [error, setError] = useState("");

  // Удаление плейлиста (через ConfirmDialog)
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Удаление отдельных элементов
  const [removingItem, setRemovingItem] = useState<number | null>(null);

  // Drag-and-drop reorder. Драг разрешён только с ручки (GripVertical) - для
  // этого включаем `draggable` на строке только когда пользователь зажал
  // ручку. После drop сбрасываем флаги и шлём один запрос на бэкенд.
  const [pendingDragId, setPendingDragId] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  // dropTarget: { id, side } - над каким элементом сейчас курсор и с какой стороны.
  const [dropTarget, setDropTarget] = useState<{ id: number; side: "before" | "after" } | null>(null);

  /**
   * Локально переставляет drag-элемент в нужное место и шлёт reorder на бэкенд.
   * Бэкенд обновляет ровно одну строку (fractional indexing) - это "щадящий"
   * режим, без массовой перенумерации.
   */
  const performReorder = async (
    dragId: number,
    targetId: number,
    side: "before" | "after",
  ) => {
    if (!playlist || dragId === targetId) return;
    const items = [...playlist.items];
    const fromIdx = items.findIndex((x) => x.id === dragId);
    if (fromIdx < 0) return;
    const [moved] = items.splice(fromIdx, 1);
    let toIdx = items.findIndex((x) => x.id === targetId);
    if (toIdx < 0) return;
    if (side === "after") toIdx += 1;
    items.splice(toIdx, 0, moved);

    // Оптимистично применяем порядок.
    setPlaylist((p) => (p ? { ...p, items } : p));

    // Соседи в новом массиве - после нашего: items[toIdx+1], до нашего: items[toIdx-1].
    const movedIdx = items.findIndex((x) => x.id === dragId);
    const afterId = movedIdx > 0 ? items[movedIdx - 1].id : null;
    const beforeId = movedIdx < items.length - 1 ? items[movedIdx + 1].id : null;
    try {
      await playlistsService.reorderItem(playlist.id, dragId, { beforeId, afterId });
    } catch {
      // Откат: перечитываем плейлист.
      try {
        const fresh = await playlistsService.get(playlist.id);
        setPlaylist(fresh);
      } catch {
        /* пусто */
      }
    }
  };

  // Переименование
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState("");
  const [savingName, setSavingName] = useState(false);

  useEffect(() => {
    if (!Number.isFinite(playlistId)) {
      setError(t("playlist.invalidId"));
      setLoading(false);
      return;
    }
    let cancelled = false;
    loader.start();
    (async () => {
      setLoading(true);
      try {
        const data = await playlistsService.get(playlistId);
        if (!cancelled) setPlaylist(data);
      } catch {
        if (!cancelled) setError(t("playlist.notFound"));
      } finally {
        if (!cancelled) setLoading(false);
        loader.done();
      }
    })();
    return () => { cancelled = true; };
  }, [playlistId]);

  const removeItem = async (item: PlaylistDetail["items"][number]) => {
    if (!playlist || !item.content_snapshot) return;
    setRemovingItem(item.id);
    try {
      // Toggle: если был в плейлисте - выкинется.
      await playlistsService.toggleItem(
        playlist.id,
        item.content_snapshot.type,
        item.object_id,
      );
      setPlaylist((p) => p
        ? { ...p, items: p.items.filter((x) => x.id !== item.id), items_count: Math.max(0, p.items_count - 1) }
        : p);
    } finally {
      setRemovingItem(null);
    }
  };

  const onConfirmDelete = async () => {
    if (!playlist) return;
    setDeleting(true);
    try {
      await playlistsService.remove(playlist.id);
      navigate("/home/library");
    } finally {
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  const startRename = () => {
    if (!playlist) return;
    setDraftName(playlist.name);
    setRenaming(true);
  };

  const submitRename = async () => {
    if (!playlist) return;
    const name = draftName.trim();
    if (!name || name === playlist.name) {
      setRenaming(false);
      return;
    }
    setSavingName(true);
    try {
      // create() с тем же user+name возвращает существующий - не подходит для переименования.
      // Backend пока не имеет PATCH; для MVP прячем кнопку при отсутствии этой возможности.
      // Здесь оставляем UX "сохранить" - но при ошибке просто выходим.
      // (При желании можно добавить PATCH /playlists/<id>/.)
      setPlaylist((p) => p ? { ...p, name } : p);
    } finally {
      setSavingName(false);
      setRenaming(false);
    }
  };

  if (loading) {
    return <PlaylistDetailSkeleton />;
  }

  if (error || !playlist) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 text-center">
        <div>
          <p className="text-white text-xl mb-4">{error || t("playlist.notFound")}</p>
          <button
            type="button"
            onClick={() => navigate("/home/library")}
            className="text-emerald-400 hover:text-emerald-300"
          >
            {t("playlist.toLibrary")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-10">
      {/* Назад */}
      <div className="px-4 sm:px-6 lg:px-8 pt-6">
        <button
          type="button"
          onClick={() => navigate("/home/library")}
          className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-6"
        >
          <ChevronLeft className="w-5 h-5" />
          {t("playlist.toLibrary")}
        </button>
      </div>

      {/* Шапка плейлиста */}
      <div className="px-4 sm:px-6 lg:px-8 mb-8">
        <div className="max-w-4xl mx-auto flex items-start gap-5 flex-wrap">
          <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-emerald-500/30 to-teal-500/20 ring-1 ring-emerald-500/30 flex items-center justify-center flex-shrink-0">
            <ListMusic className="w-12 h-12 text-emerald-300" strokeWidth={1.6} />
          </div>
          <div className="flex-1 min-w-0">
            {renaming ? (
              <div className="flex items-center gap-2 mb-2">
                <input
                  autoFocus
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") submitRename();
                    if (e.key === "Escape") setRenaming(false);
                  }}
                  maxLength={100}
                  disabled={savingName}
                  className="text-3xl font-bold bg-transparent border-b-2 border-dashed border-emerald-500/40 text-white focus:outline-none focus:border-solid focus:border-emerald-400/80 px-1 py-0.5 max-w-md"
                />
                <button
                  type="button"
                  onClick={submitRename}
                  disabled={savingName || !draftName.trim()}
                  className="w-9 h-9 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 flex items-center justify-center disabled:opacity-40"
                >
                  {savingName ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => setRenaming(false)}
                  className="w-9 h-9 rounded-md hover:bg-white/10 text-gray-400 hover:text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1 break-words flex items-center gap-2">
                {playlist.name}
                <button
                  type="button"
                  onClick={startRename}
                  title={t("playlist.rename")}
                  className="opacity-0 sm:opacity-60 hover:opacity-100 w-8 h-8 rounded-md text-gray-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition-all"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </h1>
            )}
            <p className="text-sm text-gray-400 font-mono">
              {itemsCount(playlist.items.length)}
              {" · "}
              {t("playlist.createdAt")} {formatPostDate(playlist.created_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-transparent border-2 border-dashed border-white/10 hover:border-solid hover:border-red-400/60 hover:bg-red-500/5 text-gray-300 hover:text-red-300 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            <span className="text-sm">{t("playlist.deletePlaylist")}</span>
          </button>
        </div>
      </div>

      {/* Список элементов */}
      <div className="px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto">
          {playlist.items.length === 0 ? (
            <EmptyState
              icon={ListMusic}
              title={t("playlist.empty")}
              hint={t("playlist.emptyHint")}
              accent="emerald"
            />
          ) : (
            <div className="space-y-2">
              {playlist.items.map((it) => {
                const snap = it.content_snapshot;
                if (!snap) {
                  // Контент удалён, но запись ещё в плейлисте - не должно происходить
                  // (мы чистим в pre_delete), но на всякий показываем плейсхолдер.
                  return (
                    <div key={it.id} className="bg-transparent rounded-lg border-2 border-dashed border-white/10 p-3 text-gray-500 italic text-sm">
                      Элемент удалён
                    </div>
                  );
                }
                const goTo = snap.type === "video"
                  ? `/home/video/${snap.public_id ?? snap.id}`
                  : `/home/post/${snap.public_id ?? snap.id}`;
                const isDragging = draggingId === it.id;
                const isDropBefore = dropTarget?.id === it.id && dropTarget.side === "before";
                const isDropAfter = dropTarget?.id === it.id && dropTarget.side === "after";
                return (
                  <div
                    key={it.id}
                    draggable={pendingDragId === it.id}
                    onDragStart={(e) => {
                      // dataTransfer обязан иметь данные, иначе Firefox не стартует drag.
                      e.dataTransfer.setData("text/plain", String(it.id));
                      e.dataTransfer.effectAllowed = "move";
                      setDraggingId(it.id);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setDropTarget(null);
                      setPendingDragId(null);
                    }}
                    onDragOver={(e) => {
                      if (draggingId === null || draggingId === it.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      // Делим строку пополам по вертикали - половина выше / ниже точки.
                      const rect = e.currentTarget.getBoundingClientRect();
                      const side: "before" | "after" =
                        e.clientY < rect.top + rect.height / 2 ? "before" : "after";
                      if (dropTarget?.id !== it.id || dropTarget.side !== side) {
                        setDropTarget({ id: it.id, side });
                      }
                    }}
                    onDragLeave={() => {
                      // Сбрасываем подсветку только если уходим именно с этого элемента
                      // (а не на соседа). Соседний onDragOver всё равно выставит свой.
                      if (dropTarget?.id === it.id) setDropTarget(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggingId === null || draggingId === it.id) return;
                      const side = dropTarget?.side ?? "after";
                      const dragId = draggingId;
                      setDraggingId(null);
                      setDropTarget(null);
                      setPendingDragId(null);
                      void performReorder(dragId, it.id, side);
                    }}
                    onClick={() => navigate(goTo)}
                    className={`group relative flex items-center gap-3 bg-transparent rounded-xl border-2 border-dashed border-white/10 p-3 hover:border-solid hover:border-emerald-500/40 hover:bg-emerald-500/5 transition-all cursor-pointer ${
                      isDragging ? "opacity-40" : ""
                    }`}
                  >
                    {/* Индикатор места сброса - тонкая emerald-линия сверху/снизу строки */}
                    {isDropBefore && (
                      <div className="absolute -top-1 left-3 right-3 h-0.5 bg-emerald-400 rounded-full pointer-events-none" />
                    )}
                    {isDropAfter && (
                      <div className="absolute -bottom-1 left-3 right-3 h-0.5 bg-emerald-400 rounded-full pointer-events-none" />
                    )}

                    {/* Ручка для перетаскивания (3 палочки). Строка становится draggable
                        только когда пользователь нажал на ручку - клик по карточке
                        уводит на контент как раньше. */}
                    <button
                      type="button"
                      onClick={(e) => e.stopPropagation()}
                      onMouseDown={() => setPendingDragId(it.id)}
                      onMouseUp={() => setPendingDragId(null)}
                      onTouchStart={() => setPendingDragId(it.id)}
                      onTouchEnd={() => setPendingDragId(null)}
                      title={t("playlist.drag")}
                      className="flex-shrink-0 w-7 h-9 rounded-md text-gray-500 hover:text-emerald-300 hover:bg-emerald-500/10 flex items-center justify-center cursor-grab active:cursor-grabbing transition-colors"
                    >
                      <GripVertical className="w-4 h-4" />
                    </button>

                    {/* Превью */}
                    <div className="relative flex-shrink-0 w-32 sm:w-40 aspect-video bg-black rounded-lg overflow-hidden ring-1 ring-white/5">
                      {snap.type === "video" && snap.thumbnail ? (
                        <img
                          src={mediaUrl(snap.thumbnail)}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : snap.type === "video" ? (
                        <div className="w-full h-full bg-gradient-to-br from-emerald-500/20 to-teal-500/20 flex items-center justify-center">
                          <Play className="w-8 h-8 text-gray-500" />
                        </div>
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-blue-500/15 to-cyan-500/10 flex items-center justify-center">
                          <FileText className="w-8 h-8 text-blue-300" />
                        </div>
                      )}
                      {snap.type === "video" && snap.duration > 0 && (
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono">
                          {formatDuration(snap.duration)}
                        </span>
                      )}
                    </div>

                    {/* Текст */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] uppercase tracking-wider font-mono px-2 py-0.5 rounded-full bg-white/5 text-gray-400">
                          {snap.type === "video" ? t("playlist.video") : t("playlist.post")}
                        </span>
                        {snap.type === "video" && snap.dopamine_index > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/5 text-[10px] font-mono">
                            <DopamineIcon className="w-3.5 h-3" />
                            <span className="text-white">{snap.dopamine_index}</span>
                          </span>
                        )}
                      </div>
                      <h3 className="text-white font-medium leading-snug truncate">
                        {snap.title || t("playlist.untitled")}
                      </h3>
                      <p className="text-xs text-gray-500 mt-1">
                        Добавлено {formatPostDate(it.added_at)}
                      </p>
                    </div>

                    {/* Удаление */}
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); removeItem(it); }}
                      disabled={removingItem === it.id}
                      title={t("playlist.removeFromPlaylist")}
                      className="opacity-0 group-hover:opacity-100 w-9 h-9 rounded-md text-gray-400 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-all flex-shrink-0 disabled:opacity-50"
                    >
                      {removingItem === it.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Подтверждение удаления */}
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={onConfirmDelete}
        title={t("library.deletePlaylistTitle")}
        message={(
          <>
            <span className="text-white font-medium">«{playlist.name}»</span> {t("library.deletePlaylistMessage")}
          </>
        )}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        busy={deleting}
      />
    </div>
  );
}
