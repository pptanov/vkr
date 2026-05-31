import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useParams, useNavigate } from "react-router";
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Bookmark,
  Share2,
  MessageCircle,
  Eye,
  Edit,
  Loader2,
  Play,
  Pause,
  X,
} from "lucide-react";
import { studioService, type PostDetail } from "../services/studio";
import { engagementService } from "../services/engagement";
import { playlistsService } from "../services/playlists";
import { useAuth } from "../contexts/AuthContext";
import { useBodyScrollLock } from "../hooks/useBodyScrollLock";
import { ContentCommentSection } from "../components/ContentCommentSection";
import { PlaylistPicker } from "../components/PlaylistPicker";
import { PostImageGrid } from "../components/PostImageGrid";
import { usePageLoading } from "../components/TopProgress";
import { ShareButton } from "../components/ShareButton";
import { mediaUrl } from "../../config";
import { t } from "../i18n";
import { VideoDetailSkeleton } from "../components/FeedSkeletons";
import { renderMarkdown, renderInline, flattenForTitle } from "../utils/markdown";
import { formatPostDate } from "../utils/format";

// Кастомный аудио-плеер: одна кнопка play/pause + прогресс-бар + время.
function AudioPlayer({ src, name }: { src: string; name: string }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onLoaded = () => setDuration(a.duration || 0);
    const onTime = () => {
      setCurrent(a.currentTime);
      setProgress(a.duration ? a.currentTime / a.duration : 0);
    };
    const onEnd = () => setPlaying(false);
    a.addEventListener("loadedmetadata", onLoaded);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnd);
    return () => {
      a.removeEventListener("loadedmetadata", onLoaded);
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnd);
    };
  }, []);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (playing) {
      a.pause();
    } else {
      a.play();
    }
    setPlaying(!playing);
  };

  const fmt = (sec: number) => {
    if (!isFinite(sec)) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = audioRef.current;
    if (!a || !a.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    a.currentTime = (x / rect.width) * a.duration;
  };

  return (
    <div className="flex items-center gap-3 bg-transparent rounded-lg p-4 border-2 border-dashed border-white/10">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <button
        type="button"
        onClick={toggle}
        className="w-12 h-12 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 flex items-center justify-center flex-shrink-0 transition-colors"
      >
        {playing ? (
          <Pause className="w-5 h-5 text-emerald-300" />
        ) : (
          <Play className="w-5 h-5 text-emerald-300 ml-0.5" />
        )}
      </button>
      <div className="flex-1 min-w-0">
        <p className="text-white text-sm font-medium truncate mb-2">{name || "Аудио"}</p>
        <div
          onClick={seek}
          className="h-1.5 bg-white/10 rounded-full cursor-pointer overflow-hidden"
        >
          <div
            className="h-full bg-gradient-to-r from-emerald-400 to-teal-400 transition-[width] duration-100"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <div className="flex justify-between text-xs text-gray-500 mt-1 font-mono">
          <span>{fmt(current)}</span>
          <span>{fmt(duration)}</span>
        </div>
      </div>
    </div>
  );
}

// Lightbox: оверлей с увеличенной картинкой через portal.
function Lightbox({
  images,
  startIndex,
  onClose,
}: {
  images: { id: number; image: string }[];
  startIndex: number;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(startIndex);
  useBodyScrollLock(true);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setIdx((i) => (i + 1) % images.length);
      if (e.key === "ArrowLeft") setIdx((i) => (i - 1 + images.length) % images.length);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [images.length, onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
        aria-label="Закрыть"
      >
        <X className="w-5 h-5" />
      </button>
      {images.length > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setIdx((i) => (i - 1 + images.length) % images.length); }}
            className="absolute left-4 w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
            aria-label="Предыдущая"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setIdx((i) => (i + 1) % images.length); }}
            className="absolute right-4 w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
            aria-label="Следующая"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/60 text-white text-sm font-mono">
            {idx + 1} / {images.length}
          </div>
        </>
      )}
      <img
        src={mediaUrl(images[idx].image)}
        alt=""
        className="max-w-[92vw] max-h-[88vh] object-contain"
        onClick={(e) => e.stopPropagation()}
      />
    </div>,
    document.body,
  );
}

