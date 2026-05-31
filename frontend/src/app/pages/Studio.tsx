import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router";
import {
  Video,
  FileText,
  Eye,
  Heart,
  MessageCircle,
  ChevronRight,
  BarChart3,
  Users,
  Clock,
  Inbox,
  Loader2,
  Play,
  Edit,
  Trash2,
  ExternalLink,
  CalendarRange,
  X,
  Clapperboard,
  Search,
} from "lucide-react";
import { useStudio } from "../contexts/StudioContext";
import { t, timeAgo } from "../i18n";
import { mediaUrl } from "../../config";
import { formatCompactNumber, formatDuration } from "../utils/format";

type PeriodKey = "today" | "3d" | "1w" | "2w" | "1m" | "1y" | "all" | "custom";

const PERIOD_DAYS: Record<Exclude<PeriodKey, "all" | "custom">, number> = {
  today: 1,
  "3d": 3,
  "1w": 7,
  "2w": 14,
  "1m": 30,
  "1y": 365,
};

const PERIOD_LABELS: { key: PeriodKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "3d",    label: "3d" },
  { key: "1w",    label: "1w" },
  { key: "2w",    label: "2w" },
  { key: "1m",    label: "1m" },
  { key: "1y",    label: "1y" },
  { key: "all",   label: "All" },
];

