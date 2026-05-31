import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router";
import {
  ArrowLeft,
  Save,
  Send,
  Loader2,
  Tag,
  X,
  Image as ImageIcon,
  Eye,
  Trash2,
  Globe,
  Lock,
  ChevronDown,
  Upload,
  Play,
} from "lucide-react";
import { studioService, type VideoDetail } from "../services/studio";
import { useStudio } from "../contexts/StudioContext";
import { useDropzone } from "../hooks/useDropzone";
import { VideoPlayer } from "../components/VideoPlayer";
import { mediaUrl } from "../../config";
import { t } from "../i18n";
import { formatCompactNumber, formatDuration, timeAgo } from "../utils/format";

type Visibility = "public" | "unlisted" | "private";

export function StudioEditVideo() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { refresh } = useStudio();
  const thumbnailInputRef = useRef<HTMLInputElement>(null);

  const [video, setVideo] = useState<VideoDetail | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [status, setStatus] = useState<"published" | "draft">("draft");
  const [newThumbnail, setNewThumbnail] = useState<File | null>(null);
  const [newThumbnailPreview, setNewThumbnailPreview] = useState("");
  const [showVisibilityMenu, setShowVisibilityMenu] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const data = await studioService.getVideo(id!);
        setVideo(data);
        setTitle(data.title);
        setDescription(data.description);
        setTags(data.tags.map((x) => x.name));
        setVisibility(data.visibility as Visibility);
        setStatus(data.status as "published" | "draft");
      } catch {
        setError(t("editVideo.notFound"));
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const acceptThumbnail = (file: File) => {
    setNewThumbnail(file);
    setNewThumbnailPreview(URL.createObjectURL(file));
  };

  const handleThumbnailSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) acceptThumbnail(file);
    e.target.value = "";
  };

  const { dragging: thumbDragging, handlers: thumbDropHandlers } = useDropzone({
    accept: "image",
    onFiles: (files) => acceptThumbnail(files[0]),
  });

  const handleTagAdd = () => {
    const tag = tagInput.trim().toLowerCase();
    if (tag && !tags.includes(tag) && tags.length < 15) {
      setTags((prev) => [...prev, tag]);
      setTagInput("");
    }
  };

  const handleTagKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      handleTagAdd();
    }
    if (e.key === "Backspace" && !tagInput && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };

  const handleSave = async (newStatus: "published" | "draft") => {
    if (!video) return;
    const setter = newStatus === "published" ? setPublishing : setSaving;
    setter(true);
    try {
      await studioService.updateVideo(video.public_id ?? video.id, {
        title,
        description,
        status: newStatus,
        visibility,
        tags,
        thumbnail: newThumbnail || undefined,
      });
      await refresh();
      navigate("/home/studio");
    } catch {
      setError(t("editVideo.saveError"));
    } finally {
      setter(false);
    }
  };

  const handleDelete = async () => {
    if (!video || !confirm(t("editVideo.deleteConfirm"))) return;
    try {
      await studioService.deleteVideo(video.public_id ?? video.id);
      await refresh();
      navigate("/home/studio");
    } catch {
      setError(t("editVideo.deleteError"));
    }
  };

  const visibilityOptions: {
    key: Visibility;
    label: string;
    desc: string;
    icon: typeof Globe;
  }[] = [
    { key: "public", label: t("editVideo.public"), desc: t("editVideo.publicDesc"), icon: Globe },
    { key: "unlisted", label: t("editVideo.unlisted"), desc: t("editVideo.unlistedDesc"), icon: Eye },
    { key: "private", label: t("editVideo.private"), desc: t("editVideo.privateDesc"), icon: Lock },
  ];
  const currentVis = visibilityOptions.find((v) => v.key === visibility)!;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-emerald-400 animate-spin" />
      </div>
    );
  }

  if (error && !video) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-white text-xl mb-4">{error}</p>
          <button type="button" onClick={() => navigate("/home/studio")} className="text-emerald-400">
            {t("editVideo.back")}
          </button>
        </div>
      </div>
    );
  }

  const thumbnailUrl = newThumbnailPreview
    ? newThumbnailPreview
    : video?.thumbnail
      ? mediaUrl(video.thumbnail)
      : "";

  return (
    <div className="min-h-screen pb-8">
      {/* Назад */}
      <div className="px-4 sm:px-6 lg:px-8 pt-6">
        <button
          type="button"
          onClick={() => navigate("/home/studio")}
          className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-4"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="text-sm">{t("editVideo.back")}</span>
        </button>
      </div>

      {/* Театральный режим превью видео (та же логика размера, что в VideoView) */}
      {video?.video_file && (
        <div className="px-4 sm:px-6 lg:px-8 mb-6">
          <div className="mx-auto" style={{ width: "min(80vw, calc(65vh * 16 / 9))" }}>
            <div className="relative aspect-video bg-black rounded-xl overflow-hidden ring-1 ring-white/10 shadow-2xl shadow-black/60">
              <VideoPlayer
                src={mediaUrl(video.video_file)}
                poster={video.thumbnail ? mediaUrl(video.thumbnail) : undefined}
              />
            </div>
          </div>
        </div>
      )}

      {/* Центрированный заголовок + строка статистики */}
      <div className="px-4 sm:px-6 lg:px-8 mb-6">
        <div className="max-w-4xl mx-auto text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-mono tracking-wider text-gray-400">
            {status === "draft" ? (
              <span className="text-yellow-400">● {t("editVideo.draft") ?? "DRAFT"}</span>
            ) : (
              <span className="text-green-400">● {t("studio.published") ?? "PUBLISHED"}</span>
            )}
            {video && (
              <>
                <span className="text-gray-600">·</span>
                <span>{timeAgo(video.created_at)}</span>
                {video.duration > 0 && (
                  <>
                    <span className="text-gray-600">·</span>
                    <span>{formatDuration(video.duration)}</span>
                  </>
                )}
              </>
            )}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white leading-tight">
            {t("editVideo.title")}
          </h1>
          {video && (
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-sm text-gray-400 pt-2">
              <span className="flex items-center gap-1.5">
                <Eye className="w-4 h-4" />
                {formatCompactNumber(video.views_count)}
              </span>
              <span>❤ {formatCompactNumber(video.likes_count)}</span>
              <span>💬 {formatCompactNumber(video.comments_count)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Основная форма */}
      <div className="px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto space-y-5">
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Заголовок */}
          <section className="bg-transparent border-2 border-dashed border-white/10 rounded-xl p-5">
            <label className="block text-white font-medium mb-2">{t("editVideo.name")}</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("editVideo.namePlaceholder")}
              maxLength={150}
              className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors"
            />
            <p className="text-xs text-gray-500 mt-1.5 text-right">{title.length}/150</p>
          </section>

          {/* Описание */}
          <section className="bg-transparent border-2 border-dashed border-white/10 rounded-xl p-5">
            <label className="block text-white font-medium mb-2">{t("editVideo.description")}</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("editVideo.descPlaceholder")}
              maxLength={5000}
              className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors min-h-[140px] resize-none"
            />
            <p className="text-xs text-gray-500 mt-1.5 text-right">{description.length}/5000</p>
          </section>

          {/* Обложка + видимость рядом */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <section className="bg-transparent border-2 border-dashed border-white/10 rounded-xl p-5">
              <h3 className="text-white font-medium flex items-center gap-2 mb-3">
                <ImageIcon className="w-4 h-4 text-pink-400" />
                {t("editVideo.thumbnail")}
              </h3>
              <input
                ref={thumbnailInputRef}
                type="file"
                accept="image/*"
                onChange={handleThumbnailSelect}
                className="hidden"
              />
              <div
                {...thumbDropHandlers}
                onClick={() => thumbnailInputRef.current?.click()}
                className={`relative aspect-video rounded-lg overflow-hidden ring-1 mb-3 cursor-pointer transition-all ${
                  thumbDragging
                    ? "ring-emerald-500 bg-emerald-500/10 scale-[1.01]"
                    : "ring-white/10 bg-white/5"
                }`}
              >
                {thumbnailUrl ? (
                  <img src={thumbnailUrl} alt="Thumbnail" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Play className="w-12 h-12 text-gray-600" />
                  </div>
                )}
                {thumbDragging && (
                  <div className="absolute inset-0 flex items-center justify-center bg-emerald-500/20 backdrop-blur-sm">
                    <Upload className="w-10 h-10 text-emerald-200" />
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => thumbnailInputRef.current?.click()}
                className="w-full text-sm text-emerald-300 hover:text-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/20 rounded-lg border border-emerald-500/20 transition-colors flex items-center justify-center gap-2 py-2"
              >
                <Upload className="w-4 h-4" />
                {thumbnailUrl ? t("editVideo.replaceThumbnail") : t("editVideo.uploadThumbnail")}
              </button>
            </section>

            <section className="bg-transparent border-2 border-dashed border-white/10 rounded-xl p-5">
              <h3 className="text-white font-medium mb-3">{t("editVideo.visibility")}</h3>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowVisibilityMenu(!showVisibilityMenu)}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 flex items-center justify-between hover:bg-white/10 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <currentVis.icon className="w-4 h-4 text-emerald-400" />
                    <div className="text-left">
                      <p className="text-white text-sm">{currentVis.label}</p>
                      <p className="text-xs text-gray-500">{currentVis.desc}</p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-gray-400 transition-transform ${
                      showVisibilityMenu ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {showVisibilityMenu && (
                  <div className="absolute top-full left-0 right-0 mt-1 bg-[#1a1a1a] border border-white/10 rounded-lg shadow-xl z-10 overflow-hidden">
                    {visibilityOptions.map((opt) => (
                      <button
                        type="button"
                        key={opt.key}
                        onClick={() => {
                          setVisibility(opt.key);
                          setShowVisibilityMenu(false);
                        }}
                        className={`w-full flex items-center gap-3 px-4 py-3 hover:bg-white/10 transition-colors ${
                          visibility === opt.key ? "bg-emerald-500/10" : ""
                        }`}
                      >
                        <opt.icon
                          className={`w-4 h-4 ${
                            visibility === opt.key ? "text-emerald-400" : "text-gray-500"
                          }`}
                        />
                        <div className="text-left">
                          <p
                            className={`text-sm ${
                              visibility === opt.key ? "text-emerald-300" : "text-gray-300"
                            }`}
                          >
                            {opt.label}
                          </p>
                          <p className="text-xs text-gray-500">{opt.desc}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Теги */}
          <section className="bg-transparent border-2 border-dashed border-white/10 rounded-xl p-5">
            <label className="text-white font-medium mb-2 flex items-center gap-2">
              <Tag className="w-4 h-4 text-emerald-400" />
              {t("editVideo.tags")}
            </label>
            <div className="flex flex-wrap gap-2 bg-transparent border-2 border-dashed border-white/10 rounded-lg p-3 min-h-[48px] focus-within:border-solid focus-within:border-emerald-500/60 focus-within:bg-emerald-500/5 transition-colors">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 bg-emerald-500/20 text-emerald-300 px-2.5 py-1 rounded-full text-sm"
                >
                  #{tag}
                  <button
                    type="button"
                    onClick={() => setTags((prev) => prev.filter((x) => x !== tag))}
                    className="hover:text-white transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleTagKeyDown}
                onBlur={handleTagAdd}
                placeholder={tags.length === 0 ? t("editVideo.tagPlaceholder") : ""}
                className="flex-1 bg-transparent text-white placeholder-gray-500 focus:outline-none min-w-[120px] text-sm py-1"
              />
            </div>
            <p className="text-xs text-gray-500 mt-1.5">
              {tags.length}/15 {t("editVideo.tagsCount")}
            </p>
          </section>

          {/* Закреплённая панель действий */}
          <div className="sticky bottom-0 z-20 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-4 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/95 to-transparent backdrop-blur-sm">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleDelete}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/20 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                {t("editVideo.delete")}
              </button>
              <button
                type="button"
                onClick={() => handleSave("draft")}
                disabled={saving}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/5 hover:bg-white/10 text-white border border-white/10 transition-colors disabled:opacity-40"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {t("editVideo.save")}
              </button>
              <button
                type="button"
                onClick={() => handleSave("published")}
                disabled={publishing || !title.trim()}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-semibold hover:scale-105 transition-transform disabled:opacity-40 disabled:hover:scale-100 shadow-[0_0_24px_rgba(16, 185, 129,0.35)]"
              >
                {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {t("editVideo.publish")}
              </button>
              {video && status === "published" && (
                <button
                  type="button"
                  onClick={() => navigate(`/home/video/${video.public_id ?? video.id}`)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-full text-emerald-300 hover:text-emerald-200 transition-colors"
                >
                  <Eye className="w-4 h-4" />
                  {t("editVideo.viewVideo")}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
