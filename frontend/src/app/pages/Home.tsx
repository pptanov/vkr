import { useCallback, useMemo, useRef, useState, useEffect } from "react";
import { Sparkles, Home as HomeIcon, LayoutGrid, Square, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { ApiPostCard, ApiVideoCard } from "../components/ApiFeedCards";
import { FeedGridSkeleton } from "../components/FeedSkeletons";
import { EmptyState } from "../components/EmptyState";
import { studioService, type FeedItem } from "../services/studio";
import { usePageLoading } from "../components/TopProgress";
import { mediaUrl } from "../../config";
import { t } from "../i18n";

type ViewMode = "grid" | "focus";

// Простой детерминированный rng (mulberry32) - стабильно от seed:
// одна и та же раскладка на одном и том же контенте, без скачков.
function mulberry32(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

// Грубо нормальное распределение в диапазоне [-1, 1] - сумма трёх uniform.
// Пик вероятности у нуля, хвосты по краям, чего и хотим.
function normalRand(rng: () => number): number {
  return ((rng() + rng() + rng()) - 1.5) / 1.5;
}

type Placed = { item: FeedItem; cols: number; colStart: number; translateY: number };

// Раскладка ленты на 12-колоночную сетку. Видео и тонкий пост занимают 4 cols,
// пост с картинкой - 8. Если строка не добита до 12 - бьём свободное место
// на половины и кидаем карточки в случайные позиции по нормальному
// распределению. В заполненной строке маленькую карточку сдвигаем по Y.
function layoutFeed(items: FeedItem[]): Placed[][] {
  const rows: Placed[][] = [];
  let buf: { item: FeedItem; cols: number }[] = [];
  let total = 0;

  const flushRow = () => {
    if (buf.length === 0) return;
    rows.push(positionRow(buf));
    buf = [];
    total = 0;
  };

  for (const item of items) {
    const cols =
      item.type === "post" && item.images && item.images.length > 0 ? 8 : 4;
    if (total + cols > 12) flushRow();
    buf.push({ item, cols });
    total += cols;
  }
  flushRow();
  return rows;
}

function positionRow(buf: { item: FeedItem; cols: number }[]): Placed[] {
  const totalCols = buf.reduce((s, x) => s + x.cols, 0);
  const slack = 12 - totalCols;
  const seed = buf[0].item.id ^ buf.length * 17;
  const rng = mulberry32(seed);
  const result: Placed[] = [];

  if (slack === 0) {
    // Полная строка. Раскладываем встык, маленькие соседи большой получают
    // случайный сдвиг по Y вниз (только положительный margin-top, чтобы
    // не уезжать под верхний край ряда).
    const hasBig = buf.some((x) => x.cols === 8);
    let cursor = 1;
    for (const c of buf) {
      const ty = hasBig && c.cols === 4
        ? Math.round(40 + rng() * 100)
        : 0;
      result.push({ item: c.item, cols: c.cols, colStart: cursor, translateY: ty });
      cursor += c.cols;
    }
    return result;
  }

  // Не полная строка: распределяем по половинам экрана.
  // Левая половина = cols [1..6], правая = [7..12]. Если карточка одна -
  // пускаем в случайную половину, две - в разные (порядок шафлим).
  const halves: Array<"L" | "R"> = [];
  if (buf.length === 1) {
    halves.push(rng() < 0.5 ? "L" : "R");
  } else {
    const pool: Array<"L" | "R"> = [];
    for (let i = 0; i < buf.length; i++) pool.push(i % 2 === 0 ? "L" : "R");
    if (rng() < 0.5) pool.reverse();
    halves.push(...pool);
  }

  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    const half = halves[i];
    const halfMin = half === "L" ? 1 : 7;
    const halfMax = (half === "L" ? 6 : 12) - c.cols + 1;
    const min = Math.max(1, halfMin);
    const max = Math.min(12 - c.cols + 1, halfMax);
    const span = Math.max(0, max - min);
    const mid = (min + max) / 2;
    const ns = normalRand(rng);
    const colStart = Math.round(mid + ns * (span / 2));
    // Y-jitter и в underfilled-строках: маленькая карточка съезжает вниз
    // на случайную величину - получаем стенку с естественным разбросом.
    const ty = c.cols === 4 ? Math.round(40 + rng() * 100) : 0;
    result.push({
      item: c.item,
      cols: c.cols,
      colStart: Math.max(min, Math.min(max, colStart)),
      translateY: ty,
    });
  }
  return result;
}

export function Home() {
  const [feedItems, setFeedItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  // Курсор-пагинация: бэкенд отдаёт next_cursor (ISO-дата). Когда он null -
  // достигли конца ленты, больше не дёргаем.
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loader = usePageLoading();
  // Запоминаем выбранный режим в localStorage, чтобы не сбрасывался между визитами.
  const [view, setView] = useState<ViewMode>(() => {
    if (typeof window === "undefined") return "grid";
    return (localStorage.getItem("home_view") as ViewMode) || "grid";
  });
  const [focusIdx, setFocusIdx] = useState(0);

  useEffect(() => {
    loader.start();
    (async () => {
      setLoading(true);
      try {
        const resp = await studioService.getPublicFeed();
        setFeedItems(resp.results);
        setNextCursor(resp.next_cursor);
      } catch {
        // API недоступно
      } finally {
        setLoading(false);
        loader.done();
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Дотягиваем следующую страницу. Защищены от двойного вызова через
  // loadingMore + проверки nextCursor.
  const loadMore = useCallback(async () => {
    if (loadingMore || !nextCursor) return;
    setLoadingMore(true);
    try {
      const resp = await studioService.getPublicFeed(nextCursor);
      setFeedItems((prev) => [...prev, ...resp.results]);
      setNextCursor(resp.next_cursor);
    } catch {
      // тихий провал - в следующий раз триггер сработает заново
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, nextCursor]);

  // IntersectionObserver на sentinel внизу ленты. Срабатывает заранее
  // (rootMargin 600px), чтобы пользователь не упирался в "пусто" при скролле.
  useEffect(() => {
    if (view !== "grid") return;
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMore();
      },
      { rootMargin: "600px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [view, loadMore]);

  // В focus-режиме подгружаем следующую страницу, когда подходим к концу
  // массива (за 3 элемента до края). Так шаг вправо всегда показывает что-то.
  useEffect(() => {
    if (view !== "focus") return;
    if (focusIdx >= feedItems.length - 3) loadMore();
  }, [view, focusIdx, feedItems.length, loadMore]);

  useEffect(() => {
    localStorage.setItem("home_view", view);
  }, [view]);

  // Префетч соседнего элемента: грузим картинку следующего в фоне, чтобы при
  // переходе вправо она уже лежала в кэше браузера.
  useEffect(() => {
    if (view !== "focus" || feedItems.length === 0) return;
    const preloadOne = (it: FeedItem | undefined) => {
      if (!it) return;
      let url = "";
      if (it.type === "video" && it.thumbnail) url = mediaUrl(it.thumbnail);
      else if (it.type === "post" && it.images?.[0]) url = mediaUrl(it.images[0]);
      if (url) {
        const img = new Image();
        img.src = url;
      }
    };
    preloadOne(feedItems[focusIdx + 1]);
    preloadOne(feedItems[focusIdx - 1]);
  }, [view, focusIdx, feedItems]);

  // Шорткаты: левый/правый листают focus-режим. В input/textarea не вмешиваемся.
  useEffect(() => {
    if (view !== "focus" || feedItems.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const ae = document.activeElement as HTMLElement | null;
      const tag = (ae?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || ae?.isContentEditable) return;
      if (e.key === "ArrowRight") {
        setFocusIdx((i) => Math.min(feedItems.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        setFocusIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, feedItems.length]);

  // Если список укоротился (фильтрация / refetch) - подтягиваем индекс.
  useEffect(() => {
    if (focusIdx > feedItems.length - 1) {
      setFocusIdx(Math.max(0, feedItems.length - 1));
    }
  }, [feedItems.length, focusIdx]);

  const focusItem = feedItems[focusIdx];
  const canPrev = focusIdx > 0;
  const canNext = focusIdx < feedItems.length - 1;

  // Раскладка на 12-колоночную сетку с jitter - применяем только на lg+,
  // где есть три колонки. На узких экранах остаётся обычная стопка.
  const rows = useMemo(() => layoutFeed(feedItems), [feedItems]);

  return (
    <div className="min-h-screen">
      {/* Шапка - в focus-режиме скрываем целиком, чтобы освободить место под
          крупный контент. pb-10 даёт ~40px воздуха до ленты, как в Subscriptions. */}
      <div
        className={`px-4 sm:px-6 lg:px-8 pt-6 lg:pt-8 pb-10 text-center transition-all duration-300 ${
          view === "focus" ? "opacity-0 pointer-events-none h-0 overflow-hidden p-0" : "opacity-100"
        }`}
      >
        <h1 className="text-2xl sm:text-3xl font-bold text-white mb-2 inline-flex items-center gap-3">
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/20">
            <HomeIcon className="w-5 h-5 text-emerald-300" strokeWidth={2} />
          </span>
          {t("home.title")}
        </h1>
        <p className="text-gray-400">{t("home.subtitle")}</p>
      </div>

      {/* Вертикальный тумблер режимов: фиксирован справа на уровне h1
          'Главная' (Layout-nav 64px + pt 32px = 96px от верха, минус
          половина высоты пилюли). На узких экранах прячем. */}
      <nav
        aria-label="Home view"
        className="hidden md:flex fixed right-4 top-[68px] z-30 flex-col gap-1 p-1 rounded-full bg-white/5 backdrop-blur-md border border-white/10"
      >
        {(
          [
            { key: "grid", icon: LayoutGrid, label: "Сетка" },
            { key: "focus", icon: Square, label: "Один элемент" },
          ] as const
        ).map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setView(m.key)}
            aria-label={m.label}
            title={m.label}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
              view === m.key
                ? "bg-emerald-500/20 text-emerald-300"
                : "text-white/60 hover:text-white hover:bg-white/10"
            }`}
          >
            <m.icon className="w-3.5 h-3.5" />
          </button>
        ))}
      </nav>

      <div className="px-4 sm:px-6 lg:px-8 pb-6">
        {loading && view === "grid" && <FeedGridSkeleton count={8} />}

        {/* Сеточный режим - стандартная лента. С плавным fade при смене режима.
            На lg+: 12-колоночная сетка с разбросом неполных строк по половинам
            и Y-jitter маленьких рядом с большими. Ниже lg - простая стопка. */}
        {!loading && view === "grid" && feedItems.length > 0 && (
          <div className="animate-in fade-in duration-300">
            {/* Мобайл/таблет: обычный flex-wrap. */}
            <div className="flex flex-wrap gap-6 lg:hidden">
              {feedItems.map((item) =>
                item.type === "video" ? (
                  <div key={`api-v-${item.id}`} className="w-full sm:w-[calc(50%-12px)]">
                    <ApiVideoCard item={item} />
                  </div>
                ) : (
                  <div
                    key={`api-p-${item.id}`}
                    className={
                      item.images && item.images.length > 0
                        ? "w-full"
                        : "w-full sm:w-[calc(50%-12px)]"
                    }
                  >
                    <ApiPostCard item={item} />
                  </div>
                ),
              )}
            </div>

            {/* Десктоп: построчно через 12-колоночный grid. Каждой карточке
                задаём gridColumn и translateY из layoutFeed.
                items-start - чтобы карточки брали свою натуральную высоту,
                а не растягивались под высоту самого высокого соседа. Без этого
                translateY визуально не двигает контент: при stretch ячейка
                остаётся на месте, а в ней просто сдвигается стопка. */}
            <div className="hidden lg:block space-y-6">
              {rows.map((row, ri) => (
                <div key={ri} className="grid grid-cols-12 gap-6 items-start">
                  {row.map((p) => (
                    <div
                      key={p.item.id + ":" + p.item.type}
                      style={{
                        gridColumn: `${p.colStart} / span ${p.cols}`,
                        marginTop: p.translateY ? `${p.translateY}px` : undefined,
                      }}
                    >
                      {p.item.type === "video" ? (
                        <ApiVideoCard item={p.item} />
                      ) : (
                        <ApiPostCard item={p.item} />
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>

            {/* Sentinel + индикатор подгрузки. IntersectionObserver выше
                ловит появление этого блока в viewport и тянет следующую страницу. */}
            <div ref={sentinelRef} className="h-8 mt-8 flex items-center justify-center">
              {loadingMore && <Loader2 className="w-5 h-5 text-emerald-400/70 animate-spin" />}
            </div>
          </div>
        )}

        {/* Focus-режим: один элемент крупно по центру. Стрелки - голые
            ChevronLeft/Right, зафиксированы по сторонам экрана. Сама карточка
            на смене focusIdx меняется через key - срабатывает fade in. */}
        {!loading && view === "focus" && focusItem && (
          <>
            <button
              type="button"
              onClick={() => setFocusIdx((i) => Math.max(0, i - 1))}
              disabled={!canPrev}
              aria-label="Previous"
              className="hidden md:flex fixed left-3 top-1/2 -translate-y-1/2 z-20 w-12 h-12 items-center justify-center text-white/40 hover:text-emerald-300 transition-all duration-300 disabled:opacity-20 disabled:cursor-not-allowed disabled:hover:text-white/40"
            >
              <ChevronLeft className="w-10 h-10" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => setFocusIdx((i) => Math.min(feedItems.length - 1, i + 1))}
              disabled={!canNext}
              aria-label="Next"
              className="hidden md:flex fixed right-3 top-1/2 -translate-y-1/2 z-20 w-12 h-12 items-center justify-center text-white/40 hover:text-emerald-300 transition-all duration-300 disabled:opacity-20 disabled:cursor-not-allowed disabled:hover:text-white/40"
            >
              <ChevronRight className="w-10 h-10" strokeWidth={1.5} />
            </button>

            <div className="max-w-4xl mx-auto -mt-2 animate-in fade-in duration-300">
              {/* Анимация на самой карточке: меняется ключом, проигрывает fade+slide. */}
              <div
                key={focusItem.id + ":" + focusItem.type}
                className="animate-in fade-in slide-in-from-bottom-2 duration-300"
              >
                {focusItem.type === "video" ? (
                  <ApiVideoCard item={focusItem} />
                ) : (
                  <ApiPostCard item={focusItem} />
                )}
              </div>
            </div>
          </>
        )}

        {!loading && feedItems.length === 0 && (
          <EmptyState
            icon={Sparkles}
            title={t("home.empty") ?? "No content yet"}
            accent="emerald"
          />
        )}
      </div>
    </div>
  );
}
