import { useState, useRef } from "react";
import { useNavigate } from "react-router";
import {
  ArrowLeft,
  Image,
  Music,
  X,
  Bold,
  Italic,
  Link,
  List,
  Send,
  Save,
  Eye,
  Upload,
  FileAudio,
  Loader2,
} from "lucide-react";
import { useStudio } from "../contexts/StudioContext";
import { useDropzone } from "../hooks/useDropzone";
import { t } from "../i18n";

interface AttachedImage {
  id: string;
  file: File;
  preview: string;
}

interface AttachedAudio {
  id: string;
  file: File;
  name: string;
}

export function StudioCreatePost() {
  const navigate = useNavigate();
  const { createPost } = useStudio();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [images, setImages] = useState<AttachedImage[]>([]);
  const [audios, setAudios] = useState<AttachedAudio[]>([]);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Обёртка выделенного текста заданным префиксом/суффиксом (markdown).
  // Если выделение пустое - вставляет шаблон между скобками и ставит курсор внутри.
  const wrapSelection = (prefix: string, suffix: string = prefix, placeholder = "текст") => {
    const ta = editorRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const before = content.slice(0, start);
    const selected = content.slice(start, end) || placeholder;
    const after = content.slice(end);
    const next = before + prefix + selected + suffix + after;
    setContent(next);
    queueMicrotask(() => {
      ta.focus();
      ta.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  // Вставка списка: каждая строка выделения становится "- строка".
  const wrapList = () => {
    const ta = editorRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const before = content.slice(0, start);
    const selected = content.slice(start, end) || "элемент";
    const after = content.slice(end);
    const lined = selected.split("\n").map((l) => (l.startsWith("- ") ? l : `- ${l}`)).join("\n");
    const next = before + lined + after;
    setContent(next);
    queueMicrotask(() => {
      ta.focus();
      ta.setSelectionRange(start, start + lined.length);
    });
  };

  // Ссылка: спрашиваем URL у пользователя; если без протокола - подставим https://.
  const insertLink = () => {
    const ta = editorRef.current;
    if (!ta) return;
    const raw = window.prompt("URL ссылки:");
    if (!raw) return;
    const trimmed = raw.trim();
    const url = /^([a-z][a-z0-9+.-]*):/i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = content.slice(start, end) || "текст ссылки";
    const before = content.slice(0, start);
    const after = content.slice(end);
    const md = `[${selected}](${url})`;
    setContent(before + md + after);
    queueMicrotask(() => {
      ta.focus();
      ta.setSelectionRange(start, start + md.length);
    });
  };

  const appendImages = (files: File[]) => {
    const newImages: AttachedImage[] = files.map((file) => ({
      id: crypto.randomUUID(),
      file,
      preview: URL.createObjectURL(file),
    }));
    setImages((prev) => [...prev, ...newImages]);
  };

  const handleImageAdd = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) appendImages(Array.from(e.target.files));
    e.target.value = "";
  };

  const handleImageRemove = (id: string) => {
    setImages((prev) => {
      const img = prev.find((i) => i.id === id);
      if (img) URL.revokeObjectURL(img.preview);
      return prev.filter((i) => i.id !== id);
    });
  };

  const appendAudios = (files: File[]) => {
    const newAudios: AttachedAudio[] = files.map((file) => ({
      id: crypto.randomUUID(),
      file,
      name: file.name,
    }));
    setAudios((prev) => [...prev, ...newAudios]);
  };

  const handleAudioAdd = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) appendAudios(Array.from(e.target.files));
    e.target.value = "";
  };

  const { dragging: imgDragging, handlers: imgDropHandlers } = useDropzone({
    accept: "image",
    single: false,
    onFiles: appendImages,
  });

  const { dragging: audioDragging, handlers: audioDropHandlers } = useDropzone({
    accept: "audio",
    single: false,
    onFiles: appendAudios,
  });

  const handleAudioRemove = (id: string) => {
    setAudios((prev) => prev.filter((a) => a.id !== id));
  };

  const submit = async (status: "published" | "draft") => {
    await createPost({
      title,
      content,
      status,
      images: images.map((i) => i.file),
      audios: audios.map((a) => a.file),
      audioNames: audios.map((a) => a.name),
    });
    navigate("/home/studio");
  };

  const handlePublish = async () => {
    if (!content.trim() && !title.trim() && images.length === 0) return;
    setIsPublishing(true);
    try {
      await submit("published");
    } finally {
      setIsPublishing(false);
    }
  };

  const handleSaveDraft = async () => {
    setIsSaving(true);
    try {
      await submit("draft");
    } finally {
      setIsSaving(false);
    }
  };

  const canPublish = content.trim().length > 0 || title.trim().length > 0 || images.length > 0;

  return (
    <div className="min-h-screen">
      {/* Шапка */}
      <div className="px-4 sm:px-6 lg:px-8 pt-6 lg:pt-8 pb-4">
        <button
          onClick={() => navigate("/home/studio")}
          className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-4"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="text-sm">{t("createPost.back")}</span>
        </button>
        <div className="flex items-center justify-between">
          <h1 className="text-2xl sm:text-3xl font-bold text-white">
            {t("createPost.title")}
          </h1>
          <div className="flex items-center gap-3">
            <button
              onClick={handleSaveDraft}
              disabled={isSaving || !canPublish}
              className="bg-white/10 text-white px-4 py-2.5 rounded-lg hover:bg-white/20 transition-colors flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{t("createPost.draft")}</span>
            </button>
            <button
              onClick={handlePublish}
              disabled={!canPublish || isPublishing}
              className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white px-4 py-2.5 rounded-lg hover:opacity-90 transition-opacity flex items-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isPublishing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{t("createPost.publish")}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 pb-8">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Заголовок поста */}
          <div>
            <label className="block text-white font-medium mb-2">
              {t("createPost.titleLabel") ?? "Заголовок"}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("createPost.titlePlaceholder") ?? "О чём этот пост?"}
              maxLength={200}
              className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors text-base"
            />
            <p className="text-xs text-gray-500 mt-1.5 text-right">{title.length}/200</p>
          </div>

          {/* Текстовый редактор */}
          <div className="bg-transparent rounded-lg border-2 border-dashed border-white/10 overflow-hidden focus-within:border-solid focus-within:border-emerald-500/60 focus-within:bg-emerald-500/5 transition-colors">
            <div className="flex items-center gap-1 px-3 py-2 border-b border-white/10">
              <button
                type="button"
                onClick={() => wrapSelection("**")}
                title="Жирный (Ctrl+B)"
                className="w-8 h-8 rounded hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => wrapSelection("*")}
                title="Курсив (Ctrl+I)"
                className="w-8 h-8 rounded hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
              >
                <Italic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={insertLink}
                title="Ссылка"
                className="w-8 h-8 rounded hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
              >
                <Link className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={wrapList}
                title="Список"
                className="w-8 h-8 rounded hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
              >
                <List className="w-4 h-4" />
              </button>
              <div className="flex-1" />
              <span className={`text-xs font-mono ${content.length > 12000 ? "text-red-400" : "text-gray-500"}`}>
                {content.length}/12000 {t("createPost.chars")}
              </span>
            </div>
            <textarea
              ref={editorRef}
              value={content}
              maxLength={12000}
              onChange={(e) => setContent(e.target.value.slice(0, 12000))}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
                  e.preventDefault();
                  wrapSelection("**");
                } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
                  e.preventDefault();
                  wrapSelection("*");
                }
              }}
              placeholder={t("createPost.placeholder")}
              className="w-full bg-transparent text-white placeholder-gray-500 p-4 min-h-[200px] resize-none focus:outline-none text-base leading-relaxed"
            />
          </div>

          {/* Изображения */}
          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-white font-medium flex items-center gap-2">
                <Image className="w-4 h-4 text-emerald-400" />
                {t("createPost.images")}
              </h3>
              <button
                onClick={() => imageInputRef.current?.click()}
                className="text-sm text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" />
                {t("createPost.add")}
              </button>
            </div>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleImageAdd}
              className="hidden"
            />
            {images.length === 0 ? (
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                {...imgDropHandlers}
                className={`w-full border-2 border-dashed rounded-lg p-8 text-center transition-all group ${
                  imgDragging
                    ? "border-emerald-500 bg-emerald-500/10 scale-[1.01]"
                    : "border-white/10 hover:border-emerald-500/30 hover:bg-emerald-500/5"
                }`}
              >
                <Image className={`w-10 h-10 mx-auto mb-3 transition-colors ${imgDragging ? "text-emerald-300" : "text-gray-600 group-hover:text-emerald-400"}`} />
                <p className={`text-sm mb-1 ${imgDragging ? "text-emerald-300" : "text-gray-500"}`}>
                  {t("createPost.dragImages")}
                </p>
                <p className="text-gray-600 text-xs">{t("createPost.imageFormats")}</p>
              </button>
            ) : (
              <div
                {...imgDropHandlers}
                className={`grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-lg transition-all ${
                  imgDragging ? "ring-2 ring-emerald-500 bg-emerald-500/5 p-2" : ""
                }`}
              >
                {images.map((img) => (
                  <div
                    key={img.id}
                    className="relative aspect-square rounded-lg overflow-hidden bg-white/5 group"
                  >
                    <img
                      src={img.preview}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <button
                        onClick={() => handleImageRemove(img.id)}
                        className="w-8 h-8 rounded-full bg-red-500/80 flex items-center justify-center hover:bg-red-500 transition-colors"
                      >
                        <X className="w-4 h-4 text-white" />
                      </button>
                    </div>
                  </div>
                ))}
                <button
                  onClick={() => imageInputRef.current?.click()}
                  className="aspect-square rounded-lg border-2 border-dashed border-white/10 flex items-center justify-center hover:border-emerald-500/30 hover:bg-emerald-500/5 transition-colors"
                >
                  <Upload className="w-6 h-6 text-gray-500" />
                </button>
              </div>
            )}
          </div>

          {/* Аудио */}
          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-white font-medium flex items-center gap-2">
                <Music className="w-4 h-4 text-green-400" />
                {t("createPost.audio")}
              </h3>
              <button
                onClick={() => audioInputRef.current?.click()}
                className="text-sm text-green-400 hover:text-green-300 transition-colors flex items-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" />
                {t("createPost.add")}
              </button>
            </div>
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*"
              multiple
              onChange={handleAudioAdd}
              className="hidden"
            />
            {audios.length === 0 ? (
              <button
                type="button"
                onClick={() => audioInputRef.current?.click()}
                {...audioDropHandlers}
                className={`w-full border-2 border-dashed rounded-lg p-8 text-center transition-all group ${
                  audioDragging
                    ? "border-green-500 bg-green-500/10 scale-[1.01]"
                    : "border-white/10 hover:border-green-500/30 hover:bg-green-500/5"
                }`}
              >
                <Music className={`w-10 h-10 mx-auto mb-3 transition-colors ${audioDragging ? "text-green-300" : "text-gray-600 group-hover:text-green-400"}`} />
                <p className={`text-sm mb-1 ${audioDragging ? "text-green-300" : "text-gray-500"}`}>
                  {t("createPost.dragAudio")}
                </p>
                <p className="text-gray-600 text-xs">{t("createPost.audioFormats")}</p>
              </button>
            ) : (
              <div
                {...audioDropHandlers}
                className={`space-y-2 rounded-lg transition-all ${
                  audioDragging ? "ring-2 ring-green-500 bg-green-500/5 p-2" : ""
                }`}
              >
                {audios.map((audio) => (
                  <div
                    key={audio.id}
                    className="flex items-center gap-3 bg-white/5 rounded-lg p-3 border border-white/5"
                  >
                    <div className="w-10 h-10 rounded-lg bg-green-500/10 flex items-center justify-center flex-shrink-0">
                      <FileAudio className="w-5 h-5 text-green-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm truncate">{audio.name}</p>
                      <p className="text-xs text-gray-500">
                        {(audio.file.size / (1024 * 1024)).toFixed(1)} {t("common.mb")}
                      </p>
                    </div>
                    <button
                      onClick={() => handleAudioRemove(audio.id)}
                      className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-red-400 transition-colors flex-shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <button
                  onClick={() => audioInputRef.current?.click()}
                  className="w-full border border-dashed border-white/10 rounded-lg p-3 text-center text-sm text-gray-500 hover:border-green-500/30 hover:text-green-400 transition-colors"
                >
                  {t("createPost.addMore")}
                </button>
              </div>
            )}
          </div>

          {canPublish && (
            <div className="flex items-center gap-2 text-gray-500 text-sm">
              <Eye className="w-4 h-4" />
              <span>{t("createPost.hint")}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
