import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router";
import {
  ChevronLeft,
  Video,
  FileText,
  Eye,
  Users,
  Bell,
  BellRing,
  Loader2,
} from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import api from "../services/api";
import { engagementService } from "../services/engagement";
import type { FeedItem } from "../services/studio";
import { ApiPostCard, ApiVideoCard } from "../components/ApiFeedCards";
import { AuthorProfileSkeleton } from "../components/FeedSkeletons";
import { formatCompactNumber } from "../utils/format";
import { t } from "../i18n";

interface AuthorData {
  id: number;
  username: string;
  display_name: string;
  avatar: string;
  cover_image: string;
  bio: string;
  followers_count: number;
  following_count: number;
  created_at: string;
}

export function AuthorProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [author, setAuthor] = useState<AuthorData | null>(null);
  const [content, setContent] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"all" | "posts" | "videos">("all");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    if (user && user.id === Number(id)) {
      navigate("/home/profile", { replace: true });
      return;
    }
    (async () => {
      setLoading(true);
      try {
        const [authorRes, contentRes] = await Promise.all([
          api.get(`/authors/${id}/`),
          api.get(`/authors/${id}/content/`),
        ]);
        setAuthor(authorRes.data);
        setFollowersCount(authorRes.data.followers_count ?? 0);
        const contentData = contentRes.data;
        setContent(Array.isArray(contentData) ? contentData : contentData.results);
      } catch {
        setError(t("author.notFound"));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, user, navigate]);

  // Состояние подписки на этого автора (только для залогиненных).
  useEffect(() => {
    if (!author || !user || user.id === author.id) return;
    engagementService
      .getAuthor(author.id)
      .then((a) => {
        setIsSubscribed(!!a.is_following);
        setFollowersCount(a.followers_count);
      })
      .catch(() => {});
  }, [author, user]);

  const onToggleFollow = async () => {
    if (!user) {
      navigate("/login");
      return;
    }
    if (!author) return;
    setFollowBusy(true);
    try {
      const d = await engagementService.toggleFollow(author.id);
      setIsSubscribed(d.following);
      setFollowersCount(d.followers_count);
    } finally {
      setFollowBusy(false);
    }
  };

  if (loading) {
    return <AuthorProfileSkeleton />;
  }

  if (error || !author) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-white text-xl mb-4">{error || t("author.notFound")}</p>
          <button onClick={() => navigate(-1)} className="text-emerald-400 hover:text-emerald-300">
            {t("content.back")}
          </button>
        </div>
      </div>
    );
  }

  const displayName = author.display_name || author.username;
  const postCount = content.filter((c) => c.type === "post").length;
  const videoCount = content.filter((c) => c.type === "video").length;
  const totalViews = content.reduce((s, c) => s + (c.views_count ?? 0), 0);
  const filteredContent =
    tab === "all" ? content : content.filter((c) => c.type === (tab === "posts" ? "post" : "video"));

  // Бейджи на обложке: Видео, Посты, Просмотры, Подписчики (Users = два человечка).
  const stats = [
    { icon: Video, value: formatCompactNumber(videoCount) },
    { icon: FileText, value: formatCompactNumber(postCount) },
    { icon: Eye, value: formatCompactNumber(totalViews) },
    { icon: Users, value: formatCompactNumber(followersCount) },
  ];

  const isMe = user?.id === author.id;

  return (
    <div className="min-h-screen pb-8">
      {/* Обложка с плавающими бейджами справа. */}
      <div className="relative h-48 sm:h-64 rounded-t-2xl overflow-hidden bg-white/[0.04]">
        {author.cover_image && (
          <img src={author.cover_image} alt="Cover" className="w-full h-full object-cover" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
        <button
          onClick={() => navigate(-1)}
          className="absolute top-4 left-4 sm:left-6 bg-black/40 backdrop-blur-sm text-white px-4 py-2 rounded-lg hover:bg-black/60 transition-colors flex items-center gap-2"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">{t("content.back")}</span>
        </button>

        {/* Компактные баблы со статой - выстроены в строку справа на обложке. */}
        <div className="absolute top-4 right-4 sm:right-6 flex items-center gap-2 sm:gap-3">
          {stats.map((s, i) => (
            <div
              key={i}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/10 text-white text-xs sm:text-sm font-mono tabular-nums"
            >
              <s.icon className="w-3.5 h-3.5 text-emerald-300" />
              <span>{s.value}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Информация профиля */}
        <div className="relative -mt-20 mb-8">
          <div className="flex flex-col sm:flex-row items-center sm:items-end gap-6">
            {author.avatar ? (
              <img
                src={author.avatar}
                alt={displayName}
                className="w-32 h-32 rounded-full object-cover ring-4 ring-[#0a0a0a]"
              />
            ) : (
              <div className="w-32 h-32 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400 font-bold text-4xl ring-4 ring-[#0a0a0a]">
                {displayName.charAt(0)}
              </div>
            )}
            <div className="flex-1 text-center sm:text-left sm:mb-4">
              <h1 className="text-2xl sm:text-3xl font-bold text-white mb-1">{displayName}</h1>
              <p className="text-gray-400 mb-2">@{author.username}</p>
              {author.bio && <p className="text-white max-w-2xl">{author.bio}</p>}
            </div>

            {/* Кнопка подписки. Скрываем на своём же профиле - но мы и так редиректим выше. */}
            {!isMe && (
              <button
                type="button"
                onClick={onToggleFollow}
                disabled={followBusy}
                className={`flex items-center gap-2 px-5 py-2.5 rounded-full font-medium transition-colors disabled:opacity-50 sm:mb-4 ${
                  isSubscribed
                    ? "bg-white/10 text-white hover:bg-white/15 border border-white/15"
                    : "bg-gradient-to-r from-emerald-500 to-teal-500 text-white hover:opacity-90"
                }`}
              >
                {followBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isSubscribed ? (
                  <BellRing className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                {isSubscribed ? t("subs.followed") ?? "Подписан" : t("author.subscribe") ?? "Подписаться"}
              </button>
            )}
          </div>
        </div>

        {/* Вкладки контента */}
        <div className="mb-6">
          <h2 className="text-xl font-bold text-white mb-4">{t("author.content")}</h2>
          <div className="flex gap-2 mb-6">
            {(["all", "posts", "videos"] as const).map((tabKey) => (
              <button
                key={tabKey}
                onClick={() => setTab(tabKey)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                  tab === tabKey ? "bg-emerald-500 text-white" : "bg-white/5 text-gray-400 hover:bg-white/10"
                }`}
              >
                {tabKey === "all" ? t("author.all") : tabKey === "posts" ? t("author.posts") : t("author.videos")}
              </button>
            ))}
          </div>

          {filteredContent.length === 0 ? (
            <div className="text-center py-12 text-gray-400">
              <p>{t("author.noContent")}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredContent.map((item) =>
                item.type === "post" ? (
                  <ApiPostCard key={`post-${item.id}`} item={item} />
                ) : (
                  <ApiVideoCard key={`video-${item.id}`} item={item} />
                ),
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