export function PostView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [likeBusy, setLikeBusy] = useState(false);
  const [savePickerOpen, setSavePickerOpen] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  // Зелёная подсветка кнопки Save включается только если контент входит хотя бы
  // в один плейлист пользователя. Источник правды - список плейлистов из API
  // (с флагом contains для конкретного контента); обновляется через колбек
  // PlaylistPicker'а после каждого toggle, чтобы не делать лишний запрос.
  const [inAnyPlaylist, setInAnyPlaylist] = useState(false);
  const loader = usePageLoading();

  useEffect(() => {
    if (!id) return;
    loader.start();
    (async () => {
      setLoading(true);
      try {
        const data = await studioService.getPost(id!);
        setPost(data);
      } catch {
        setError(t("content.postNotFound"));
      } finally {
        setLoading(false);
        loader.done();
      }
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Один раз на маунт - узнаём, входит ли пост хотя бы в один плейлист.
  useEffect(() => {
    if (!post) return;
    let cancelled = false;
    playlistsService
      .list("post", post.id)
      .then((list) => {
        if (!cancelled) setInAnyPlaylist(list.some((p) => p.contains === true));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [post?.id]);

  // Засчитываем просмотр через 30 секунд
  const viewSent = useRef(false);
  useEffect(() => {
    if (!post || viewSent.current) return;
    const timer = setTimeout(() => {
      if (!viewSent.current) {
        viewSent.current = true;
        engagementService.recordView("post", post.id).then((d) => {
          if (d.counted) setPost((p) => p ? { ...p, views_count: d.views_count } : p);
        }).catch(() => {});
      }
    }, 30000);
    return () => clearTimeout(timer);
  }, [post]);

  if (loading) {
    return <VideoDetailSkeleton />;
  }

  if (error || !post) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-white text-xl mb-4">{error || t("content.postNotFound")}</p>
          <button
            onClick={() => navigate(-1)}
            className="text-emerald-400 hover:text-emerald-300"
          >
            {t("content.back")}
          </button>
        </div>
      </div>
    );
  }

  const isOwner = user?.id === post.author;
  const liked = post.liked_by_me ?? false;

  const onToggleLike = async () => {
    if (!user) {
      navigate("/login");
      return;
    }
    setLikeBusy(true);
    try {
      const d = await engagementService.toggleLike("post", post.id);
      setPost((p) =>
        p
          ? {
              ...p,
              likes_count: d.likes_count,
              liked_by_me: d.liked,
            }
          : p,
      );
    } finally {
      setLikeBusy(false);
    }
  };


  return (
    <div className="min-h-screen pb-8">
      {/* Назад */}
      <div className="px-4 sm:px-6 lg:px-8 pt-6">
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-6"
        >
          <ChevronLeft className="w-5 h-5" />
          {t("content.back")}
        </button>
      </div>

      <div className="px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Шапка автора. Клик-зону держим компактной - только аватар и имя
              ведут на профиль; пустое место справа и дата не кликабельны. */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {post.author_avatar ? (
                <img
                  src={post.author_avatar}
                  alt={post.author_name}
                  onClick={() => navigate(`/home/author/${post.author}`)}
                  className="w-12 h-12 rounded-full object-cover cursor-pointer hover:ring-2 hover:ring-emerald-400/60 transition-all"
                />
              ) : (
                <div
                  onClick={() => navigate(`/home/author/${post.author}`)}
                  className="w-12 h-12 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 font-bold text-lg cursor-pointer hover:ring-2 hover:ring-emerald-400/60 transition-all"
                >
                  {post.author_name.charAt(0)}
                </div>
              )}
              <div>
                <h3
                  onClick={() => navigate(`/home/author/${post.author}`)}
                  className="text-white font-semibold inline-block cursor-pointer hover:text-emerald-400 transition-colors"
                >
                  {post.author_name}
                </h3>
                <p className="text-sm text-gray-400">
                  @{post.author_username} • {formatPostDate(post.created_at)}
                </p>
              </div>
            </div>
            {isOwner && (
              <button
                onClick={() => navigate(`/home/studio/edit-post/${post.public_id ?? post.id}`)}
                className="bg-white/10 text-white px-4 py-2 rounded-lg hover:bg-white/20 transition-colors flex items-center gap-2"
              >
                <Edit className="w-4 h-4" />
                <span className="hidden sm:inline">{t("content.edit")}</span>
              </button>
            )}
          </div>

          {/* Заголовок */}
          {post.title && (
            <h1 className="text-2xl sm:text-3xl font-bold text-white leading-tight">
              {renderInline(flattenForTitle(post.title))}
            </h1>
          )}

          {/* Текст поста */}
          {post.content && (
            <div className="bg-transparent rounded-lg p-6 border-2 border-dashed border-white/10">
              <div className="text-white text-lg leading-relaxed space-y-2">
                {renderMarkdown(post.content)}
              </div>
            </div>
          )}

          {/* Изображения - клик открывает lightbox */}
          {post.images.length > 0 && (
            <PostImageGrid
              images={post.images.map((i) => mediaUrl(i.image))}
              onOpen={(idx) => setLightboxIdx(idx)}
            />
          )}

          {/* Аудио */}
          {post.audios.length > 0 && (
            <div className="space-y-2">
              {post.audios.map((audio) => (
                <AudioPlayer
                  key={audio.id}
                  src={mediaUrl(audio.audio)}
                  name={audio.original_name || "Аудио"}
                />
              ))}
            </div>
          )}

          {/* Кнопки действий - стиль pill, как на странице видео */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={likeBusy}
              onClick={onToggleLike}
              className={`flex items-center gap-2 px-4 py-2 rounded-full transition-colors disabled:opacity-50 border ${
                liked
                  ? "bg-pink-500/20 text-pink-400 border-pink-500/30"
                  : "bg-white/5 text-gray-300 hover:bg-white/10 border-white/10"
              }`}
            >
              {likeBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Heart className={`w-4 h-4 ${liked ? "fill-pink-400" : ""}`} />
              )}
              <span>{post.likes_count}</span>
            </button>
            <span className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 text-gray-300 border border-white/10">
              <MessageCircle className="w-4 h-4" />
              <span>{post.comments_count}</span>
            </span>
            <span className="flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 text-gray-300 border border-white/10">
              <Eye className="w-4 h-4" />
              <span>{post.views_count}</span>
            </span>
            <div className="relative">
              <button
                type="button"
                onClick={() => setSavePickerOpen((v) => !v)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full transition-colors border ${
                  savePickerOpen || inAnyPlaylist
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                    : "bg-white/5 text-gray-300 hover:bg-white/10 border-white/10"
                }`}
              >
                <Bookmark className={`w-4 h-4 ${inAnyPlaylist ? "fill-emerald-300" : ""}`} />
                <span>{inAnyPlaylist ? t("content.saved") ?? "Saved" : t("content.save") ?? "Save"}</span>
              </button>
              <PlaylistPicker
                kind="post"
                objectId={post.id}
                open={savePickerOpen}
                onClose={() => setSavePickerOpen(false)}
                placement="bottom"
                align="left"
                onContainsChange={setInAnyPlaylist}
              />
            </div>

            <ShareButton label={t("content.share") ?? "Link"} copiedLabel={t("content.linkCopied") ?? "Copied!"} />
          </div>

          <ContentCommentSection
            kind="post"
            contentId={post.id}
            contentAuthorId={post.author}
            commentsCount={post.comments_count}
            onCommentsCountChange={(n) =>
              setPost((p) => (p ? { ...p, comments_count: n } : p))
            }
          />
        </div>
      </div>

      {lightboxIdx !== null && (
        <Lightbox
          images={post.images}
          startIndex={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}
    </div>
  );
}
