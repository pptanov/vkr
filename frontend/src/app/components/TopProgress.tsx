import { createContext, useContext, useEffect, useRef, useState } from "react";

/**
 * Глобальный прогресс-бар сверху страницы (как у YouTube/NProgress).
 *
 * Управление через usePageLoading().start()/.done() - простые счётчики:
 *  active > 0  -> бар видим и медленно ползёт к 90%
 *  active = 0  -> бар бежит до 100% и через 200мс пропадает
 *
 * Пейджи дёргают start() в начале fetch и done() в finally - несколько
 * параллельных fetch-ей не сломают логику благодаря счётчику.
 *
 * Бар не используется для лениво-подгружаемых второстепенных вещей вроде
 * комментариев или DI-блока - они подтягиваются в своих собственных
 * скелетонах после того, как основной контент уже отрисован.
 */

type Ctx = {
  start: () => void;
  done: () => void;
};

const PageLoadingContext = createContext<Ctx | null>(null);

export function PageLoadingProvider({ children }: { children: React.ReactNode }) {
  const [active, setActive] = useState(0);
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const tickRef = useRef<number | null>(null);
  const hideRef = useRef<number | null>(null);

  const start = () => setActive((n) => n + 1);
  const done = () => setActive((n) => Math.max(0, n - 1));

  // Тики прогресса. Логика: пока active > 0 - асимптотически ползём к 90%;
  // как только active = 0 - добиваем до 100% и через 200мс убираем бар.
  useEffect(() => {
    // Чистим прошлые таймеры на каждый ре-рендер логики.
    if (tickRef.current) { window.clearInterval(tickRef.current); tickRef.current = null; }
    if (hideRef.current) { window.clearTimeout(hideRef.current); hideRef.current = null; }

    if (active > 0) {
      setVisible(true);
      // Сбрасываем прогресс только при "холодном" старте - иначе он будет
      // отскакивать назад при каждом новом fetch'е во время уже идущего.
      setProgress((p) => (p < 1 ? 8 : p));
      tickRef.current = window.setInterval(() => {
        setProgress((p) => {
          if (p >= 90) return p;
          // Замедляющийся бег: чем ближе к 90%, тем меньше шаг.
          const step = (90 - p) * 0.08;
          return Math.min(90, p + step);
        });
      }, 120);
    } else if (visible) {
      // Финиш: добиваем до 100% и прячем.
      setProgress(100);
      hideRef.current = window.setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 220);
    }

    return () => {
      if (tickRef.current) { window.clearInterval(tickRef.current); tickRef.current = null; }
      if (hideRef.current) { window.clearTimeout(hideRef.current); hideRef.current = null; }
    };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  // Видимость и прогресс бара пока скрыты - оставляем "электричество" через
  // контекст, чтобы скелетоны/прочая UX-логика по нему могли подхватить статус,
  // но сам бар не рендерим (чтобы не дублировал скелетоны). Включить обратно -
  // вернуть JSX с emerald-полоской ниже.
  void visible; void progress;
  return (
    <PageLoadingContext.Provider value={{ start, done }}>
      {children}
    </PageLoadingContext.Provider>
  );
}

/**
 * Хук-доступ к прогресс-бару. Использовать так:
 *
 *   const loader = usePageLoading();
 *   useEffect(() => {
 *     loader.start();
 *     fetch(...).finally(loader.done);
 *   }, []);
 */
export function usePageLoading(): Ctx {
  const ctx = useContext(PageLoadingContext);
  if (!ctx) {
    // Безопасный no-op для тестов / провайдер ещё не смонтирован.
    return { start: () => {}, done: () => {} };
  }
  return ctx;
}
