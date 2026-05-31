import { useCallback, useState } from "react";

type AcceptKind = "image" | "video" | "audio";

type UseDropzoneOptions = {
  /** mime-префиксы, которые принимаем (без слэша) */
  accept: AcceptKind | AcceptKind[];
  /** забирать только первый файл (по умолчанию true) */
  single?: boolean;
  /** колбек на валидно сброшенные файлы */
  onFiles: (files: File[]) => void;
};

type DropzoneHandlers = {
  onDrop: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragEnter: (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
};

/**
 * Простой dropzone-хук. Возвращает флаг dragging и набор хендлеров,
 * которые можно навесить на любой контейнер.
 *
 * Файлы фильтруются по mime-префиксу (image / video / audio) - если
 * пользователь дропнул не тот тип, колбек не вызывается.
 */
export function useDropzone({ accept, single = true, onFiles }: UseDropzoneOptions): {
  dragging: boolean;
  handlers: DropzoneHandlers;
} {
  const [dragging, setDragging] = useState(false);

  const accepted = Array.isArray(accept) ? accept : [accept];

  const filterFiles = useCallback(
    (list: FileList | null) => {
      if (!list) return [];
      const all = Array.from(list);
      const ok = all.filter((f) => accepted.some((kind) => f.type.startsWith(`${kind}/`)));
      return single ? ok.slice(0, 1) : ok;
    },
    [accepted, single],
  );

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
  }, []);

  const onDragEnter = onDragOver;

  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragging(false);
      const files = filterFiles(e.dataTransfer.files);
      if (files.length) onFiles(files);
    },
    [filterFiles, onFiles],
  );

  return {
    dragging,
    handlers: { onDrop, onDragOver, onDragEnter, onDragLeave },
  };
}
