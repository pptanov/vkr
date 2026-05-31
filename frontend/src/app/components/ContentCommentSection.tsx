import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { Send, Loader2, Trash2, MessageCircleHeart } from "lucide-react";
import { EmptyState } from "./EmptyState";
import { renderWithTimecodes } from "../utils/markdown";
import { t } from "../i18n";
import {
  engagementService,
  type ContentKind,
  type CommentDto,
} from "../services/engagement";
import { useAuth } from "../contexts/AuthContext";
import { mediaUrl } from "../../config";

function formatCommentDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  const opts: Intl.DateTimeFormatOptions = sameYear
    ? { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" };
  return new Intl.DateTimeFormat("ru-RU", opts).format(d);
}

/**
 * Круглый аватар 40×40 с fallback на плитку с первой буквой имени,
 * если URL отдаёт 404, истёк (MinIO pre-signed) или падает по CORS.
 * Без этого браузер рисует свою иконку "битой картинки", которая
 * пролезает сквозь `rounded-full`.
 */
function CommentAvatar({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const initial = (name || "?").charAt(0).toUpperCase();
  if (!src || failed) {
    return (
      <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 text-sm font-medium">
        {initial}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      className="w-10 h-10 rounded-full object-cover"
      onError={() => setFailed(true)}
    />
  );
}

interface ContentCommentSectionProps {
  kind: ContentKind;
  contentId: number;
  contentAuthorId: number;
  commentsCount: number;
  onCommentsCountChange: (n: number) => void;
}

export function ContentCommentSection({
  kind,
  contentId,
  contentAuthorId,
  commentsCount,
  onCommentsCountChange,
}: ContentCommentSectionProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [comments, setComments] = useState<CommentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const data = await engagementService.getComments(kind, contentId);
        if (!cancelled) setComments(data);
      } catch {
        if (!cancelled) setComments([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, contentId]);

  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed || !user) {
      if (!user) navigate("/login");
      return;
    }
    setSubmitting(true);
    try {
      const { comment, comments_count } = await engagementService.addComment(
        kind,
        contentId,
        trimmed,
      );
      setComments((prev) => [...prev, comment]);
      setText("");
      onCommentsCountChange(comments_count);
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (commentId: number) => {
    if (!user) return;
    setDeletingId(commentId);
    try {
      const { comments_count } = await engagementService.deleteComment(
        kind,
        contentId,
        commentId,
      );
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      onCommentsCountChange(comments_count);
    } finally {
      setDeletingId(null);
    }
  };

  const canDelete = (c: CommentDto) =>
    user && (user.id === c.author || user.id === contentAuthorId);

  return (
    <div className="p-4 sm:p-6">
      <h3 className="text-xl font-bold text-white mb-6">
        {t("comments.title")} ({commentsCount})
      </h3>

      <div className="mb-6">
        <div className="flex gap-3">
          <div className="flex-shrink-0">
            {user ? (
              <CommentAvatar
                src={user.avatar ? mediaUrl(user.avatar) : ""}
                name={user.display_name || user.username || "?"}
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-white/10" />
            )}
          </div>
          <div className="flex-1">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                user
                  ? t("comments.placeholder")
                  : t("comments.loginHint")
              }
              disabled={!user}
              onClick={() => {
                if (!user) navigate("/login");
              }}
              className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors resize-none disabled:opacity-60"
              rows={3}
            />
            <div className="flex justify-end mt-2">
              <button
                type="button"
                disabled={!text.trim() || submitting || !user}
                onClick={submit}
                className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white px-6 py-2 rounded-lg flex items-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {t("comments.send")}
              </button>
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
        </div>
      ) : (
        <div className="space-y-4">
          {comments.map((comment) => (
            // Аватар внутри пунктирной плашки - единый блок комментария
            // с аккуратными внутренними отступами p-4 и зазором между аватаром
            // и текстом gap-4. Аватар вертикально выровнен по верхнему краю
            // имени, не растягивается (self-start + flex-shrink-0).
            <div
              key={comment.id}
              className="bg-transparent rounded-lg p-4 flex gap-4"
            >
              <div className="flex-shrink-0 self-start">
                <CommentAvatar
                  src={comment.author_avatar ? mediaUrl(comment.author_avatar) : ""}
                  name={comment.author_name}
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-white truncate">
                      {comment.author_name}
                    </span>
                    <span className="text-xs text-gray-500 flex-shrink-0">
                      {formatCommentDate(comment.created_at)}
                    </span>
                  </div>
                  {canDelete(comment) && (
                    <button
                      type="button"
                      onClick={() => remove(comment.id)}
                      disabled={deletingId === comment.id}
                      className="text-gray-500 hover:text-red-400 p-1 disabled:opacity-50"
                      title={t("comments.delete")}
                    >
                      {deletingId === comment.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
                <p className="text-gray-200 text-base whitespace-pre-wrap">
                  {kind === "video" ? renderWithTimecodes(comment.text) : comment.text}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && comments.length === 0 && (
        <EmptyState
          icon={MessageCircleHeart}
          title={t("comments.empty")}
          accent="emerald"
        />
      )}
    </div>
  );
}
