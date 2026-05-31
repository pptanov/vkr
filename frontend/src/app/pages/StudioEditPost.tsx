import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router";
import {
  ArrowLeft,
  Save,
  Send,
  Loader2,
  Image,
  Music,
  Eye,
  Trash2,
  Play,
  FileAudio,
  Bold,
  Italic,
  Link,
  List,
} from "lucide-react";
import { studioService, type PostDetail } from "../services/studio";
import { useStudio } from "../contexts/StudioContext";
import { mediaUrl } from "../../config";
import { t } from "../i18n";

export function StudioEditPost() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { refresh } = useStudio();

  const editorRef = useRef<HTMLTextAreaElement>(null);
  const [post, setPost] = useState<PostDetail | null>(null);
  const [postTitle, setPostTitle] = useState("");
  const [content, setContent] = useState("");
  const [status, setStatus] = useState<"published" | "draft">("draft");

  // Хелперы тулбара (markdown-обёртки выделения).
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

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const data = await studioService.getPost(id!);
        setPost(data);
        setPostTitle(data.title || "");
        setContent(data.content);
        setStatus(data.status as "published" | "draft");
      } catch {
        setError(t("editPost.notFound"));
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  const handleSave = async (newStatus: "published" | "draft") => {
    if (!post) return;
    const setter = newStatus === "published" ? setPublishing : setSaving;
    setter(true);
    try {
      await studioService.updatePost(post.id, { title: postTitle, content, status: newStatus });
      await refresh();
      navigate("/home/studio");
    } catch {
      setError(t("editPost.saveError"));
    } finally {
      setter(false);
    }
  };

  const handleDelete = async () => {
    if (!post || !confirm(t("editPost.deleteConfirm"))) return;
    try {
      await studioService.deletePost(post.id);
      await refresh();
      navigate("/home/studio");
    } catch {
      setError(t("editPost.deleteError"));
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-emerald-400 animate-spin" />
      </div>
    );
  }

  if (error && !post) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-white text-xl mb-4">{error}</p>
          <button
            onClick={() => navigate("/home/studio")}
            className="text-emerald-400"
          >
            {t("editPost.back")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Шапка */}
      <div className="px-4 sm:px-6 lg:px-8 pt-6 lg:pt-8 pb-4">
        <button
          onClick={() => navigate("/home/studio")}
          className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-4"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="text-sm">{t("editPost.back")}</span>
        </button>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white">
              {t("editPost.title")}
            </h1>
            {status === "draft" && (
              <p className="text-yellow-400 text-sm mt-1">{t("editPost.draft")}</p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleDelete}
              className="bg-white/10 text-red-400 px-3 py-2.5 rounded-lg hover:bg-red-500/10 transition-colors flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" />
              <span className="hidden sm:inline">{t("editPost.delete")}</span>
            </button>
            <button
              onClick={() => handleSave("draft")}
              disabled={saving}
              className="bg-white/10 text-white px-4 py-2.5 rounded-lg hover:bg-white/20 transition-colors flex items-center gap-2 disabled:opacity-40"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{t("editPost.save")}</span>
            </button>
            <button
              onClick={() => handleSave("published")}
              disabled={publishing || !content.trim()}
              className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white px-4 py-2.5 rounded-lg hover:opacity-90 transition-opacity flex items-center gap-2 disabled:opacity-40"
            >
              {publishing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">{t("editPost.publish")}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 pb-8">
        <div className="max-w-3xl mx-auto space-y-6">
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Заголовок */}
          <div>
            <label className="block text-white font-medium mb-2">
              {t("editPost.titleLabel") ?? "Заголовок"}
            </label>
            <input
              type="text"
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
              placeholder={t("editPost.titlePlaceholder") ?? "О чём этот пост?"}
              maxLength={200}
              className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors text-base"
            />
            <p className="text-xs text-gray-500 mt-1.5 text-right">{postTitle.length}/200</p>
          </div>

          {/* Текстовый редактор + тулбар */}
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
                {content.length}/12000 {t("editPost.chars")}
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
              placeholder={t("editPost.placeholder")}
              className="w-full bg-transparent text-white placeholder-gray-500 p-4 min-h-[250px] resize-none focus:outline-none text-base leading-relaxed"
            />
          </div>

          {/* Существующие изображения (только для просмотра) */}
          {post && post.images.length > 0 && (
            <div className="bg-transparent rounded-lg border-2 border-dashed border-white/10 p-4">
              <h3 className="text-white font-medium flex items-center gap-2 mb-3">
                <Image className="w-4 h-4 text-emerald-400" />
                {t("editPost.images")}
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {post.images.map((img) => (
                  <div
                    key={img.id}
                    className="aspect-square rounded-lg overflow-hidden bg-white/5"
                  >
                    <img
                      src={mediaUrl(img.image)}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Существующие аудио (только для просмотра) */}
          {post && post.audios.length > 0 && (
            <div className="bg-transparent rounded-lg border-2 border-dashed border-white/10 p-4">
              <h3 className="text-white font-medium flex items-center gap-2 mb-3">
                <Music className="w-4 h-4 text-green-400" />
                {t("editPost.audios")}
              </h3>
              <div className="space-y-2">
                {post.audios.map((audio) => (
                  <div
                    key={audio.id}
                    className="flex items-center gap-3 bg-white/5 rounded-lg p-3 border border-white/5"
                  >
                    <div className="w-10 h-10 rounded-lg bg-green-500/10 flex items-center justify-center flex-shrink-0">
                      <FileAudio className="w-5 h-5 text-green-400" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm truncate">
                        {audio.original_name || t("editPost.audioLabel")}
                      </p>
                      <audio
                        src={mediaUrl(audio.audio)}
                        controls
                        className="w-full mt-1 h-8"
                        style={{ filter: "invert(1)" }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Ссылка на просмотр */}
          {post && status === "published" && (
            <button
              onClick={() => navigate(`/home/post/${post.public_id ?? post.id}`)}
              className="flex items-center gap-2 text-emerald-400 hover:text-emerald-300 text-sm transition-colors"
            >
              <Eye className="w-4 h-4" />
              {t("editPost.viewPublished")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
