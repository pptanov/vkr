import { useEffect } from "react";

/**
 * Замораживает скролл страницы пока флаг locked=true.
 * Компенсирует ширину скроллбара, чтобы не было рывка вёрстки.
 *
 * Проект использует overlayscrollbars-обёртку на body - этот хук
 * выставляет overflow:hidden и на html, и на body, чтобы перекрыть оба
 * сценария: и нативный скролл, и кастомный viewport overlayscrollbars.
 */
export function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;

    const body = document.body;
    const html = document.documentElement;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyPaddingRight = body.style.paddingRight;

    // Компенсируем ширину системного скроллбара, чтобы контент не дёргался
    const scrollbarWidth = window.innerWidth - html.clientWidth;
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";

    return () => {
      body.style.overflow = prevBodyOverflow;
      html.style.overflow = prevHtmlOverflow;
      body.style.paddingRight = prevBodyPaddingRight;
    };
  }, [locked]);
}
