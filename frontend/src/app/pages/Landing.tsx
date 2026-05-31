import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  Play,
  Video,
  MessageSquare,
  Headphones,
  TrendingDown,
  Shield,
  Zap,
  Brain,
  Sparkles,
  ArrowRight,
  Check,
  Activity,
  Star,
  Eye,
  Heart,
  ChevronDown,
} from "lucide-react";

// Подчёркивание брендовой emerald-кривой - применяем к ключевым словам
// в копии. Текст белый и жирный, под ним та же curve, что и у hero-заголовка.
function Underlined({ children }: { children: React.ReactNode }) {
  return (
    <span className="relative inline-block text-white font-semibold whitespace-nowrap">
      {children}
      <svg
        className="absolute -bottom-1.5 left-0 w-full"
        viewBox="0 0 200 8"
        preserveAspectRatio="none"
      >
        <path
          d="M 0 4 Q 50 0, 100 4 T 200 4"
          stroke="url(#underline-grad)"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

// Хук анимированного счётчика
function useCountUp(target: number, duration = 2000, start: boolean) {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (!start) return;
    let raf = 0;
    const startTime = performance.now();
    const tick = (now: number) => {
      const t = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, start]);
  return value;
}

// Хук отслеживания появления в области видимости
function useInView() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const ob = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setInView(true);
      },
      { threshold: 0.2 },
    );
    ob.observe(ref.current);
    return () => ob.disconnect();
  }, []);
  return { ref, inView };
}

// Линейный график траектории дофамина
function DopamineLineChart() {
  const { ref, inView } = useInView();
  // 14 дней данных: средний dopamine index пользователя падает после прихода в Attentio
  const dataA = [78, 82, 79, 85, 81, 83, 77, 72, 68, 64, 58, 55, 49, 44]; // до и после
  const dataB = [92, 91, 93, 90, 94, 92, 91, 90, 92, 90, 91, 93, 92, 91]; // типичная платформа

  const w = 520;
  const h = 220;
  const padX = 32;
  const padY = 24;
  const points = (data: number[]) =>
    data
      .map((v, i) => {
        const x = padX + (i * (w - padX * 2)) / (data.length - 1);
        const y = padY + ((100 - v) * (h - padY * 2)) / 80;
        return `${x},${y}`;
      })
      .join(" ");

  return (
    <div ref={ref} className="relative w-full overflow-hidden">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
        {/* Линии сетки */}
        {[0, 1, 2, 3, 4].map((i) => {
          const y = padY + (i * (h - padY * 2)) / 4;
          return (
            <line
              key={i}
              x1={padX}
              y1={y}
              x2={w - padX}
              y2={y}
              stroke="rgba(255,255,255,0.05)"
              strokeWidth="1"
            />
          );
        })}

        {/* Подписи оси Y */}
        {[100, 75, 50, 25, 0].map((v, i) => (
          <text
            key={v}
            x={padX - 6}
            y={padY + (i * (h - padY * 2)) / 4 + 4}
            textAnchor="end"
            fontSize="9"
            fill="rgba(255,255,255,0.3)"
            fontFamily="JetBrains Mono, monospace"
          >
            {v}
          </text>
        ))}

        {/* Заливка опасной зоны */}
        <rect
          x={padX}
          y={padY}
          width={w - padX * 2}
          height={((100 - 66) * (h - padY * 2)) / 80}
          fill="url(#danger-grad)"
          opacity="0.15"
        />

        <defs>
          <linearGradient id="danger-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ef4444" />
            <stop offset="1" stopColor="#ef4444" stopOpacity="0" />
          </linearGradient>
          {/* Линия Attentio в emerald-палитре сайта, типичная - красно-оранжевая. */}
          <linearGradient id="line-a" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#10b981" />
            <stop offset="1" stopColor="#22d3ee" />
          </linearGradient>
          <linearGradient id="line-b" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ef4444" />
            <stop offset="1" stopColor="#f97316" />
          </linearGradient>
        </defs>

        {/* Линия типичной платформы (красная, держится высоко) */}
        <polyline
          fill="none"
          stroke="url(#line-b)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="6 4"
          points={points(dataB)}
          className={inView ? "animate-draw-line" : ""}
          opacity="0.7"
        />

        {/* Линия Attentio (emerald, убывает) */}
        <polyline
          fill="none"
          stroke="url(#line-a)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={points(dataA)}
          className={inView ? "animate-draw-line" : ""}
          style={{ filter: "drop-shadow(0 0 8px rgba(16, 185, 129,0.6))" }}
        />

        {/* Конечная точка */}
        {inView && (
          <circle
            cx={padX + ((dataA.length - 1) * (w - padX * 2)) / (dataA.length - 1)}
            cy={padY + ((100 - dataA[dataA.length - 1]) * (h - padY * 2)) / 80}
            r="5"
            fill="#10b981"
            className="animate-pulse-glow"
          />
        )}
      </svg>

      {/* Легенда */}
      <div className="flex flex-wrap justify-center gap-6 mt-2 text-xs font-mono">
        <div className="flex items-center gap-2">
          <span className="inline-block w-3 h-3 rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"></span>
          <span className="text-white">ATTENTIO</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block w-3 h-0.5 bg-gradient-to-r from-red-500 to-orange-500"></span>
          <span className="text-white/70">TYPICAL FEED</span>
        </div>
      </div>
    </div>
  );
}

