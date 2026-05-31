import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { Heart, Bookmark, Library as LibraryIcon, ListMusic, Plus, Loader2, Trash2, Check, X } from "lucide-react";
import { ApiPostCard, ApiVideoCard } from "../components/ApiFeedCards";
import { LibraryGridSkeleton } from "../components/FeedSkeletons";
import { EmptyState } from "../components/EmptyState";
import { ConfirmDialog } from "../components/Dialog";
import { engagementService } from "../services/engagement";
import { playlistsService, type PlaylistSummary } from "../services/playlists";
import type { FeedItem } from "../services/studio";
import { t, itemsCount } from "../i18n";
import { usePageLoading } from "../components/TopProgress";

type Tab = "liked" | "saved" | "playlists";

export function Library() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<Tab>("liked");
  const [likedItems, setLikedItems] = useState<FeedItem[]>([]);
  const [savedItems, setSavedItems] = useState<FeedItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Создание плейлиста
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [creatingBusy, setCreatingBusy] = useState(false);

  const loader = usePageLoading();
  useEffect(() => {
    let cancelled = false;
    loader.start();
    (async () => {
      setLoading(true);
      try {
        const [likedResp, savedResp, plList] = await Promise.all([
          engagementService.getLikedLibrary(),
          engagementService.getSavedLibrary(),
          playlistsService.list(),
        ]);
        if (!cancelled) {
          setLikedItems(likedResp.results);
          setSavedItems(savedResp.results);
          setPlaylists(plList);
        }
      } catch {
        if (!cancelled) {
          setLikedItems([]);
          setSavedItems([]);
          setPlaylists([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
        loader.done();
      }
    })();
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submitNewPlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    setCreatingBusy(true);
    try {
      const created = await playlistsService.create(name);
      setPlaylists((arr) => {
        if (arr.some((p) => p.id === created.id)) return arr;
        return [{ ...created, contains: null }, ...arr];
      });
      setNewName("");
      setCreating(false);
    } finally {
      setCreatingBusy(false);
    }
  };

  // Подтверждение удаления плейлиста через ConfirmDialog
  const [confirmDelete, setConfirmDelete] = useState<PlaylistSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const requestDelete = (p: PlaylistSummary) => setConfirmDelete(p);

  const performDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await playlistsService.remove(confirmDelete.id);
      setPlaylists((arr) => arr.filter((p) => p.id !== confirmDelete.id));
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const content = activeTab === "liked" ? likedItems : activeTab === "saved" ? savedItems : [];

  return (
    <div className="min-h-screen">
      <div className="px-4 sm:px-6 lg:px-8 pt-6 lg:pt-8 pb-4 text-center">
        <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2 inline-flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/20">
            <LibraryIcon className="w-5 h-5 text-emerald-300" strokeWidth={2} />
          </span>
          {t("library.title")}
        </h1>
        <p className="text-gray-400">{t("library.subtitle")}</p>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 mb-6 flex flex-wrap items-center gap-3 justify-between">
        <div className="flex gap-2 p-1 bg-white/5 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setActiveTab("liked")}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-md font-medium transition-all ${
              activeTab === "liked" ? "bg-emerald-500 text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            <Heart className={`w-5 h-5 ${activeTab === "liked" ? "fill-white" : ""}`} />
            {t("library.liked")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("saved")}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-md font-medium transition-all ${
              activeTab === "saved" ? "bg-emerald-500 text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            <Bookmark className={`w-5 h-5 ${activeTab === "saved" ? "fill-white" : ""}`} />
            {t("library.saved")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("playlists")}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-md font-medium transition-all ${
              activeTab === "playlists" ? "bg-emerald-500 text-white" : "text-gray-400 hover:text-white"
            }`}
          >
            <ListMusic className="w-5 h-5" />
            {t("library.playlists")}
            {playlists.length > 0 && (
              <span className="text-xs font-mono opacity-70">({playlists.length})</span>
            )}
          </button>
        </div>

        {/* Кнопка создания плейлиста - видна только в табе "Плейлисты" */}
        {activeTab === "playlists" && !creating && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-medium hover:opacity-90 transition-opacity"
          >
            <Plus className="w-4 h-4" />
            {t("library.newPlaylist")}
          </button>
        )}
      </div>

      {/* Инлайн-форма создания плейлиста */}
      {activeTab === "playlists" && creating && (
        <div className="px-4 sm:px-6 lg:px-8 mb-6">
          <form
            onSubmit={submitNewPlaylist}
            className="max-w-md flex items-center gap-2 bg-transparent border-2 border-dashed border-emerald-500/40 rounded-lg px-3 py-2"
          >
            <ListMusic className="w-5 h-5 text-emerald-300 flex-shrink-0" />
            <input
              autoFocus
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("library.playlistNamePlaceholder")}
              maxLength={100}
              disabled={creatingBusy}
              className="flex-1 bg-transparent text-white placeholder-gray-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newName.trim() || creatingBusy}
              className="w-8 h-8 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 flex items-center justify-center disabled:opacity-40"
            >
              {creatingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => { setCreating(false); setNewName(""); }}
              className="w-8 h-8 rounded-md hover:bg-white/10 text-gray-400 hover:text-white flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      <div className="px-4 sm:px-6 lg:px-8 pb-8">
        {loading ? (
          <LibraryGridSkeleton count={6} />
        ) : activeTab === "playlists" ? (
          playlists.length === 0 ? (
            <EmptyState
              icon={ListMusic}
              title={t("library.noPlaylists")}
              hint={t("library.noPlaylistsHint")}
              accent="emerald"
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 max-w-5xl">
              {playlists.map((p) => (
                <div
                  key={p.id}
                  onClick={() => navigate(`/home/library/playlist/${p.id}`)}
                  className="group bg-transparent border-2 border-dashed border-white/10 hover:border-solid hover:border-emerald-500/40 hover:bg-emerald-500/5 rounded-xl p-5 cursor-pointer transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/20 flex-shrink-0">
                        <ListMusic className="w-5 h-5 text-emerald-300" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-white font-semibold truncate">{p.name}</h3>
                        <p className="text-xs text-gray-500 font-mono">
                          {itemsCount(p.items_count)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); requestDelete(p); }}
                      className="opacity-0 group-hover:opacity-100 w-8 h-8 rounded-md text-gray-400 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-all flex-shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : content.length === 0 ? (
          <EmptyState
            icon={activeTab === "liked" ? Heart : Bookmark}
            title={activeTab === "liked" ? t("library.noLiked") : t("library.noSaved")}
            hint={activeTab === "liked" ? t("library.noLikedHint") : t("library.noSavedHint")}
            accent={activeTab === "liked" ? "pink" : "emerald"}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {content.map((item) =>
              item.type === "video" ? (
                <ApiVideoCard key={`lib-v-${item.id}`} item={item} />
              ) : (
                <div key={`lib-p-${item.id}`} className="sm:col-span-2">
                  <ApiPostCard item={item} />
                </div>
              ),
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete !== null}
        onClose={() => !deleting && setConfirmDelete(null)}
        onConfirm={performDelete}
        title={t("library.deletePlaylistTitle")}
        message={confirmDelete ? (
          <>
            <span className="text-white font-medium">«{confirmDelete.name}»</span> {t("library.deletePlaylistMessage")}
          </>
        ) : null}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        destructive
        busy={deleting}
      />
    </div>
  );
}
