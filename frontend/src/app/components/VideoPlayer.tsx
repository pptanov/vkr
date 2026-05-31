import { useEffect, useRef, useState } from "react";
import { SEEK_EVENT } from "../utils/markdown";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Captions,
  Settings,
  Maximize,
  Minimize,
} from "lucide-react";

type Props = {
  src: string;
  poster?: string;
  /** Срабатывает один раз при первом появлении метаданных видео - для определения aspectRatio. */
  onLoadedMetadata?: (e: React.SyntheticEvent<HTMLVideoElement>) => void;
  className?: string;
};

/**
 * Кастомный видео-плеер в стилистике аудио-плеера: прозрачный фон,
 * emerald-акценты, pill-кнопки.
 *
 * Функциональное:
 *   - Play / Pause (клик по видео и кнопкой; глобальный шорткат Space)
 *   - Mute + выезжающий ползунок громкости при наведении
 *   - Прогресс-бар: клик по позиции и scrub-перетаскивание зажатой ЛКМ
 *   - Полноэкранный режим (кнопка и шорткат F)
 *   - Овальная плашка с таймером current / duration
 *
 * Заглушки: Captions и Settings (визуально на месте, без функционала).
 */
export function VideoPlayer({ src, poster, onLoadedMetadata, className = "" }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [rate, setRate] = useState(1);
  const hideTimer = useRef<number | null>(null);

  // Изменение скорости в диапазоне [0.25, 12]. Работает через функциональный
  // setState, чтобы не зависеть от устаревшего closure в keydown.
  // Запись в playbackRate в try/catch - некоторые браузеры бросают
  // DOMException, если значение вне их допустимого диапазона; без catch
  // исключение прорывается в React и роутер ловит его как краш страницы
  // (срабатывает RouteErrorRecovery -> перезагрузка).
  const RATE_MIN = 0.25;
  const RATE_MAX = 12;
  const adjustRate = (delta: number) => {
    setRate((r) => {
      const next = Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round((r + delta) * 100) / 100));
      const v = videoRef.current;
      if (v) {
        try { v.playbackRate = next; } catch { /* игнорируем DOMException */ }
      }
      return next;
    });
  };
  const resetRate = () => {
    setRate(() => {
      const v = videoRef.current;
      if (v) {
        try { v.playbackRate = 1; } catch { /* пропускаем */ }
      }
      return 1;
    });
  };

  // Аккуратный формат: "1x", "1.5x", "0.25x" (без хвостовых нулей).
  const fmtRate = (r: number) => {
    const s = r.toFixed(2).replace(/\.?0+$/, "");
    return `${s}x`;
  };

  // События видео-элемента: подписываемся один раз.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onTime = () => setCurrent(v.currentTime);
    const onLoaded = () => setDuration(v.duration || 0);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("loadedmetadata", onLoaded);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("ended", onEnded);
    return () => {
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("loadedmetadata", onLoaded);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("ended", onEnded);
    };
  }, []);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play();
    else v.pause();
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    const next = !muted;
    setMuted(next);
    v.muted = next;
  };

  const onVolumeChange = (val: number) => {
    const v = videoRef.current;
    if (!v) return;
    setVolume(val);
    v.volume = val;
    if (val > 0 && muted) {
      setMuted(false);
      v.muted = false;
    }
    if (val === 0 && !muted) {
      setMuted(true);
      v.muted = true;
    }
  };

  // Перевод позиции внутри прогресс-бара в timestamp видео.
  // Сразу двигаем визуальный current, чтобы полоска не отставала
  // от курсора в ожидании timeupdate-евента.
  const seekToClientX = (clientX: number) => {
    const v = videoRef.current;
    const bar = progressRef.current;
    if (!v || !bar || !v.duration) return;
    const rect = bar.getBoundingClientRect();
    const x = Math.min(Math.max(clientX - rect.left, 0), rect.width);
    const t = (x / rect.width) * v.duration;
    v.currentTime = t;
    setCurrent(t);
  };

  // Зажатие ЛКМ на прогресс-баре - начать перетаскивание; mousemove тянет.
  const onProgressMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setScrubbing(true);
    seekToClientX(e.clientX);
  };

  // Глобальные mousemove / mouseup пока пользователь scrub'ит.
  useEffect(() => {
    if (!scrubbing) return;
    const onMove = (e: MouseEvent) => seekToClientX(e.clientX);
    const onUp = () => setScrubbing(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [scrubbing]);

  // Полноэкранный режим - на контейнере, чтобы оверлейные контролы остались.
  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      el.requestFullscreen?.();
    }
  };

  // Слушаем смену fullscreen-состояния (включая выход по Esc).
  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // Подписываемся на глобальное событие "перемотать" - таймкоды из описания
  // и комментов диспатчат его, плеер перематывает + автоплей.
  useEffect(() => {
    const onSeek = (e: Event) => {
      const v = videoRef.current;
      if (!v) return;
      const detail = (e as CustomEvent<{ seconds: number }>).detail;
      if (typeof detail?.seconds !== "number") return;
      v.currentTime = Math.min(detail.seconds, v.duration || detail.seconds);
      setCurrent(v.currentTime);
      v.play().catch(() => {});
    };
    window.addEventListener(SEEK_EVENT, onSeek);
    return () => window.removeEventListener(SEEK_EVENT, onSeek);
  }, []);

  // Глобальные шорткаты. Используем e.code (физическая клавиша) - это даёт
  // layout-независимость: на любой раскладке (EN, RU, ...) работает одна и та же
  // кнопка. Проверяем модификаторы, чтобы не перехватывать Ctrl+R, Cmd+F и т.п.
  useEffect(() => {
    const isTypingTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || el.isContentEditable;
    };
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const noMod = !e.ctrlKey && !e.metaKey && !e.altKey;

      if (e.code === "Space" && noMod && !e.shiftKey) {
        e.preventDefault();
        const v = videoRef.current;
        if (v) {
          if (v.paused) v.play();
          else v.pause();
        }
      } else if (e.code === "KeyF" && noMod && !e.shiftKey) {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.code === "KeyM" && noMod && !e.shiftKey) {
        e.preventDefault();
        toggleMute();
      } else if (e.code === "Comma" && e.shiftKey && noMod) {
        // Shift+< : замедлить на 0.25x (минимум 0.25x).
        e.preventDefault();
        adjustRate(-0.25);
      } else if (e.code === "Period" && e.shiftKey && noMod) {
        // Shift+> : ускорить на 0.25x.
        e.preventDefault();
        adjustRate(+0.25);
      } else if (e.code === "KeyR" && noMod && !e.shiftKey) {
        // R : сброс скорости до 1x. Ctrl+R по-прежнему перезагружает страницу.
        e.preventDefault();
        resetRate();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const fmt = (sec: number) => {
    if (!isFinite(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const progress = duration > 0 ? (current / duration) * 100 : 0;

  // Авто-скрытие панели управления через 2 c простоя.
  const bumpControls = () => {
    setControlsVisible(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setControlsVisible(false);
      }
    }, 2200);
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full group bg-black ${className}`}
      onMouseMove={bumpControls}
      onMouseLeave={() => playing && setControlsVisible(false)}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        onClick={togglePlay}
        onLoadedMetadata={onLoadedMetadata}
        className="w-full h-full object-contain cursor-pointer"
        playsInline
      />

      {/* Большая Play-кнопка по центру, пока не запущено */}
      {!playing && (
        <button
          type="button"
          onClick={togglePlay}
          className="absolute inset-0 flex items-center justify-center bg-black/30 hover:bg-black/40 transition-colors"
          aria-label="Воспроизвести"
        >
          <div className="w-20 h-20 rounded-full bg-emerald-500/90 flex items-center justify-center shadow-2xl shadow-emerald-500/40 hover:scale-105 transition-transform">
            <Play className="w-10 h-10 text-white fill-white ml-1" />
          </div>
        </button>
      )}

      {/* Нижняя панель управления */}
      <div
        className={`absolute left-0 right-0 bottom-0 px-4 pb-3 pt-8 bg-gradient-to-t from-black/90 via-black/60 to-transparent transition-opacity ${
          controlsVisible || !playing || scrubbing ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
      >
        {/* Прогресс-бар: клик и зажатие тянут позицию */}
        <div
          ref={progressRef}
          onMouseDown={onProgressMouseDown}
          className={`bg-white/15 rounded-full cursor-pointer overflow-hidden mb-3 transition-all ${
            scrubbing ? "h-2" : "h-1.5 hover:h-2"
          }`}
        >
          <div
            className={`h-full bg-gradient-to-r from-emerald-400 to-teal-400 ${scrubbing ? "" : "transition-[width] duration-100"}`}
            style={{ width: `${progress}%` }}
          />
        </div>

        <div className="flex items-center gap-2">
          {/* Воспроизвести / Пауза */}
          <button
            type="button"
            onClick={togglePlay}
            className="w-10 h-10 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 flex items-center justify-center transition-colors"
            aria-label={playing ? "Пауза" : "Воспроизвести"}
          >
            {playing ? (
              <Pause className="w-5 h-5 text-emerald-300" />
            ) : (
              <Play className="w-5 h-5 text-emerald-300 ml-0.5" />
            )}
          </button>

          {/* Mute + выдвижной ползунок */}
          <div
            className="flex items-center"
            onMouseEnter={() => setShowVolumeSlider(true)}
            onMouseLeave={() => setShowVolumeSlider(false)}
          >
            <button
              type="button"
              onClick={toggleMute}
              className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center transition-colors"
              aria-label={muted || volume === 0 ? "Включить звук" : "Выключить звук"}
            >
              {muted || volume === 0 ? (
                <VolumeX className="w-5 h-5 text-white" />
              ) : (
                <Volume2 className="w-5 h-5 text-white" />
              )}
            </button>
            <div
              className={`overflow-hidden transition-[width] duration-200 ease-out ${
                showVolumeSlider ? "w-24 ml-2" : "w-0 ml-0"
              }`}
            >
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                className="w-24 h-1 accent-emerald-400 cursor-pointer"
                aria-label="Громкость"
              />
            </div>
          </div>

          {/* Овальная плашка с таймером */}
          <div className="px-3 py-1 rounded-full bg-black/50 backdrop-blur-md border border-white/10 text-white text-xs font-mono tabular-nums">
            {fmt(current)} / {fmt(duration)}
          </div>

          {/* Кружок-плашка со скоростью; клик - сброс до 1x.
              Шорткаты: Shift+</> - ±0.25x, R - reset. */}
          <button
            type="button"
            onClick={resetRate}
            title="Скорость воспроизведения · Shift+< / Shift+> · R - сброс"
            className={`min-w-10 h-9 px-2 rounded-full bg-black/50 backdrop-blur-md border text-xs font-mono tabular-nums tracking-wide flex items-center justify-center transition-colors ${
              rate === 1
                ? "border-white/10 text-white"
                : rate > 1
                ? "border-emerald-400/40 text-emerald-300 hover:bg-emerald-500/15"
                : "border-rose-300/40 text-rose-200 hover:bg-rose-400/10"
            }`}
          >
            {fmtRate(rate)}
          </button>

          <div className="flex-1" />

          {/* Заглушки: captions, settings, fullscreen */}
          <button
            type="button"
            disabled
            title="Скоро"
            className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-gray-500 cursor-not-allowed"
            aria-label="Субтитры"
          >
            <Captions className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled
            title="Скоро"
            className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-gray-500 cursor-not-allowed"
            aria-label="Настройки"
          >
            <Settings className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? "Выйти из полноэкранного режима (F)" : "Полный экран (F)"}
            className="w-10 h-10 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-white transition-colors"
            aria-label={isFullscreen ? "Выйти из полного экрана" : "Полный экран"}
          >
            {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