// Кольцевая диаграмма распределения контента
function ContentDonut() {
  const { ref, inView } = useInView();
  // Сегменты: видео, посты, аудио
  const segments = [
    { label: "Videos", value: 48, color: "#a855f7" },
    { label: "Posts", value: 32, color: "#3b82f6" },
    { label: "Audio", value: 20, color: "#22c55e" },
  ];
  const total = segments.reduce((s, x) => s + x.value, 0);
  const radius = 70;
  const circ = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div ref={ref} className="flex items-center justify-center gap-8 flex-wrap">
      <svg viewBox="0 0 200 200" className="w-44 h-44">
        <circle cx="100" cy="100" r={radius} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="24" />
        {segments.map((seg) => {
          const dash = (seg.value / total) * circ;
          const circle = (
            <circle
              key={seg.label}
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth="24"
              strokeDasharray={`${inView ? dash : 0} ${circ}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 100 100)"
              style={{ transition: "stroke-dasharray 1.5s ease-out" }}
              strokeLinecap="butt"
            />
          );
          offset += dash;
          return circle;
        })}
        <text
          x="100"
          y="95"
          textAnchor="middle"
          fontSize="28"
          fontWeight="700"
          fill="white"
          fontFamily="Space Grotesk"
        >
          {total}%
        </text>
        <text
          x="100"
          y="115"
          textAnchor="middle"
          fontSize="10"
          fill="rgba(255,255,255,0.5)"
          fontFamily="JetBrains Mono, monospace"
          letterSpacing="1"
        >
          CONTENT MIX
        </text>
      </svg>
      <div className="space-y-3">
        {segments.map((seg) => (
          <div key={seg.label} className="flex items-center gap-3">
            <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: seg.color }}></span>
            <span className="text-white font-medium">{seg.label}</span>
            <span className="text-white/70 text-sm font-mono">{seg.value}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Сравнительная гистограмма экранного времени
function ScreenTimeBars() {
  const { ref, inView } = useInView();
  const data = [
    { name: "TikTok", hours: 5.2, bad: true },
    { name: "Instagram", hours: 4.1, bad: true },
    { name: "YouTube Shorts", hours: 3.8, bad: true },
    { name: "Attentio", hours: 1.6, bad: false },
  ];
  const max = 6;

  return (
    <div ref={ref} className="space-y-4">
      {data.map((d, i) => (
        <div key={d.name} className="space-y-1">
          <div className="flex justify-between text-sm">
            <span className={d.bad ? "text-white" : "text-white font-semibold"}>{d.name}</span>
            <span className={`font-mono text-xs ${d.bad ? "text-red-400" : "text-emerald-400"}`}>
              {d.hours}h / day
            </span>
          </div>
          <div className="relative h-3 bg-white/5 rounded-full overflow-hidden">
            <div
              className={`absolute inset-y-0 left-0 rounded-full ${
                d.bad
                  ? "bg-red-500"
                  : "bg-gradient-to-r from-emerald-400 to-cyan-400 shadow-[0_0_12px_rgba(34,197,94,0.6)]"
              }`}
              style={{
                width: inView ? `${(d.hours / max) * 100}%` : "0%",
                transition: `width 1.2s ease-out ${i * 0.15}s`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

// Главный компонент Landing
export function Landing() {
  const navigate = useNavigate();
  const statsRef = useRef<HTMLDivElement | null>(null);
  const [statsInView, setStatsInView] = useState(false);

  // Полноэкранные фреймы: каждая секция - отдельный "слайд" высотой 100vh.
  // Стрелки ^/v и Page Up/Down прыгают между ними со smooth-скроллом.
  // Wheel/touch работают как обычно - листать построчно/жестами никто не
  // запрещает, мы только добавляем "фреймовую" навигацию по клавишам.
  const sectionsRef = useRef<HTMLElement[]>([]);
  const setSectionRef = (idx: number) => (el: HTMLElement | null) => {
    if (el) sectionsRef.current[idx] = el;
  };
  const [activeIdx, setActiveIdx] = useState(0);
  // RAF id текущей анимации скролла - нужен, чтобы прерывать предыдущий
  // прыжок, если пользователь жмёт стрелку повторно до окончания текущего.
  const scrollAnimRef = useRef<number | null>(null);

  /**
   * Кастомный smooth-скролл к Y. Управляем длительностью и easing'ом сами,
   * чтобы переходы между фреймами были одинаковой средней скорости вне
   * зависимости от браузера (нативный scrollIntoView варьируется).
   *
   * easeInOutCubic - мягкий старт, плавный финиш, ощутимое движение в
   * середине. 700мс - "средняя скорость": не дёрганый jump, не вялый drift.
   */
  const smoothScrollTo = (targetY: number, duration = 700) => {
    if (scrollAnimRef.current) {
      cancelAnimationFrame(scrollAnimRef.current);
      scrollAnimRef.current = null;
    }
    const startY = window.scrollY;
    const distance = targetY - startY;
    if (Math.abs(distance) < 1) return;
    const startTs = performance.now();
    const ease = (t: number) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const tick = (now: number) => {
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / duration);
      window.scrollTo(0, startY + distance * ease(t));
      if (t < 1) {
        scrollAnimRef.current = requestAnimationFrame(tick);
      } else {
        scrollAnimRef.current = null;
      }
    };
    scrollAnimRef.current = requestAnimationFrame(tick);
  };

  const goToSection = (idx: number) => {
    const s = sectionsRef.current[idx];
    if (!s) return;
    smoothScrollTo(s.offsetTop, 700);
  };

  useEffect(() => {
    if (localStorage.getItem("tokens")) {
      navigate("/home");
    }
  }, [navigate]);

  // Подсветка активного индикатора справа: смотрим, какая секция ближе всего
  // к верху viewport. Слушаем body-scroll (на этом проекте OverlayScrollbars
  // обернул body, так что обычный window.scrollY работает).
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY + window.innerHeight / 3;
      let idx = 0;
      sectionsRef.current.forEach((s, i) => {
        if (s && s.offsetTop <= y) idx = i;
      });
      setActiveIdx(idx);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Клавиатурная навигация по фреймам.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "PageDown" && e.key !== "PageUp") return;
      // Не перехватываем скролл, если фокус в инпуте/textarea - пользователь
      // может листать историю/перемещать каретку.
      const ae = document.activeElement as HTMLElement | null;
      const tag = (ae?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || ae?.isContentEditable) return;
      e.preventDefault();
      const dir = e.key === "ArrowDown" || e.key === "PageDown" ? 1 : -1;
      const sections = sectionsRef.current.filter(Boolean);
      if (sections.length === 0) return;
      const y = window.scrollY + window.innerHeight / 3;
      let cur = 0;
      sections.forEach((s, i) => {
        if (s.offsetTop <= y) cur = i;
      });
      const next = Math.max(0, Math.min(sections.length - 1, cur + dir));
      goToSection(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!statsRef.current) return;
    const ob = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) setStatsInView(true);
      },
      { threshold: 0.3 },
    );
    ob.observe(statsRef.current);
    return () => ob.disconnect();
  }, []);

  const stat1 = useCountUp(10, 1800, statsInView);
  const stat2 = useCountUp(500, 2200, statsInView);
  const stat3 = useCountUp(2, 1600, statsInView);
  const stat4 = useCountUp(150, 1800, statsInView);

  // Описание остаётся ТОЛЬКО для флагмана (Dopamine Index). Остальные карточки
  // - короткий тизер "..." в одной палитре emerald/teal/cyan, без грязных
  // оранжево-жёлтых градиентов. Все плашки одинакового размера.
  const features = [
    {
      icon: Brain,
      title: "Dopamine Index™",
      description:
        "Наш алгоритм анализирует каждое видео и показывает, насколько оно «залипательное». Вы сами выбираете, сколько дофамина потреблять.",
      color: "from-emerald-500 to-teal-500",
      highlight: true,
    },
    {
      icon: Video,
      title: "Видео нового поколения",
      description: "...",
      color: "from-emerald-400 to-teal-500",
    },
    {
      icon: MessageSquare,
      title: "Посты с аудио",
      description: "...",
      color: "from-teal-400 to-cyan-500",
    },
    {
      icon: Headphones,
      title: "Подкасты без шума",
      description: "...",
      color: "from-cyan-400 to-emerald-500",
    },
    {
      icon: Zap,
      title: "Реальная скорость",
      description: "...",
      color: "from-emerald-500 to-cyan-500",
    },
  ];

  const testimonials = [
    {
      quote: "За месяц в Attentio мой скрин тайм упал с 5 часов до 1.5. И я не чувствую, что что-то потерял. Наоборот",
      author: "Анна К.",
      role: "Дизайнер",
      avatar: "from-emerald-500 to-teal-500",
    },
    {
      quote: "Дофаминовый индекс - это гениально. Наконец вижу, на что трачу внимание. И могу выбирать",
      author: "Михаил Д.",
      role: "Разработчик",
      avatar: "from-blue-500 to-cyan-500",
    },
    {
      quote: "ы",
      author: "Елена В.",
      role: "ы",
      avatar: "from-emerald-500 to-teal-500",
    },
  ];

  return (
    <div className="relative min-h-screen bg-[#0a0a0a] text-white overflow-x-hidden selection:bg-emerald-500/40">
      {/* Глобальная атмосферная подложка под всеми секциями: мягкое
          радиальное emerald-сияние сверху и едва заметный тёмно-зелёный
          оттенок к низу. Это убирает визуальные "швы" между секциями -
          фон одна непрерывная среда, а не куски с разными bg. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(16,185,129,0.10), transparent 60%), radial-gradient(ellipse 70% 50% at 50% 100%, rgba(20,184,166,0.06), transparent 65%), #0a0a0a",
        }}
      />

      {/* Hero-секция */}
      <section ref={setSectionRef(0)} className="relative z-10 min-h-screen flex flex-col overflow-hidden">
        {/* Лёгкая сетка только в hero - даёт "техно"-фактуру первого экрана. */}
        <div className="absolute inset-0 bg-grid-pattern opacity-25"></div>
        {/* Плавное гашение к низу, чтобы hero растворялся в следующей секции
            без резкой границы. */}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#0a0a0a]"></div>

        {/* Атмосферные пятна - все в emerald/teal. */}
        <div className="absolute top-20 left-[-10rem] w-[60vw] max-w-[520px] aspect-square rounded-full bg-emerald-500/15 blur-[160px] animate-blob"></div>
        <div className="absolute top-40 right-[-10rem] w-[60vw] max-w-[520px] aspect-square rounded-full bg-teal-500/12 blur-[160px] animate-blob-slow"></div>
        <div className="absolute bottom-20 left-1/3 w-[50vw] max-w-[420px] aspect-square rounded-full bg-emerald-500/10 blur-[160px] animate-blob"></div>

        {/* Навигация */}
        <nav className="relative z-20 max-w-7xl mx-auto w-full px-6 py-6 flex items-center justify-between">
          <div className="flex items-center gap-2 font-display italic text-2xl font-bold">
            <span className="relative inline-flex">
              <span className="absolute inset-0 bg-gradient-to-r from-emerald-300 to-teal-400 blur-lg opacity-60"></span>
              <span className="relative bg-gradient-to-r from-emerald-300 via-teal-400 to-cyan-400 bg-clip-text text-transparent">
                Attentio
              </span>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="hidden sm:inline-flex px-5 py-2 text-sm font-medium text-white hover:text-white transition-colors"
            >
              Войти
            </Link>
            <Link
              to="/register"
              className="inline-flex items-center gap-2 px-5 py-2 bg-white text-black text-sm font-semibold rounded-full hover:bg-gray-200 transition-all hover:scale-105"
            >
              Начать бесплатно
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </nav>

        {/* Содержимое hero */}
        <div className="relative z-10 flex-1 flex items-center">
          <div className="max-w-4xl mx-auto w-full px-6 py-12 text-center animate-fade-in-up">
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.15] mb-10 text-metallic">
              Первая соцсеть,
              <br />
              которая{" "}
              <span className="relative inline-block">
                <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent animate-gradient">
                  любит Вас
                </span>
                <svg
                  className="absolute -bottom-2 left-0 w-full"
                  viewBox="0 0 200 8"
                  preserveAspectRatio="none"
                >
                  <path
                    d="M 0 4 Q 50 0, 100 4 T 200 4"
                    stroke="url(#underline-grad)"
                    strokeWidth="3"
                    fill="none"
                    strokeLinecap="round"
                  />
                  <defs>
                    <linearGradient id="underline-grad" x1="0" x2="1">
                      <stop offset="0" stopColor="#10b981" />
                      <stop offset="0.5" stopColor="#2dd4bf" />
                      <stop offset="1" stopColor="#22d3ee" />
                    </linearGradient>
                  </defs>
                </svg>
              </span>
              ,
              <br />
              и которую полюбите вы
            </h1>

            {/* Описание: чуть крупнее, с воздухом между блоками,
                выраженные акценты белым. */}
            <div className="text-base sm:text-lg text-white/80 max-w-2xl mx-auto leading-relaxed space-y-5">
              <p>
                Для тех, кто <Underlined>не хочет</Underlined> тревожиться, что упустил что-то важное.
              </p>
              <p>
                Для тех, кто <Underlined>хочет</Underlined>: чувствовать умиротворение. Быть в присутствии. Лучше спать и просыпаться. Лучше работать и развиваться. Чувствовать момент.{" "}
                <Underlined>Чувствовать жизнь</Underlined>.
              </p>
            </div>
          </div>
        </div>

        {/* Подсказка прокрутки */}
        <div className="relative z-10 pb-8 flex justify-center">
          <ChevronDown className="w-6 h-6 text-white/50 animate-float" />
        </div>
      </section>

      {/* Секция статистики */}
      <section
        ref={(el) => {
          if (el) {
            statsRef.current = el;
            sectionsRef.current[1] = el;
          }
        }}
        className="relative z-10 min-h-screen flex flex-col justify-center py-24"
      >
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-2 md:grid-cols-4 gap-8">
          {[
            { value: `${stat1}M+`, label: "Активных пользователей", color: "text-emerald-400" },
            { value: `${stat2}M+`, label: "Видео загружено", color: "text-pink-400" },
            { value: `${stat3}B+`, label: "Часов контента", color: "text-emerald-400" },
            { value: `${stat4}+`, label: "Стран", color: "text-cyan-400" },
          ].map((s) => (
            <div key={s.label} className="text-center group">
              <div
                className={`font-display text-4xl sm:text-5xl font-bold ${s.color} mb-2 group-hover:scale-110 transition-transform`}
              >
                {s.value}
              </div>
              <div className="text-sm text-white/70 uppercase tracking-wider font-mono">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Витрина Dopamine Index */}
      <section ref={setSectionRef(2)} className="relative z-10 min-h-screen flex flex-col justify-center py-24 overflow-hidden">
        {/* Мягкое emerald-сияние сбоку, очень распылённое - подсветка секции
            без выпирающего "пятна". */}
        <div className="absolute top-1/4 right-[-15rem] w-[700px] h-[700px] rounded-full bg-emerald-500/[0.06] blur-[180px]"></div>

        <div className="relative max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-16 items-center">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-mono tracking-wider mb-6">
              <Brain className="w-3.5 h-3.5" />
              ML-POWERED · UNIQUE
            </div>
            <h2 className="font-display text-4xl sm:text-5xl font-bold leading-tight mb-6 text-metallic">
              Каждое видео получает{" "}
              <span className="bg-gradient-to-r from-emerald-300 to-teal-400 bg-clip-text text-transparent">
                Dopamine Index
              </span>
            </h2>
            <p className="text-lg text-white/80 leading-relaxed mb-8">
              Справедливый алгоритм анализирует множество характеристик видео.
              <br />
              Результат - число от <span className="text-emerald-400 font-semibold">1</span> до{" "}
              <span className="text-red-400 font-semibold">100</span>, которое говорит о том, насколько
              видео спроектировано чтобы подсадить вас на иглу.
            </p>

            <ul className="space-y-3 mb-8">
              {[
                "Автоматический расчет для каждого загруженного ролика",
                "Различные режимы для Вашего здоровья",
              ].map((t) => (
                <li key={t} className="flex items-start gap-3 text-white/80">
                  <div className="w-5 h-5 rounded-full bg-gradient-to-br from-emerald-500 to-teal-500 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Check className="w-3 h-3 text-white" strokeWidth="3" />
                  </div>
                  {t}
                </li>
              ))}
            </ul>
          </div>

          <div className="glass-card rounded-3xl p-8">
            <div className="flex items-center justify-between mb-6">
              <div>
                <div className="text-xs font-mono text-white/70 tracking-wider mb-1">
                  YOUR 14-DAY DOPAMINE AVERAGE
                </div>
                <div className="flex items-baseline gap-3">
                  <span className="font-display text-5xl font-bold text-metallic">
                    −44%
                  </span>
                  <span className="text-sm text-white">vs other platforms</span>
                </div>
              </div>
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-500/30 flex items-center justify-center">
                <TrendingDown className="w-6 h-6 text-emerald-400" />
              </div>
            </div>
            <DopamineLineChart />
          </div>
        </div>
      </section>

      {/* Сравнение экранного времени. Слева - диаграмма, справа - текст
          (зеркально к Dopamine-секции). Размеры шрифтов выровнены с эталоном. */}
      <section ref={setSectionRef(3)} className="relative z-10 min-h-screen flex flex-col justify-center py-24">
        <div className="relative max-w-7xl mx-auto px-6 grid lg:grid-cols-2 gap-16 items-center">
          <div className="glass-card rounded-3xl p-8 order-1">
            <ScreenTimeBars />
            <div className="mt-6 pt-6 border-t border-white/5 text-center">
              <div className="text-xs font-mono text-white/70 tracking-wider mb-1">SAVED PER WEEK</div>
              <div className="font-display text-4xl font-bold text-emerald-400">~18 hours</div>
            </div>
          </div>
          <div className="order-2">
            <h2 className="font-display text-4xl sm:text-5xl font-bold leading-tight mb-6 text-metallic">
              Средний экранное время пользователей
            </h2>
            <p className="text-lg text-white/80 leading-relaxed">
              По данным внутренней телеметрии за последние 90 дней.
              <br />
              Не в наших интересах удержать вас на целый день.
              <br />
              В наших интересах - чтобы вы уходили. <Underlined>Полными жизни</Underlined>
            </p>
          </div>
        </div>
      </section>

      {/* Сетка фич */}
      <section ref={setSectionRef(4)} className="relative z-10 min-h-screen flex flex-col justify-center py-24">
        <div className="max-w-6xl mx-auto px-6 grid lg:grid-cols-[1fr_440px] gap-12 items-center">
          <div>
            <div className="mb-4">
              <h2 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight text-metallic">
                <span className="bg-gradient-to-r from-emerald-300 via-teal-400 to-cyan-400 bg-clip-text text-transparent">
                  Прозрачная система оценки.
                </span>
              </h2>
              <p className="font-display text-xl sm:text-2xl font-semibold leading-snug mt-3 text-white">
                <span className="bg-gradient-to-r from-emerald-300 via-teal-400 to-cyan-400 bg-clip-text text-transparent">
                  Убедитесь сами
                </span>
                , можете ли Вы полагаться на платформу
              </p>
            </div>
          </div>

          {/* Превью UI справа: бывшая плавающая карточка из hero. */}
          <div className="relative hidden lg:block animate-float">
            <div className="absolute -inset-6 bg-gradient-to-br from-emerald-500/30 via-teal-500/20 to-emerald-500/30 rounded-3xl blur-2xl"></div>
            <div className="relative glass-card rounded-2xl p-6 shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-mono text-white tracking-wider">LIVE FEED</span>
                <span className="flex items-center gap-1 text-xs text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  realtime
                </span>
              </div>

              <div className="relative aspect-video bg-gradient-to-br from-emerald-900/40 to-teal-900/40 rounded-xl mb-3 overflow-hidden">
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-14 h-14 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center border-2 border-white/30">
                    <Play className="w-6 h-6 text-white fill-white ml-0.5" />
                  </div>
                </div>
                <div className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-red-500/90 text-white text-xs font-bold font-mono flex items-center gap-1">
                  <Activity className="w-3 h-3" /> DI 87
                </div>
                <div className="absolute bottom-3 right-3 px-2 py-0.5 rounded bg-black/60 backdrop-blur-sm text-white text-xs font-mono">
                  0:42
                </div>
              </div>

              <div className="flex items-start gap-3 mb-4">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-500 to-teal-500 flex-shrink-0"></div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-semibold text-white truncate">TikTok Edit</h4>
                  <p className="text-xs text-white">@blablabla · 2.4K views</p>
                </div>
              </div>

              <div className="flex gap-2 text-xs">
                <span className="flex items-center gap-1 text-white">
                  <Heart className="w-3.5 h-3.5" /> 342
                </span>
                <span className="flex items-center gap-1 text-white">
                  <Eye className="w-3.5 h-3.5" /> 2.4K
                </span>
              </div>

              <div className="mt-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 flex items-start gap-2">
                <Activity className="w-4 h-4 text-red-400 mt-0.5 flex-shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-red-300">High dopamine content</div>
                  <div className="text-xs text-red-300/70 mt-0.5">
                    87/100 - potentially addictive
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Отзывы */}
      <section ref={setSectionRef(5)} className="relative z-10 min-h-screen flex flex-col justify-center py-24 overflow-hidden">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-12">
            <h2 className="font-display text-4xl font-bold mb-3 text-metallic">Что говорят пользователи</h2>
            <p className="text-white/80">% пользователей остались на Attentio</p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {testimonials.map((t) => (
              <div
                key={t.author}
                className="glass-card glass-card-hover rounded-2xl p-6 transition-all flex flex-col items-center text-center"
              >
                <div className="flex items-center justify-center gap-1 mb-4 text-yellow-400">
                  {[...Array(5)].map((_, i) => (
                    <Star key={i} className="w-4 h-4 fill-current" />
                  ))}
                </div>
                <p className="text-white/80 leading-relaxed mb-6 italic">"{t.quote}"</p>
                <div className="flex flex-col items-center gap-2">
                  <div
                    className={`w-10 h-10 rounded-full bg-gradient-to-br ${t.avatar} flex items-center justify-center font-bold text-white`}
                  >
                    {t.author.charAt(0)}
                  </div>
                  <div className="font-semibold text-white text-sm">{t.author}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Финальный CTA */}
      <section ref={setSectionRef(6)} className="relative z-10 min-h-screen flex flex-col justify-center py-24 overflow-hidden">
        {/* Лёгкая фактура grid + центральный emerald-ореол, более распылённые,
            чтобы блок CTA выделялся, но не разрывал общий фон. */}
        <div className="absolute inset-0 bg-grid-pattern opacity-15"></div>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] rounded-full bg-emerald-500/[0.10] blur-[180px]"></div>

        <div className="relative max-w-4xl mx-auto px-6 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-white/10 mb-8 backdrop-blur-sm">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <span className="text-sm text-white">· Бесплатно ·</span>
          </div>

          <h2 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold leading-[1.15] mb-6 text-metallic">
            У Вас украли Вас.
            <br />
            Верните{" "}
            <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent animate-gradient">
              Себе Себя
            </span>
          </h2>
          <p className="text-xl text-white/80 mb-10 max-w-xl mx-auto">
            Регистрация занимает 30 секунд.
            <br />
            Первое видео - через минуту.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center mb-8">
            <Link
              to="/register"
              className="group relative inline-flex items-center gap-2 px-10 py-5 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-bold text-lg rounded-2xl overflow-hidden transition-all hover:scale-105 shadow-[0_0_48px_rgba(16, 185, 129,0.6)]"
            >
              <span className="absolute inset-0 bg-gradient-to-r from-teal-500 to-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity"></span>
              <Sparkles className="relative w-5 h-5" />
              <span className="relative">Создать аккаунта</span>
              <ArrowRight className="relative w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-8 py-5 text-white hover:text-white font-semibold transition-colors"
            >
              Уже есть аккаунт → Войти
            </Link>
          </div>
        </div>
      </section>

      {/* Боковой индикатор фреймов: вертикальный столбик emerald-точек справа.
          Клик по точке прыгает к секции, активная - толще и ярче. На мобильных
          скрыт, чтобы не отъедал место. */}
      <nav
        aria-label="Sections"
        className="hidden md:flex fixed right-5 top-1/2 -translate-y-1/2 z-30 flex-col gap-3"
      >
        {Array.from({ length: 7 }).map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => goToSection(i)}
            aria-label={`Go to section ${i + 1}`}
            className={`block rounded-full transition-all ${
              activeIdx === i
                ? "w-2 h-6 bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.6)]"
                : "w-2 h-2 bg-white/25 hover:bg-white/50"
            }`}
          />
        ))}
      </nav>

      {/* Футер */}
      <footer className="relative z-10 border-t border-white/5 py-4">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="font-display italic text-xl font-bold bg-gradient-to-r from-emerald-300 via-teal-400 to-cyan-400 bg-clip-text text-transparent">
              Attentio
            </span>
            <span className="text-xs text-white/50 font-mono">v1.0 · 2026</span>
          </div>
          <div className="flex gap-6 text-sm text-white/70">
            <a href="#" className="hover:text-white transition-colors">
              Политика
            </a>
            <a href="#" className="hover:text-white transition-colors">
              Контакты
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}


