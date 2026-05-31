import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useBodyScrollLock } from "../hooks/useBodyScrollLock";
import { t } from "../i18n";

type Size = "sm" | "md" | "lg" | "xl";

const SIZE_MAX: Record<Size, string> = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
};

type Props = {
  open: boolean;
  onClose: () => void;
  /** Заголовок в шапке. Если не передан - шапка не показывается. */
  title?: React.ReactNode;
  /** Опциональный сабтайтл под заголовком. */
  subtitle?: React.ReactNode;
  /** Значок слева от заголовка (lucide-icon, чип и т.д.). */
  icon?: React.ReactNode;
  /** Размер модалки (по ширине). Default - md. */
  size?: Size;
  /** Не закрывать по клику вне / Esc - например, пока идёт сохранение. */
  blocking?: boolean;
  /** Кнопки внизу. Если переданы - рендерится футер с тонкой разделительной линией. */
  footer?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
};

/**
 * Стандартный диалог приложения. AMOLED-фон с frost-blur, тонкая emerald-ring,
 * portal в body, body scroll lock, Esc для закрытия, клик вне - тоже закрывает
 * (если не blocking). Анимация выезда + затемнение фона.
 *
 * Размещение всегда центральное по viewport (вне зависимости от обёртки
 * overlayscrollbars), потому что рендерится через portal в body.
 */
export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  icon,
  size = "md",
  blocking = false,
  footer,
  className = "",
  children,
}: Props) {
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !blocking) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, blocking, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-md animate-in fade-in-0 duration-150"
      onClick={blocking ? undefined : onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full ${SIZE_MAX[size]} max-h-[85vh] flex flex-col rounded-2xl bg-[#0a0a0a] border border-white/10 ring-1 ring-emerald-500/10 shadow-[0_25px_70px_-15px_rgba(0,0,0,0.9),0_0_60px_-20px_rgba(16,185,129,0.25)] animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2 duration-200 ease-out ${className}`}
        role="dialog"
        aria-modal="true"
      >
        {/* Шапка */}
        {(title || icon) && (
          <div className="flex items-start justify-between gap-3 p-5 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              {icon && <div className="flex-shrink-0">{icon}</div>}
              <div className="min-w-0">
                {title && <h2 className="text-lg font-bold text-white leading-tight truncate">{title}</h2>}
                {subtitle && <p className="text-sm text-gray-400 mt-0.5 truncate">{subtitle}</p>}
              </div>
            </div>
            {!blocking && (
              <button
                type="button"
                onClick={onClose}
                className="flex-shrink-0 w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
                aria-label={t("common.close")}
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {/* Контент - скроллится отдельно */}
        <div className="flex-1 overflow-y-auto p-5">{children}</div>

        {/* Футер с тонкой линией разделения */}
        {footer && (
          <div className="border-t border-white/10 p-4 flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

// -- Готовый ConfirmDialog для подтверждений (delete и т.п.) -------------

type ConfirmProps = {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Подсветка кнопки confirm в красный - для деструктивных действий. */
  destructive?: boolean;
  busy?: boolean;
};

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  busy = false,
}: ConfirmProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      blocking={busy}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 rounded-lg text-gray-300 hover:bg-white/5 transition-colors disabled:opacity-50"
          >
            {cancelLabel ?? t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`px-4 py-2 rounded-lg font-medium transition-opacity disabled:opacity-50 ${
              destructive
                ? "bg-gradient-to-r from-red-500 to-rose-500 text-white hover:opacity-90"
                : "bg-gradient-to-r from-emerald-500 to-teal-500 text-white hover:opacity-90"
            }`}
          >
            {confirmLabel ?? t("common.confirm")}
          </button>
        </>
      }
    >
      {message && <p className="text-gray-300 leading-relaxed">{message}</p>}
    </Dialog>
  );
}
