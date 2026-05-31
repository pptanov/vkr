import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router";
import {
  ChevronLeft,
  Heart,
  Bookmark,
  Share2,
  ThumbsDown,
  Bell,
  BellRing,
  Eye,
  Edit,
  Loader2,
  Play,
  MessageCircle,
  Calendar,
} from "lucide-react";
import { studioService, type VideoDetail } from "../services/studio";
import { engagementService } from "../services/engagement";
import { playlistsService } from "../services/playlists";
import { usePageLoading } from "../components/TopProgress";
import { useAuth } from "../contexts/AuthContext";
import { ContentCommentSection } from "../components/ContentCommentSection";
import { VideoPlayer } from "../components/VideoPlayer";
import { PlaylistPicker } from "../components/PlaylistPicker";
import { ShareButton } from "../components/ShareButton";
import { mediaUrl } from "../../config";
import { t } from "../i18n";
import { VideoDetailSkeleton } from "../components/FeedSkeletons";
import { timeAgo, formatCompactNumber } from "../utils/format";
import { renderMarkdown } from "../utils/markdown";

export function VideoView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [video, setVideo] = useState<VideoDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [likeBusy, setLikeBusy] = useState(false);
  const [savePickerOpen, setSavePickerOpen] = useState(false);
  // Зелёная подсветка кнопки Save - только если видео входит хотя бы в один
  // плейлист пользователя (источник правды - список плейлистов с contains).
  const [inAnyPlaylist, setInAnyPlaylist] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [followersCount, setFollowersCount] = useState<number | null>(null);
  const [disliked, setDisliked] = useState(false);
  // Реальное соотношение сторон видео (ширина / высота) - читаем из элемента
  // <video> по событию loadedmetadata. Нужно, чтобы контейнер плеера переключался
  // с 16:9 на реальную форму видео - тогда вертикальные клипы не уйдут в широкие
  // чёрные поля.
  const [videoAspect, setVideoAspect] = useState<number | null>(null);
  const loader = usePageLoading();

  // Префлайт: как только пришёл video.thumbnail - пробуем пред-загрузить
  // картинку и взять её natural-размеры. Превью генерится из исходного
  // видео, так что AR совпадает. Это убирает "прыжок" плеера: контейнер
  // сразу рендерится с правильными размерами, а не с дефолтным 16:9 -> real AR.
  useEffect(() => {
    if (!video?.thumbnail || videoAspect !== null) return;
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setVideoAspect(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = mediaUrl(video.thumbnail);
  }, [video?.thumbnail, videoAspect]);

  useEffect(() => {
    if (!id) return;
    loader.start();
    (async () => {
      setLoading(true);
      try {
        const data = await studioService.getVideo(id!);
        setVideo(data);
      } catch {
        setError(t("content.videoNotFound"));
      } finally {
        setLoading(false);
        loader.done();
      }
    })();
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // На маунт - узнаём, входит ли видео хотя бы в один плейлист.
  useEffect(() => {
    if (!video) return;
    let cancelled = false;
    playlistsService
      .list("video", video.id)
      .then((list) => {
        if (!cancelled) setInAnyPlaylist(list.some((p) => p.contains === true));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [video?.id]);

  // Получаем состояние подписки на автора
  useEffect(() => {
    if (!video || !user || user.id === video.author) return;
    engagementService
      .getAuthor(video.author)
      .then((a) => {
        setIsSubscribed(!!a.is_following);
        setFollowersCount(a.followers_count);
      })
      .catch(() => {});
  }, [video, user]);

  // Засчитываем просмотр: короткие видео (<=30с) при старте, длинные - после 30с воспроизведения
  const viewSent = useRef(false);
  const playTimeRef = useRef(0);
  useEffect(() => {
    if (!video || viewSent.current) return;
    const videoEl = document.querySelector("video") as HTMLVideoElement | null;
    if (!videoEl) return;

    const sendView = () => {
      if (viewSent.current) return;
      viewSent.current = true;
      engagementService
        .recordView("video", video.id)
        .then((d) => {
          if (d.counted) setVideo((v) => (v ? { ...v, views_count: d.views_count } : v));
        })
        .catch(() => {});
    };

    const interval = setInterval(() => {
      if (viewSent.current) {
        clearInterval(interval);
        return;
      }
      if (!videoEl.paused) {
        playTimeRef.current += 1;
        const dur = videoEl.duration;
        const threshold = dur > 0 && dur <= 30 ? 1 : 30;
        if (playTimeRef.current >= threshold) {
          clearInterval(interval);
          sendView();
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [video]);

  if (loading) return <VideoDetailSkeleton />;

  if (error || !video) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-white text-xl mb-4">{error || t("content.videoNotFound")}</p>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="text-emerald-400 hover:text-emerald-300"
          >
            {t("content.back")}
          </button>
        </div>
      </div>
    );
  }

  const isOwner = user?.id === video.author;
  const liked = video.liked_by_me ?? false;

  const onToggleLike = async () => {
    if (!user) { navigate("/login"); return; }
    setLikeBusy(true);
    try {
      const d = await engagementService.toggleLike("video", video.id);
      setVideo((v) => v ? { ...v, likes_count: d.likes_count, liked_by_me: d.liked } : v);
    } finally {
      setLikeBusy(false);
    }
  };


  const onToggleFollow = async () => {
    if (!user) { navigate("/login"); return; }
    setFollowBusy(true);
    try {
      const d = await engagementService.toggleFollow(video.author);
      setIsSubscribed(d.following);
      setFollowersCount(d.followers_count);
    } finally {
      setFollowBusy(false);
    }
  };

  return (
    <div className="min-h-screen pb-8">
      {/* Назад */}
      <div className="px-4 sm:px-6 lg:px-8 pt-6">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-4"
        >
          <ChevronLeft className="w-5 h-5" />
          {t("content.back")}
        </button>
      </div>

      {/* Театральный режим плеера: контейнер подстраивается под реальное соотношение
          сторон видео, чтобы вертикальные клипы не утонули в чёрных полях.
          По умолчанию 16:9, после загрузки метаданных переключаемся на реальное AR. */}
      <div className="px-4 sm:px-6 lg:px-8">
        <div
          // Пока реальное AR не известно - держим контейнер невидимым, чтобы
          // не моргал гигантским 16:9 квадратом. Плавный fade-in после snap.
          className={`mx-auto transition-opacity duration-150 ${
            videoAspect === null ? "opacity-0" : "opacity-100"
          }`}
          style={(() => {
            // Fallback: до прихода метаданных используем дефолтное 16:9.
            const ar = videoAspect ?? 16 / 9;
            // Правило ширины:
            //   - Высота ограничена 75vh (видео не должно вылезать за вертикаль viewport).
            //   - Ширина = ограниченная высота * AR.
            //   - Горизонтальные видео дополнительно ограничены 80vw, чтобы
            //     не растягивались до краёв на ультрашироких мониторах.
            const isPortrait = ar < 1;
            const maxByHeight = `calc(75vh * ${ar})`;
            const maxByWidth = isPortrait ? "92vw" : "80vw";
            return { width: `min(${maxByWidth}, ${maxByHeight})` };
          })()}
        >
          <div
            className="relative bg-black rounded-xl overflow-hidden shadow-2xl shadow-black/60 ring-1 ring-white/10"
            style={{ aspectRatio: videoAspect ?? 16 / 9 }}
          >
            {video.video_file ? (
              <VideoPlayer
                src={mediaUrl(video.video_file)}
                poster={video.thumbnail ? mediaUrl(video.thumbnail) : undefined}
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth > 0 && v.videoHeight > 0) {
                    setVideoAspect(v.videoWidth / v.videoHeight);
                  }
                }}
              />
            ) : video.thumbnail ? (
              <>
                <img
                  src={mediaUrl(video.thumbnail)}
                  alt={video.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                  <div className="w-20 h-20 rounded-full bg-emerald-500 flex items-center justify-center">
                    <Play className="w-10 h-10 text-white fill-white ml-2" />
                  </div>
                </div>
              </>
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-emerald-500/20 to-teal-500/20 flex items-center justify-center">
                <Play className="w-16 h-16 text-gray-500" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Контент под плеером, по центру */}
      <div className="px-4 sm:px-6 lg:px-8 mt-6">
        <div className="max-w-4xl mx-auto space-y-5">
          {/* Заголовок по центру (кнопка Edit прижата справа и не ломает центрирование) */}
          <div className="relative">
            <h1 className="text-2xl sm:text-3xl font-bold text-white leading-tight text-center">
              {video.title}
            </h1>
            {isOwner && (
              <button
                type="button"
                onClick={() => navigate(`/home/studio/edit-video/${video.public_id ?? video.id}`)}
                className="absolute right-0 top-1/2 -translate-y-1/2 bg-white/10 text-white px-3 py-1.5 rounded-lg hover:bg-white/20 transition-colors flex items-center gap-2 text-sm"
              >
                <Edit className="w-4 h-4" />
                {t("content.edit")}
              </button>
            )}
          </div>

          {/* Строка статистики, по центру */}
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-gray-400">
            <span className="flex items-center gap-1.5">
              <Eye className="w-4 h-4" />
              {formatCompactNumber(video.views_count)} {t("common.views")}
            </span>
            <span className="text-gray-600">·</span>
            <span className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4" />
              {timeAgo(video.created_at)}
            </span>
            <span className="text-gray-600">·</span>
            <span className="flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4" />
              {formatCompactNumber(video.comments_count)}
            </span>
          </div>

          {/* Автор + подписка, по центру */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pb-4 border-b border-white/10">
            <button
              type="button"
              onClick={() => navigate(`/home/author/${video.author}`)}
              className="flex items-center gap-3 group"
            >
              {video.author_avatar ? (
                <img
                  src={video.author_avatar}
                  alt={video.author_name}
                  className="w-12 h-12 rounded-full object-cover ring-2 ring-transparent group-hover:ring-emerald-400 transition-all"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-emerald-500/40 to-teal-500/40 flex items-center justify-center text-white font-bold text-lg ring-2 ring-transparent group-hover:ring-emerald-400 transition-all">
                  {video.author_name.charAt(0)}
                </div>
              )}
              <div className="text-left">
                <h3 className="text-white font-semibold group-hover:text-emerald-300 transition-colors">
                  {video.author_name}
                </h3>
                {followersCount != null && (
                  <p className="text-xs text-gray-500">
                    {formatCompactNumber(followersCount)} {t("profile.followers")}
                  </p>
                )}
              </div>
            </button>

            {!isOwner && (
              <button
                type="button"
                onClick={onToggleFollow}
                disabled={followBusy}
                className={`px-5 py-2.5 rounded-full font-medium transition-all flex items-center gap-2 disabled:opacity-60 ${
                  isSubscribed
                    ? "bg-white/10 text-white hover:bg-white/15 border border-white/10"
                    : "bg-gradient-to-r from-emerald-500 to-teal-500 text-white hover:scale-105 shadow-[0_0_24px_rgba(16, 185, 129,0.4)]"
                }`}
              >
                {followBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isSubscribed ? (
                  <BellRing className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                {isSubscribed ? t("content.subscribed") : t("content.subscribe")}
              </button>
            )}
          </div>

          {/* Кнопки действий, по центру */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={likeBusy}
              onClick={onToggleLike}
              className={`flex items-center gap-2 px-4 py-2 rounded-full transition-colors disabled:opacity-50 ${
                liked
                  ? "bg-pink-500/20 text-pink-400 border border-pink-500/30"
                  : "bg-white/5 text-gray-300 hover:bg-white/10 border border-white/10"
              }`}
            >
              {likeBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Heart className={`w-4 h-4 ${liked ? "fill-pink-400" : ""}`} />
              )}
              <span>{formatCompactNumber(video.likes_count)}</span>
            </button>
            <button
              type="button"
              onClick={() => setDisliked(!disliked)}
              className={`px-4 py-2 rounded-full transition-colors border ${
                disliked
                  ? "bg-red-500/20 text-red-400 border-red-500/30"
                  : "bg-white/5 text-gray-300 hover:bg-white/10 border-white/10"
              }`}
            >
              <ThumbsDown className={`w-4 h-4 ${disliked ? "fill-red-400" : ""}`} />
            </button>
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
                kind="video"
                objectId={video.id}
                open={savePickerOpen}
                onClose={() => setSavePickerOpen(false)}
                placement="bottom"
                align="left"
                onContainsChange={setInAnyPlaylist}
              />
            </div>
            <ShareButton label={t("content.share") ?? "Link"} copiedLabel={t("content.linkCopied") ?? "Copied!"} />
          </div>

          {/* Dopamine Index */}
          {(video.dopamine_index ?? 0) > 0 && (() => {
            const di = video.dopamine_index!;
            const level = di <= 33 ? "low" : di <= 66 ? "medium" : "high";
            const color = level === "low" ? "bg-green-500" : level === "medium" ? "bg-yellow-500" : "bg-red-500";
            const textColor = level === "low" ? "text-green-400" : level === "medium" ? "text-yellow-400" : "text-red-400";
            const label = level === "low" ? "Low stimulation" : level === "medium" ? "Moderate" : "High stimulation";
            return (
              <div className="bg-white/5 rounded-xl p-4 backdrop-blur-sm border border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-gray-400">Dopamine Index</span>
                  <span className={`text-sm font-bold ${textColor}`}>{di}/100 - {label}</span>
                </div>
                <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                  <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${di}%` }} />
                </div>
              </div>
            );
          })()}

          {/* Описание */}
          {video.description && (
            <div className="bg-transparent rounded-xl p-5 border-2 border-dashed border-white/10">
              <div className="text-white leading-relaxed space-y-2">
                {renderMarkdown(video.description, { withTimecodes: true })}
              </div>
            </div>
          )}

          {/* Теги, по центру */}
          {video.tags.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {video.tags.map((tag) => (
                <span
                  key={tag.id}
                  className="text-sm px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
                >
                  #{tag.name}
                </span>
              ))}
            </div>
          )}

          {/* Комментарии */}
          <ContentCommentSection
            kind="video"
            contentId={video.id}
            contentAuthorId={video.author}
            commentsCount={video.comments_count}
            onCommentsCountChange={(n) => setVideo((v) => (v ? { ...v, comments_count: n } : v))}
          />
        </div>
      </div>
    </div>
  );
}
