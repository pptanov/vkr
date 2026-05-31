import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router";
import {
  ArrowLeft,
  Upload,
  Video,
  Image as ImageIcon,
  X,
  Tag,
  Save,
  Send,
  Loader2,
  Film,
  Eye,
  Globe,
  Lock,
  ChevronDown,
} from "lucide-react";
import { useStudio } from "../contexts/StudioContext";
import { useDropzone } from "../hooks/useDropzone";
import { studioService } from "../services/studio";
import { t } from "../i18n";

type Visibility = "public" | "unlisted" | "private";

export function StudioUploadVideo() {
  const navigate = useNavigate();
  const { refresh } = useStudio();
  const videoInputRef = useRef<HTMLInputElement>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);

  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string>("");
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string>("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [showVisibilityMenu, setShowVisibilityMenu] = useState(false);

  const [isPublishing, setIsPublishing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processingStatus, setProcessingStatus] = useState<
    "idle" | "uploading" | "processing" | "completed" | "failed"
  >("idle");

  const [dragging, setDragging] = useState(false);

  const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"];
  const ALLOWED_VIDEO_EXTS = [".mp4", ".webm", ".mov"];

  const isVideoFileValid = (file: File) => {
    const ext = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
    return ALLOWED_VIDEO_TYPES.includes(file.type) || ALLOWED_VIDEO_EXTS.includes(ext);
  };

  const acceptVideoFile = useCallback((file: File) => {
    if (!isVideoFileValid(file)) {
      alert("Поддерживаются только форматы MP4, WebM, MOV. Файлы MPEG/AVI не воспроизводятся в браузере.");
      return;
    }
    setVideoFile(file);
    setVideoPreview(URL.createObjectURL(file));
    if (!title) {
      setTitle(file.name.replace(/\.[^/.]+$/, ""));
    }
  }, [title]);

  const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    acceptVideoFile(file);
    e.target.value = "";
  };

  // Предотвращаем открытие сброшенных файлов в новой вкладке браузера
  useEffect(() => {
    const prevent = (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); };
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) acceptVideoFile(file);
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation();
    setDragging(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation();
    setDragging(false);
  };

  const handleVideoRemove = () => {
    if (videoPreview) URL.revokeObjectURL(videoPreview);
    setVideoFile(null);
    setVideoPreview("");
  };

  const acceptThumbnailFile = (file: File) => {
    setThumbnailFile(file);
    setThumbnailPreview(URL.createObjectURL(file));
  };

  const handleThumbnailSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) acceptThumbnailFile(file);
    e.target.value = "";
  };

  const { dragging: thumbDragging, handlers: thumbDropHandlers } = useDropzone({
    accept: "image",
    onFiles: (files) => acceptThumbnailFile(files[0]),
  });
  const handleThumbnailRemove = () => {
    if (thumbnailPreview) URL.revokeObjectURL(thumbnailPreview);
    setThumbnailFile(null);
    setThumbnailPreview("");
  };

  const handleTagAdd = () => {
    const tag = tagInput.trim().toLowerCase();
    if (tag && !tags.includes(tag) && tags.length < 15) {
      setTags((prev) => [...prev, tag]);
      setTagInput("");
    }
  };
  const handleTagKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); handleTagAdd(); }
    if (e.key === "Backspace" && !tagInput && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };
  const handleTagRemove = (tag: string) => setTags((prev) => prev.filter((x) => x !== tag));

  const submit = async (publishStatus: "published" | "draft") => {
    if (!videoFile) return;
    setProcessingStatus("uploading");
    const video = await studioService.createVideo(
      {
        title, description,
        status: publishStatus, visibility,
        videoFile, thumbnail: thumbnailFile || undefined, tags,
      },
      (percent) => setUploadProgress(percent),
    );

    setUploadProgress(100);
    setProcessingStatus("processing");
    const maxAttempts = 100;
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      try {
        const st = await studioService.getVideoStatus(video.id);
        if (st.processing_status === "completed") { setProcessingStatus("completed"); break; }
        if (st.processing_status === "failed") { setProcessingStatus("failed"); break; }
      } catch { /* повтор */ }
    }
    await refresh();
    navigate("/home/studio");
  };

  const handlePublish = async () => {
    if (!videoFile || !title.trim()) return;
    setIsPublishing(true);
    setUploadProgress(0);
    try { await submit("published"); } catch { setUploadProgress(0); } finally { setIsPublishing(false); }
  };
  const handleSaveDraft = async () => {
    if (!videoFile) return;
    setIsSaving(true);
    setUploadProgress(0);
    try { await submit("draft"); } catch { setUploadProgress(0); } finally { setIsSaving(false); }
  };

  const canPublish = videoFile !== null && title.trim().length > 0;
  const busy = isPublishing || isSaving;

  const visibilityOptions: { key: Visibility; label: string; description: string; icon: typeof Globe; }[] = [
    { key: "public",   label: t("uploadVideo.public"),   description: t("uploadVideo.publicDesc"),   icon: Globe },
    { key: "unlisted", label: t("uploadVideo.unlisted"), description: t("uploadVideo.unlistedDesc"), icon: Eye },
    { key: "private",  label: t("uploadVideo.private"),  description: t("uploadVideo.privateDesc"),  icon: Lock },
  ];
  const currentVisibility = visibilityOptions.find((v) => v.key === visibility)!;

  const sizeMb = videoFile ? (videoFile.size / (1024 * 1024)).toFixed(1) : null;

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
          <span className="text-sm">{t("uploadVideo.back")}</span>
        </button>
      </div>

      {/* Центрированный заголовок */}
      <div className="px-4 sm:px-6 lg:px-8 mb-6">
        <div className="max-w-3xl mx-auto text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-mono tracking-wider text-gray-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            NEW VIDEO
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white leading-tight">
            {t("uploadVideo.title")}
          </h1>
        </div>
      </div>

      {/* Основная колонка */}
      <div className="px-4 sm:px-6 lg:px-8">
        <div className="max-w-3xl mx-auto space-y-5">
          {/* Загрузка / превью видео */}
          <section className="py-2">
            <h3 className="text-white font-medium flex items-center gap-2 mb-3">
              <Film className="w-4 h-4 text-emerald-400" />
              {t("uploadVideo.videoFile")}
            </h3>

            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              onChange={handleVideoSelect}
              className="hidden"
            />

            {!videoFile ? (
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragEnter={handleDragOver}
                onDragLeave={handleDragLeave}
                className={`w-full border-2 border-dashed rounded-xl p-10 text-center transition-all group ${
                  dragging
                    ? "border-emerald-500 bg-emerald-500/10 scale-[1.01]"
                    : "border-white/10 hover:border-emerald-500/40 hover:bg-emerald-500/5"
                }`}
              >
                <div className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/20 mb-3 transition-transform ${dragging ? "scale-110" : "group-hover:scale-105"}`}>
                  <Video className={`w-7 h-7 transition-colors ${dragging ? "text-emerald-300" : "text-emerald-400"}`} />
                </div>
                <p className="text-white font-medium mb-1">{t("uploadVideo.dragVideo")}</p>
                <p className="text-gray-500 text-xs font-mono tracking-wider">
                  {t("uploadVideo.videoFormats")}
                </p>
              </button>
            ) : (
              <div className="relative">
                <div className="aspect-video rounded-xl overflow-hidden bg-black ring-1 ring-white/10">
                  <video src={videoPreview} className="w-full h-full object-contain" controls />
                </div>
                <button
                  type="button"
                  onClick={handleVideoRemove}
                  aria-label="Remove"
                  className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center hover:bg-red-500/80 transition-colors"
                >
                  <X className="w-4 h-4 text-white" />
                </button>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span className="text-gray-300 truncate max-w-[60%]">{videoFile.name}</span>
                  {sizeMb && (
                    <span className="text-xs text-gray-500 font-mono">
                      {sizeMb} {t("common.mb")}
                    </span>
                  )}
                </div>

                {busy && (
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs text-gray-400 mb-1.5">
                      <span>
                        {processingStatus === "processing"
                          ? t("uploadVideo.processing") ?? "Processing video..."
                          : processingStatus === "completed"
                            ? t("uploadVideo.processingDone") ?? "Processing complete!"
                            : processingStatus === "failed"
                              ? t("uploadVideo.processingFailed") ?? "Processing failed"
                              : t("uploadVideo.uploading")}
                      </span>
                      <span className="font-mono tabular-nums">
                        {processingStatus === "processing" ? "" : `${uploadProgress}%`}
                      </span>
                    </div>
                    <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                      {processingStatus === "processing" ? (
                        <div className="h-full w-full bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-400 animate-pulse rounded-full" />
                      ) : (
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            processingStatus === "completed"
                              ? "bg-green-500"
                              : processingStatus === "failed"
                                ? "bg-red-500"
                                : "bg-gradient-to-r from-emerald-500 to-teal-500"
                          }`}
                          style={{ width: `${Math.min(uploadProgress, 100)}%` }}
                        />
                      )}
                    </div>
                    {processingStatus === "processing" && (
                      <p className="text-xs text-gray-500 mt-1.5">
                        {t("uploadVideo.processingHint") ?? "Generating thumbnail, converting video, analyzing dopamine index..."}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Заголовок */}
          <section className="py-2">
            <label className="block text-white font-medium mb-2">
              {t("uploadVideo.name")}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("uploadVideo.namePlaceholder")}
              maxLength={100}
              className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors"
            />
            <p className="text-xs text-gray-500 mt-1.5 text-right">{title.length}/100</p>
          </section>

          {/* Описание */}
          <section className="py-2">
            <label className="block text-white font-medium mb-2">
              {t("uploadVideo.description")}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("uploadVideo.descPlaceholder")}
              maxLength={5000}
              className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors min-h-[140px] resize-none"
            />
            <p className="text-xs text-gray-500 mt-1.5 text-right">{description.length}/5000</p>
          </section>

          {/* Обложка + видимость */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <section className="py-2">
              <h3 className="text-white font-medium flex items-center gap-2 mb-3">
                <ImageIcon className="w-4 h-4 text-pink-400" />
                {t("uploadVideo.thumbnail")}
              </h3>
              <input
                ref={thumbnailInputRef}
                type="file"
                accept="image/*"
                onChange={handleThumbnailSelect}
                className="hidden"
              />
              {!thumbnailPreview ? (
                <button
                  type="button"
                  onClick={() => thumbnailInputRef.current?.click()}
                  {...thumbDropHandlers}
                  className={`w-full aspect-video border-2 border-dashed rounded-lg flex flex-col items-center justify-center transition-all group ${
                    thumbDragging
                      ? "border-pink-500 bg-pink-500/10 scale-[1.01]"
                      : "border-white/10 hover:border-pink-500/30 hover:bg-pink-500/5"
                  }`}
                >
                  <Upload className={`w-7 h-7 mb-2 transition-colors ${thumbDragging ? "text-pink-300" : "text-gray-600 group-hover:text-pink-400"}`} />
                  <p className={`text-sm ${thumbDragging ? "text-pink-300" : "text-gray-500"}`}>{t("uploadVideo.uploadThumbnail")}</p>
                </button>
              ) : (
                <div
                  {...thumbDropHandlers}
                  className={`relative aspect-video rounded-lg overflow-hidden ring-1 transition-all ${
                    thumbDragging ? "ring-pink-500 scale-[1.01]" : "ring-white/10"
                  }`}
                >
                  <img src={thumbnailPreview} alt="Thumbnail" className="w-full h-full object-cover" />
                  {thumbDragging && (
                    <div className="absolute inset-0 flex items-center justify-center bg-pink-500/20 backdrop-blur-sm">
                      <Upload className="w-10 h-10 text-pink-200" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleThumbnailRemove}
                    aria-label="Remove"
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center hover:bg-red-500/80 transition-colors"
                  >
                    <X className="w-3.5 h-3.5 text-white" />
                  </button>
                </div>
              )}
              <p className="text-xs text-gray-500 mt-2">{t("uploadVideo.thumbnailHint")}</p>
            </section>

            <section className="py-2">
              <h3 className="text-white font-medium mb-3">{t("uploadVideo.visibility")}</h3>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowVisibilityMenu(!showVisibilityMenu)}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 flex items-center justify-between hover:bg-white/10 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <currentVisibility.icon className="w-4 h-4 text-emerald-400" />
                    <div className="text-left">
                      <p className="text-white text-sm">{currentVisibility.label}</p>
                      <p className="text-xs text-gray-500">{currentVisibility.description}</p>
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
                    {visibilityOptions.map((option) => (
                      <button
                        type="button"
                        key={option.key}
                        onClick={() => {
                          setVisibility(option.key);
                          setShowVisibilityMenu(false);
                        }}
                        className={`w-full flex items-center gap-3 px-4 py-3 hover:bg-white/10 transition-colors ${
                          visibility === option.key ? "bg-emerald-500/10" : ""
                        }`}
                      >
                        <option.icon
                          className={`w-4 h-4 ${
                            visibility === option.key ? "text-emerald-400" : "text-gray-500"
                          }`}
                        />
                        <div className="text-left">
                          <p className={`text-sm ${visibility === option.key ? "text-emerald-300" : "text-gray-300"}`}>
                            {option.label}
                          </p>
                          <p className="text-xs text-gray-500">{option.description}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Теги */}
          <section className="py-2">
            <label className="text-white font-medium mb-2 flex items-center gap-2">
              <Tag className="w-4 h-4 text-emerald-400" />
              {t("uploadVideo.tags")}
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
                    onClick={() => handleTagRemove(tag)}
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
                placeholder={tags.length === 0 ? t("uploadVideo.tagPlaceholder") : ""}
                className="flex-1 bg-transparent text-white placeholder-gray-500 focus:outline-none min-w-[120px] text-sm py-1"
              />
            </div>
            <p className="text-xs text-gray-500 mt-1.5">
              {tags.length}/15 {t("uploadVideo.tagHint")}
            </p>
          </section>

          {/* Закреплённая панель действий */}
          <div className="sticky bottom-0 z-20 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-4 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/95 to-transparent backdrop-blur-sm">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={isSaving || !videoFile}
                className="flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/5 hover:bg-white/10 text-white border border-white/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {t("uploadVideo.draft")}
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={!canPublish || isPublishing}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-semibold hover:scale-105 transition-transform disabled:opacity-40 disabled:hover:scale-100 disabled:cursor-not-allowed shadow-[0_0_24px_rgba(16, 185, 129,0.35)]"
              >
                {isPublishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {t("uploadVideo.publish")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