export function Studio() {
  const navigate = useNavigate();
  const { items, loading, refresh, deleteItem } = useStudio();
  const [period, setPeriod] = useState<PeriodKey>("1m");
  const [customRange, setCustomRange] = useState<{ from: string; to: string } | null>(null);
  const [showRangePicker, setShowRangePicker] = useState(false);
  const [draftFrom, setDraftFrom] = useState("");
  const [draftTo, setDraftTo] = useState("");
  const rangeBtnRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Закрываем календарь при клике вне.
  useEffect(() => {
    if (!showRangePicker) return;
    const onDoc = (e: MouseEvent) => {
      if (rangeBtnRef.current && !rangeBtnRef.current.contains(e.target as Node)) {
        setShowRangePicker(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [showRangePicker]);

  // Фильтруем по дате создания контента под выбранный период.
  const filteredItems = useMemo(() => {
    if (period === "all") return items;
    if (period === "custom" && customRange) {
      const from = new Date(customRange.from + "T00:00:00").getTime();
      const to = new Date(customRange.to + "T23:59:59").getTime();
      return items.filter((i) => {
        const t = new Date(i.created_at).getTime();
        return t >= from && t <= to;
      });
    }
    const days = PERIOD_DAYS[period as Exclude<PeriodKey, "all" | "custom">] ?? 30;
    const since = Date.now() - days * 24 * 3600 * 1000;
    return items.filter((i) => new Date(i.created_at).getTime() >= since);
  }, [items, period, customRange]);

  const totalViews = filteredItems.reduce((s, i) => s + i.views_count, 0);
  const totalLikes = filteredItems.reduce((s, i) => s + i.likes_count, 0);
  const totalComments = filteredItems.reduce((s, i) => s + i.comments_count, 0);

  const fmt = (n: number) => {
    if (n < 1000) return String(n);
    if (n < 1_000_000) return (n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "") + "K";
    return (n / 1_000_000).toFixed(1).replace(/\.0$/, "") + "M";
  };

  const stats = [
    { icon: Eye,            label: t("studio.views"),        value: fmt(totalViews),    color: "text-white/80" },
    { icon: Users,          label: t("studio.publications"), value: String(filteredItems.filter((i) => i.status === "published").length), color: "text-white/80" },
    { icon: Heart,          label: t("studio.likes"),        value: fmt(totalLikes),    color: "text-white/80" },
    { icon: MessageCircle,  label: t("studio.comments"),     value: fmt(totalComments), color: "text-white/80" },
  ];

  const applyCustomRange = () => {
    if (!draftFrom || !draftTo) return;
    setCustomRange({ from: draftFrom, to: draftTo });
    setPeriod("custom");
    setShowRangePicker(false);
  };

  const periodLabel = (() => {
    if (period === "custom" && customRange) {
      const fmtDate = (s: string) => new Date(s).toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
      return `${fmtDate(customRange.from)} – ${fmtDate(customRange.to)}`;
    }
    return null;
  })();

  const quickActions = [
    {
      icon: Video,
      label: t("studio.uploadVideo"),
      description: t("studio.uploadVideoDesc"),
      color: "from-emerald-500 to-teal-500",
      path: "/home/studio/upload-video",
    },
    {
      icon: FileText,
      label: t("studio.createPost"),
      description: t("studio.createPostDesc"),
      color: "from-blue-500 to-cyan-500",
      path: "/home/studio/create-post",
    },
  ];

  // Фильтры контента (бывший StudioContent - теперь прямо тут)
  const [contentTypeFilter, setContentTypeFilter] = useState<"all" | "video" | "post">("all");
  const [contentStatusFilter, setContentStatusFilter] = useState<"all" | "published" | "draft">("all");
  const [contentSearch, setContentSearch] = useState("");

  const filteredContent = useMemo(() => {
    return items.filter((it) => {
      if (contentTypeFilter !== "all" && it.type !== contentTypeFilter) return false;
      if (contentStatusFilter !== "all" && it.status !== contentStatusFilter) return false;
      if (contentSearch && !it.title.toLowerCase().includes(contentSearch.toLowerCase())) return false;
      return true;
    });
  }, [items, contentTypeFilter, contentStatusFilter, contentSearch]);

  const statusBadge = (status: string) =>
    status === "published" ? (
      <span className="text-xs px-2 py-0.5 rounded-full bg-green-500/20 text-green-400">
        {t("studio.published")}
      </span>
    ) : (
      <span className="text-xs px-2 py-0.5 rounded-full bg-yellow-500/20 text-yellow-400">
        {t("studio.draft")}
      </span>
    );

  const openItem = (item: typeof items[number]) => {
    const slug = item.public_id ?? item.id;
    navigate(item.type === "video" ? `/home/video/${slug}` : `/home/post/${slug}`);
  };
  const editItem = (item: typeof items[number]) => {
    const slug = item.public_id ?? item.id;
    navigate(
      item.type === "video"
        ? `/home/studio/edit-video/${slug}`
        : `/home/studio/edit-post/${slug}`,
    );
  };
  const handleDelete = async (item: typeof items[number]) => {
    if (!confirm(t("studioContent.confirmDelete") ?? "Delete this item?")) return;
    await deleteItem(item.id, item.type);
  };

  return (
    <div className="min-h-screen">
      {/* Шапка по центру */}
      <div className="px-4 sm:px-6 lg:px-8 pt-6 lg:pt-8 pb-4 text-center">
        <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2 inline-flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/20">
            <Clapperboard className="w-5 h-5 text-emerald-300" strokeWidth={2} />
          </span>
          {t("studio.title")}
        </h1>
        <p className="text-gray-400">{t("studio.subtitle")}</p>
      </div>

      <div className="px-4 sm:px-6 lg:px-8 pb-8 space-y-14">
        {/* Быстрые действия (мобильные) */}
        <div className="sm:hidden grid grid-cols-2 gap-3">
          {quickActions.map((action) => (
            <button
              key={action.label}
              onClick={() => navigate(action.path)}
              className="bg-transparent rounded-lg p-4 border-2 border-dashed border-white/10 hover:border-solid hover:bg-emerald-500/5 hover:border-emerald-500/40 transition-colors text-left"
            >
              <div
                className={`w-10 h-10 rounded-lg bg-gradient-to-r ${action.color} flex items-center justify-center mb-3`}
              >
                <action.icon className="w-5 h-5 text-white" />
              </div>
              <p className="text-white font-medium text-sm">{action.label}</p>
            </button>
          ))}
        </div>

        {/* Статистика */}
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center justify-center gap-2 mb-8">
            <BarChart3 className="w-5 h-5 text-emerald-400" />
            {t("studio.analytics")}
          </h2>

          {/* Бабблы со статой по центру; справа - компактная сетка периодов 4×2 */}
          <div className="flex items-center justify-center flex-wrap gap-x-12 gap-y-6">
            <div className="flex flex-wrap justify-center gap-6 sm:gap-8">
              {stats.map((stat) => (
                <div key={stat.label} className="flex flex-col items-center group">
                  <span className="text-xs text-gray-500 uppercase tracking-wider font-mono mb-2">
                    {stat.label}
                  </span>
                  <div className="w-20 h-20 rounded-full bg-white/[0.04] border border-white/10 flex flex-col items-center justify-center gap-1 group-hover:bg-white/[0.08] group-hover:border-white/20 transition-colors">
                    <stat.icon className={`w-5 h-5 ${stat.color}`} />
                    <span className="text-base font-bold text-white tabular-nums leading-none">{stat.value}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {PERIOD_LABELS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPeriod(key)}
                  className={`w-9 h-9 rounded-md flex items-center justify-center text-[11px] font-medium transition-all border ${
                    period === key
                      ? "bg-emerald-500/20 text-emerald-300 border-solid border-emerald-500/40"
                      : "bg-transparent text-gray-400 border-dashed border-white/15 hover:text-white hover:border-solid hover:border-emerald-400/50 hover:bg-emerald-500/5"
                  }`}
                >
                  {label}
                </button>
              ))}

              {/* Календарь - последняя ячейка сетки */}
              <div ref={rangeBtnRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (period === "custom" && customRange) {
                      setDraftFrom(customRange.from);
                      setDraftTo(customRange.to);
                    } else {
                      const today = new Date().toISOString().slice(0, 10);
                      const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
                      setDraftFrom(monthAgo);
                      setDraftTo(today);
                    }
                    setShowRangePicker((s) => !s);
                  }}
                  title={t("studio.selectRange")}
                  className={`w-9 h-9 rounded-md flex items-center justify-center transition-all border ${
                    period === "custom"
                      ? "bg-emerald-500/20 text-emerald-300 border-solid border-emerald-500/40"
                      : "bg-transparent text-gray-400 border-dashed border-white/15 hover:text-white hover:border-solid hover:border-emerald-400/50 hover:bg-emerald-500/5"
                  }`}
                  aria-label={t("studio.calendar")}
                >
                  <CalendarRange className="w-4 h-4" />
                </button>

                {showRangePicker && (
                  <div className="absolute right-0 top-full mt-2 z-30 w-80 rounded-xl bg-gradient-to-br from-black/95 to-[#0a0a0a]/95 backdrop-blur-2xl border border-white/15 ring-1 ring-white/5 shadow-2xl shadow-black/70 p-4 space-y-3 animate-fade-in-up">
                    <div className="flex items-center justify-between">
                      <p className="text-white font-medium text-sm">{t("studio.selectPeriod")}</p>
                      <button
                        type="button"
                        onClick={() => setShowRangePicker(false)}
                        className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="space-y-2">
                      <label className="block text-xs text-gray-400">{t("studio.from")}</label>
                      <input
                        type="date"
                        value={draftFrom}
                        onChange={(e) => setDraftFrom(e.target.value)}
                        max={draftTo || undefined}
                        className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors text-sm"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="block text-xs text-gray-400">{t("studio.to")}</label>
                      <input
                        type="date"
                        value={draftTo}
                        onChange={(e) => setDraftTo(e.target.value)}
                        min={draftFrom || undefined}
                        max={new Date().toISOString().slice(0, 10)}
                        className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors text-sm"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={applyCustomRange}
                      disabled={!draftFrom || !draftTo}
                      className="w-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white py-2 rounded-lg font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {t("studio.apply")}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {periodLabel && (
            <p className="text-xs text-emerald-300/80 mt-3 text-center">{periodLabel}</p>
          )}
        </div>

        {/* Быстрые действия - две кнопки, как в empty-state блоке ниже. */}
        <div className="hidden sm:flex items-center justify-center gap-3">
          <button
            onClick={() => navigate("/home/studio/create-post")}
            className="bg-white/10 text-white px-4 py-2.5 rounded-lg hover:bg-white/20 transition-colors flex items-center gap-2"
          >
            <FileText className="w-4 h-4" />
            {t("studio.createPost")}
          </button>
          <button
            onClick={() => navigate("/home/studio/upload-video")}
            className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white px-4 py-2.5 rounded-lg hover:opacity-90 transition-opacity flex items-center gap-2"
          >
            <Video className="w-4 h-4" />
            {t("studio.uploadVideo")}
          </button>
        </div>

        {/* Контент: поиск + фильтры + полный список */}
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center justify-center gap-2 mb-6">
            <Clock className="w-5 h-5 text-emerald-400" />
            {t("studio.recent")}
            <span className="text-xs text-gray-500 font-mono">({filteredContent.length}/{items.length})</span>
          </h2>

          {/* Панель поиска и фильтров */}
          {items.length > 0 && (
            <div className="max-w-3xl mx-auto flex flex-col sm:flex-row gap-3 mb-5">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
                <input
                  type="text"
                  placeholder={t("studioContent.search") ?? "Поиск"}
                  value={contentSearch}
                  onChange={(e) => setContentSearch(e.target.value)}
                  className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg pl-10 pr-4 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors text-sm"
                />
              </div>
              <div className="flex bg-transparent rounded-lg p-1 border-2 border-dashed border-white/10">
                {(
                  [
                    { key: "all", label: t("studioContent.all") ?? "Все" },
                    { key: "video", label: t("studioContent.videos") ?? "Видео" },
                    { key: "post", label: t("studioContent.posts") ?? "Посты" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setContentTypeFilter(f.key)}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                      contentTypeFilter === f.key
                        ? "bg-emerald-500/30 text-emerald-300"
                        : "text-gray-400 hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="flex bg-transparent rounded-lg p-1 border-2 border-dashed border-white/10">
                {(
                  [
                    { key: "all", label: t("studioContent.allStatus") ?? "Любой" },
                    { key: "published", label: t("studioContent.publishedStatus") ?? "Опубл." },
                    { key: "draft", label: t("studioContent.draftsStatus") ?? "Черн." },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setContentStatusFilter(f.key)}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                      contentStatusFilter === f.key
                        ? "bg-emerald-500/30 text-emerald-300"
                        : "text-gray-400 hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <div className="p-12 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
            </div>
          ) : filteredContent.length === 0 ? (
            items.length === 0 ? (
              <div className="p-12 text-center">
                <Inbox className="w-12 h-12 text-gray-600 mx-auto mb-4" />
                <p className="text-gray-400 mb-2">{t("studio.noContent")}</p>
                <p className="text-sm text-gray-500 mb-6">
                  {t("studio.noContentHint")}
                </p>
                <div className="flex items-center justify-center gap-3">
                  <button
                    onClick={() => navigate("/home/studio/create-post")}
                    className="bg-white/10 text-white px-4 py-2.5 rounded-lg hover:bg-white/20 transition-colors flex items-center gap-2"
                  >
                    <FileText className="w-4 h-4" />
                    {t("studio.createPost")}
                  </button>
                  <button
                    onClick={() => navigate("/home/studio/upload-video")}
                    className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white px-4 py-2.5 rounded-lg hover:opacity-90 transition-opacity flex items-center gap-2"
                  >
                    <Video className="w-4 h-4" />
                    {t("studio.uploadVideo")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-12 text-center">
                <Inbox className="w-12 h-12 text-gray-600 mx-auto mb-4" />
                <p className="text-gray-400 mb-1">Ничего не найдено</p>
                <p className="text-sm text-gray-500">Попробуй изменить фильтры или поисковый запрос.</p>
              </div>
            )
          ) : (
            <div className="space-y-3 max-w-3xl mx-auto">
              {filteredContent.map((item) => {
                const thumb = item.thumbnail ? mediaUrl(item.thumbnail) : "";
                const firstImage = item.images?.[0] ? mediaUrl(item.images[0]) : "";
                const preview = thumb || firstImage;
                const dur = item.type === "video" ? formatDuration(item.duration) : "";
                return (
                  <div
                    key={`${item.type}-${item.id}`}
                    onClick={() => openItem(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openItem(item);
                      }
                    }}
                    className="group flex items-center gap-4 bg-transparent rounded-xl border-2 border-dashed border-white/10 p-3 hover:border-solid hover:bg-emerald-500/5 hover:border-emerald-500/40 transition-all cursor-pointer"
                  >
                    {/* Превью (маленькое) */}
                    <div className="relative flex-shrink-0 w-32 sm:w-40 aspect-video bg-white/5 rounded-lg overflow-hidden ring-1 ring-white/5">
                      {preview ? (
                        <img
                          src={preview}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-500/20 to-teal-500/20">
                          {item.type === "video" ? (
                            <Play className="w-7 h-7 text-gray-500" />
                          ) : (
                            <FileText className="w-7 h-7 text-gray-500" />
                          )}
                        </div>
                      )}
                      {dur && (
                        <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 backdrop-blur-sm text-white text-[10px] font-semibold font-mono">
                          {dur}
                        </span>
                      )}
                    </div>

                    {/* Основная информация */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1.5">
                        {statusBadge(item.status)}
                        <span className="text-xs text-gray-500">
                          {item.type === "video" ? t("studio.video") : t("studio.post")}
                        </span>
                        <span className="text-xs text-gray-600">·</span>
                        <span className="text-xs text-gray-500">{timeAgo(item.created_at)}</span>
                      </div>
                      <h3 className="text-white font-medium truncate mb-2">
                        {item.title || (item.content ? item.content.slice(0, 60) : "-")}
                      </h3>
                      <div className="flex items-center gap-4 text-xs text-gray-400">
                        <span className="flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5" />
                          {formatCompactNumber(item.views_count)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Heart className="w-3.5 h-3.5" />
                          {formatCompactNumber(item.likes_count)}
                        </span>
                        <span className="flex items-center gap-1">
                          <MessageCircle className="w-3.5 h-3.5" />
                          {formatCompactNumber(item.comments_count)}
                        </span>
                      </div>
                    </div>

                    {/* Действия */}
                    <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openItem(item)}
                        aria-label="Open"
                        className="w-9 h-9 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => editItem(item)}
                        aria-label="Edit"
                        className="w-9 h-9 rounded-lg text-gray-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        aria-label="Delete"
                        className="w-9 h-9 rounded-lg text-gray-400 hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
