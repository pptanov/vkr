import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { Bell, ChevronLeft, ChevronRight, Clock, Users } from "lucide-react";
import { ApiPostCard, ApiVideoCard } from "../components/ApiFeedCards";
import { SubscriptionsSkeleton } from "../components/FeedSkeletons";
import { studioService, type FeedItem, type FollowedAuthor } from "../services/studio";
import { mediaUrl } from "../../config";
import { t } from "../i18n";
import { usePageLoading } from "../components/TopProgress";

// Адаптивный размер страницы: на узких экранах 7 аватарок не влезают, ужимаем окно.
function computeVisible(w: number): number {
  if (w < 420) return 3;
  if (w < 640) return 4;
  if (w < 900) return 5;
  return 7;
}

function formatFollowers(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return (n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "") + "K";
  return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
}

export function Subscriptions() {
  const navigate = useNavigate();

  const [followed, setFollowed] = useState<FollowedAuthor[]>([]);
  const [content, setContent] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Состояние карусели
  const [start, setStart] = useState(0);
  const [visibleCount, setVisibleCount] = useState(() =>
    typeof window !== "undefined" ? computeVisible(window.innerWidth) : 7,
  );

  useEffect(() => {
    const onResize = () => setVisibleCount(computeVisible(window.innerWidth));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const loader = usePageLoading();
  useEffect(() => {
    let cancelled = false;
    loader.start();
    (async () => {
      setLoading(true);
      try {
        const [followingResp, feedResp] = await Promise.all([
          studioService.getFollowing(),
          studioService.getSubscriptionsFeed(),
        ]);
        if (cancelled) return;
        setFollowed(followingResp.results);
        setContent(feedResp.results);
      } catch {
        // Оба эндпоинта требуют авторизации; при 401 просто показываем пустое состояние.
        if (!cancelled) {
          setFollowed([]);
          setContent([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
        loader.done();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const total = followed.length;
  const hasNav = total > visibleCount;
  const visibleSubs = hasNav ? followed.slice(start, start + visibleCount) : followed;
  const canPrev = hasNav && start > 0;
  const canNext = hasNav && start + visibleCount < total;

  const goPrev = () => setStart((s) => Math.max(0, s - visibleCount));
  const goNext = () => setStart((s) => Math.min(total - visibleCount, s + visibleCount));

  return (
    <div className="min-h-screen">
      {/* Шапка - по центру */}
      <div className="px-4 sm:px-6 lg:px-8 pt-6 lg:pt-8 pb-4 text-center">
        <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2 inline-flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/20">
            <Users className="w-5 h-5 text-emerald-300" strokeWidth={2} />
          </span>
          {t("subs.title")}
        </h1>
        <p className="text-gray-400">{t("subs.subtitle")}</p>
      </div>

      {loading ? (
        // Скелетон рендерим без шапки - она уже выше; SubscriptionsSkeleton
        // содержит свою шапку, поэтому здесь только карусель + карточки.
        <SubscriptionsSkeleton />
      ) : (
        <>
          {/* Карусель подписок */}
          {followed.length > 0 ? (
            <div className="px-3 sm:px-6 lg:px-8 mb-8">
              <div className="relative flex items-center justify-center gap-2 sm:gap-3 max-w-full">
                {hasNav && (
                  <button
                    type="button"
                    onClick={goPrev}
                    disabled={!canPrev}
                    aria-label="Previous authors"
                    className="shrink-0 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-gray-400 hover:bg-white/10 hover:text-white transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                )}

                <div className="flex gap-3 sm:gap-5 justify-center py-3 min-w-0 flex-1 overflow-hidden">
                  {visibleSubs.map((sub) => {
                    const displayName = sub.display_name || sub.username;
                    const avatarSrc = sub.avatar ? mediaUrl(sub.avatar) : "";
                    return (
                      <div
                        key={sub.id}
                        onClick={() => navigate(`/home/author/${sub.id}`)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            navigate(`/home/author/${sub.id}`);
                          }
                        }}
                        className="flex-shrink-0 w-16 sm:w-24 lg:w-28 group cursor-pointer animate-fade-in-up"
                      >
                        <div className="relative mb-2 w-14 h-14 sm:w-20 sm:h-20 mx-auto">
                          {avatarSrc ? (
                            <img
                              src={avatarSrc}
                              alt={displayName}
                              className="w-14 h-14 sm:w-20 sm:h-20 rounded-full object-cover ring-2 ring-emerald-500/60 group-hover:ring-4 group-hover:ring-emerald-400/80 group-hover:scale-105 transition-all duration-300"
                            />
                          ) : (
                            <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-emerald-500/30 to-teal-500/30 ring-2 ring-emerald-500/60 group-hover:ring-4 group-hover:ring-emerald-400/80 group-hover:scale-105 transition-all duration-300 flex items-center justify-center text-base sm:text-xl font-bold text-white">
                              {displayName.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div
                            className="absolute bottom-0 right-0 w-5 h-5 sm:w-7 sm:h-7 bg-emerald-500 rounded-full flex items-center justify-center ring-2 ring-[#0a0a0a]"
                            title={t("subs.followed") ?? "Subscribed"}
                          >
                            <Bell className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-white fill-white" />
                          </div>
                        </div>
                        <p className="text-xs sm:text-sm text-white text-center font-medium line-clamp-1 group-hover:text-emerald-300 transition-colors">
                          {displayName}
                        </p>
                        <p className="text-[10px] sm:text-xs text-gray-500 text-center">
                          {formatFollowers(sub.followers_count)}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {hasNav && (
                  <button
                    type="button"
                    onClick={goNext}
                    disabled={!canNext}
                    aria-label="Next authors"
                    className="shrink-0 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-gray-400 hover:bg-white/10 hover:text-white transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                )}
              </div>

              {hasNav && (
                <div className="flex justify-center gap-1.5 mt-4">
                  {Array.from({ length: Math.ceil(total / visibleCount) }).map((_, i) => {
                    const active = Math.floor(start / visibleCount) === i;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setStart(i * visibleCount)}
                        className={`h-1.5 rounded-full transition-all ${
                          active ? "w-6 bg-emerald-400" : "w-1.5 bg-white/20 hover:bg-white/40"
                        }`}
                        aria-label={`Page ${i + 1}`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="px-4 sm:px-6 lg:px-8 mb-8 text-center">
              <p className="text-gray-500 py-8">
                {t("subs.empty") ?? "Вы ещё ни на кого не подписаны."}
              </p>
            </div>
          )}

          {/* Контент авторов, на которых подписан пользователь */}
          {content.length > 0 && (
            <div className="px-4 sm:px-6 lg:px-8 pb-8">
              <h2 className="text-xl font-bold text-white mb-4 flex items-center justify-center gap-2">
                <Clock className="w-5 h-5 text-emerald-400" />
                {t("subs.latestVideos")}
              </h2>
              <div className="flex flex-wrap justify-center gap-6">
                {content.map((item) => {
                  if (item.type === "video") {
                    return (
                      <div
                        key={`api-v-${item.id}`}
                        className="w-full sm:w-[calc(50%-12px)] lg:w-[calc(33.333%-16px)]"
                      >
                        <ApiVideoCard item={item} />
                      </div>
                    );
                  }
                  if (item.type === "post") {
                    return (
                      <div
                        key={`api-p-${item.id}`}
                        className="w-full lg:w-[calc(66.666%-16px)]"
                      >
                        <ApiPostCard item={item} />
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
