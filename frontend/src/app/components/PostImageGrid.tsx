import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Сетка изображений в стиле ВКонтакте:
 *  1 -> одна на всю ширину (aspect-video)
 *  2 -> 50/50 в строку
 *  3 -> две сверху, одна широкая снизу
 *  4 -> 2×2
 *  5 -> две сверху, три снизу
 *
 * Если картинок больше 5 - показываем по 5 за раз, со стрелками-перелистывалками
 * по краям и индикатором страниц снизу. На каждой странице сохраняем тот же
 * VK-паттерн в зависимости от того, сколько картинок попало на текущую страницу.
 *
 * onOpen получает индекс из исходного массива (а не из текущей страницы),
 * чтобы lightbox/просмотр открывались на нужной картинке без пересчётов.
 */
type Props = {
  images: string[];
  onOpen?: (index: number) => void;
  /** Запретить клики (например, в ленте - клик уходит на сам пост). */
  disabled?: boolean;
  className?: string;
};

const PAGE = 5;

export function PostImageGrid({ images, onOpen, disabled, className = "" }: Props) {
  const [page, setPage] = useState(0);
  const total = images.length;
  if (total === 0) return null;

  const pages = Math.ceil(total / PAGE);
  const start = page * PAGE;
  const slice = images.slice(start, start + PAGE);
  const n = slice.length;

  const click = (localIdx: number) => {
    if (disabled || !onOpen) return;
    onOpen(start + localIdx);
  };

  const Cell = ({ src, idx, cls }: { src: string; idx: number; cls: string }) => (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        click(idx);
      }}
      disabled={disabled}
      className={`relative rounded-lg overflow-hidden bg-white/5 group ${disabled ? "" : "cursor-zoom-in"} ${cls}`}
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className="w-full h-full object-cover transition-transform group-hover:scale-105"
      />
    </button>
  );

  let layout: React.ReactNode = null;
  if (n === 1) {
    // Одна картинка - оставляем широкую полосу, не квадрат: 21/9 даёт
    // невысокую плашку, чтобы пост в focus-режиме целиком лез на экран.
    layout = <Cell src={slice[0]} idx={0} cls="block w-full aspect-[21/9]" />;
  } else if (n === 2) {
    layout = (
      <div className="flex gap-1.5">
        <Cell src={slice[0]} idx={0} cls="flex-1 aspect-[4/3]" />
        <Cell src={slice[1]} idx={1} cls="flex-1 aspect-[4/3]" />
      </div>
    );
  } else if (n === 3) {
    layout = (
      <div className="space-y-1.5">
        <div className="flex gap-1.5">
          <Cell src={slice[0]} idx={0} cls="flex-1 aspect-[4/3]" />
          <Cell src={slice[1]} idx={1} cls="flex-1 aspect-[4/3]" />
        </div>
        <Cell src={slice[2]} idx={2} cls="block w-full aspect-[16/7]" />
      </div>
    );
  } else if (n === 4) {
    layout = (
      <div className="grid grid-cols-2 gap-1.5">
        {slice.map((s, i) => (
          <Cell key={i} src={s} idx={i} cls="aspect-square" />
        ))}
      </div>
    );
  } else {
    // n === 5
    layout = (
      <div className="space-y-1.5">
        <div className="flex gap-1.5">
          <Cell src={slice[0]} idx={0} cls="flex-1 aspect-[4/3]" />
          <Cell src={slice[1]} idx={1} cls="flex-1 aspect-[4/3]" />
        </div>
        <div className="flex gap-1.5">
          <Cell src={slice[2]} idx={2} cls="flex-1 aspect-square" />
          <Cell src={slice[3]} idx={3} cls="flex-1 aspect-square" />
          <Cell src={slice[4]} idx={4} cls="flex-1 aspect-square" />
        </div>
      </div>
    );
  }

  if (pages <= 1) {
    return <div className={className}>{layout}</div>;
  }

  return (
    <div className={`relative ${className}`}>
      {layout}

      {/* Стрелки пагинации */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setPage((p) => Math.max(0, p - 1));
        }}
        disabled={page === 0}
        aria-label="Previous"
        className="absolute left-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setPage((p) => Math.min(pages - 1, p + 1));
        }}
        disabled={page === pages - 1}
        aria-label="Next"
        className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center hover:bg-black/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <ChevronRight className="w-5 h-5" />
      </button>

      {/* Индикатор */}
      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-md text-white text-xs font-mono pointer-events-none">
        {page + 1} / {pages}
      </div>
    </div>
  );
}
