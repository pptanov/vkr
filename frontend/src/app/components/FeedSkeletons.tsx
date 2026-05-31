import { Skeleton } from "./ui/skeleton";

/** Скелетон карточки видео в сетке ленты. */
export function VideoCardSkeleton() {
  return (
    <div className="animate-in fade-in duration-300">
      {/* Превью */}
      <Skeleton className="aspect-video w-full rounded-lg bg-white/5" />
      {/* Строка с мета-данными */}
      <div className="flex gap-3 mt-3">
        {/* Аватар */}
        <Skeleton className="w-9 h-9 rounded-full bg-white/5 flex-shrink-0" />
        <div className="flex-1 space-y-2">
          {/* Заголовок (2 строки) */}
          <Skeleton className="h-4 w-full rounded bg-white/5" />
          <Skeleton className="h-4 w-3/4 rounded bg-white/5" />
          {/* Автор + просмотры */}
          <Skeleton className="h-3 w-1/2 rounded bg-white/5" />
        </div>
      </div>
    </div>
  );
}

/** Скелетон карточки поста в ленте. */
export function PostCardSkeleton() {
  return (
    <div className="bg-white/5 rounded-lg p-4 sm:p-6 border border-white/10 animate-in fade-in duration-300">
      {/* Строка автора */}
      <div className="flex items-center gap-3 mb-4">
        <Skeleton className="w-10 h-10 rounded-full bg-white/8" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-28 rounded bg-white/8" />
          <Skeleton className="h-3 w-20 rounded bg-white/8" />
        </div>
      </div>
      {/* Строки текста */}
      <div className="space-y-2 mb-4">
        <Skeleton className="h-4 w-full rounded bg-white/8" />
        <Skeleton className="h-4 w-5/6 rounded bg-white/8" />
        <Skeleton className="h-4 w-2/3 rounded bg-white/8" />
      </div>
      {/* Плейсхолдер изображения */}
      <Skeleton className="aspect-video w-full rounded-lg bg-white/8 mb-4" />
      {/* Строка со статистикой */}
      <div className="flex gap-6 pt-4 border-t border-white/10">
        <Skeleton className="h-4 w-12 rounded bg-white/8" />
        <Skeleton className="h-4 w-12 rounded bg-white/8" />
        <Skeleton className="h-4 w-12 rounded bg-white/8" />
      </div>
    </div>
  );
}

/** Сетка скелетонов карточек видео для страницы ленты. */
export function FeedGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
      {Array.from({ length: count }, (_, i) => (
        <VideoCardSkeleton key={i} />
      ))}
    </div>
  );
}

/** Скелетон во весь экран для страниц VideoView / PostView. */
export function VideoDetailSkeleton() {
  return (
    <div className="min-h-screen px-4 sm:px-6 lg:px-8 pt-6 animate-in fade-in duration-300">
      {/* Кнопка назад */}
      <Skeleton className="h-5 w-20 rounded bg-white/5 mb-4" />
      {/* Область видеоплеера */}
      <Skeleton className="w-full aspect-video rounded-xl bg-white/5 mb-6" />
      {/* Заголовок */}
      <Skeleton className="h-7 w-3/4 rounded bg-white/5 mb-3" />
      {/* Строка автора */}
      <div className="flex items-center gap-3 mb-6">
        <Skeleton className="w-10 h-10 rounded-full bg-white/5" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-32 rounded bg-white/5" />
          <Skeleton className="h-3 w-24 rounded bg-white/5" />
        </div>
      </div>
      {/* Описание */}
      <div className="space-y-2 mb-6">
        <Skeleton className="h-4 w-full rounded bg-white/5" />
        <Skeleton className="h-4 w-5/6 rounded bg-white/5" />
      </div>
      {/* Скелетон комментариев */}
      <Skeleton className="h-5 w-32 rounded bg-white/5 mb-4" />
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex gap-3 mb-4">
          <Skeleton className="w-8 h-8 rounded-full bg-white/5 flex-shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-24 rounded bg-white/5" />
            <Skeleton className="h-4 w-full rounded bg-white/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Скелетон карточек страницы Library. */
export function LibraryGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
      {Array.from({ length: count }, (_, i) =>
        i % 3 === 0 ? (
          <div key={i} className="sm:col-span-2">
            <PostCardSkeleton />
          </div>
        ) : (
          <VideoCardSkeleton key={i} />
        )
      )}
    </div>
  );
}

/** Скелетон страницы плейлиста (header + список элементов). */
export function PlaylistDetailSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="min-h-screen pb-10 animate-in fade-in duration-300">
      {/* Назад */}
      <div className="px-4 sm:px-6 lg:px-8 pt-6">
        <Skeleton className="h-5 w-32 rounded bg-white/5 mb-6" />
      </div>
      {/* Шапка плейлиста */}
      <div className="px-4 sm:px-6 lg:px-8 mb-8">
        <div className="max-w-4xl mx-auto flex items-start gap-5 flex-wrap">
          <Skeleton className="w-24 h-24 rounded-2xl bg-white/5 flex-shrink-0" />
          <div className="flex-1 min-w-0 space-y-3">
            <Skeleton className="h-8 w-2/3 max-w-md rounded bg-white/5" />
            <Skeleton className="h-4 w-48 rounded bg-white/5" />
          </div>
          <Skeleton className="h-10 w-44 rounded-full bg-white/5" />
        </div>
      </div>
      {/* Строки */}
      <div className="px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto space-y-2">
          {Array.from({ length: rows }, (_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 bg-transparent rounded-xl border-2 border-dashed border-white/10 p-3"
            >
              <Skeleton className="w-7 h-9 rounded-md bg-white/5 flex-shrink-0" />
              <Skeleton className="w-32 sm:w-40 aspect-video rounded-lg bg-white/5 flex-shrink-0" />
              <div className="flex-1 min-w-0 space-y-2">
                <Skeleton className="h-4 w-1/3 max-w-[8rem] rounded bg-white/5" />
                <Skeleton className="h-5 w-3/4 rounded bg-white/5" />
                <Skeleton className="h-3 w-32 rounded bg-white/5" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Скелетон страницы Subscriptions: карусель аватаров + сетка карточек.
 * Без шапки - она уже отрисована страницей. */
export function SubscriptionsSkeleton({ avatars = 7, cards = 6 }: { avatars?: number; cards?: number }) {
  return (
    <div className="animate-in fade-in duration-300">
      {/* Карусель аватаров */}
      <div className="px-4 sm:px-6 lg:px-8 mb-8">
        <div className="flex justify-center gap-3 sm:gap-5">
          {Array.from({ length: avatars }, (_, i) => (
            <div key={i} className="flex flex-col items-center gap-2">
              <Skeleton className="w-14 h-14 sm:w-20 sm:h-20 rounded-full bg-white/5" />
              <Skeleton className="h-3 w-12 sm:w-16 rounded bg-white/5" />
              <Skeleton className="h-2.5 w-8 rounded bg-white/5" />
            </div>
          ))}
        </div>
      </div>
      {/* Сетка карточек */}
      <div className="px-4 sm:px-6 lg:px-8 pb-8">
        <div className="flex flex-wrap justify-center gap-6">
          {Array.from({ length: cards }, (_, i) => (
            <div
              key={i}
              className="w-full sm:w-[calc(50%-12px)] lg:w-[calc(33.333%-16px)]"
            >
              <VideoCardSkeleton />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Скелетон страницы автора (cover + аватар + статы + сетка контента). */
export function AuthorProfileSkeleton() {
  return (
    <div className="min-h-screen animate-in fade-in duration-300">
      {/* Обложка */}
      <Skeleton className="w-full h-48 sm:h-64 bg-white/5 rounded-none" />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Аватар + имя по центру */}
        <div className="relative -mt-20 mb-8 flex flex-col items-center gap-3">
          <Skeleton className="w-32 h-32 rounded-full bg-white/8 border-4 border-[#0a0a0a]" />
          <Skeleton className="h-7 w-48 rounded bg-white/5" />
          <Skeleton className="h-4 w-64 rounded bg-white/5" />
          <Skeleton className="h-9 w-32 rounded-full bg-white/5 mt-2" />
        </div>
        {/* Сетка контента */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 pb-8">
          {Array.from({ length: 6 }, (_, i) => (
            <VideoCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Скелетон страницы профиля. */
export function ProfileSkeleton() {
  return (
    <div className="min-h-screen animate-in fade-in duration-300">
      {/* Обложка */}
      <Skeleton className="w-full h-48 sm:h-56 bg-white/5" />
      <div className="px-4 sm:px-6 lg:px-8 -mt-16">
        {/* Аватар */}
        <Skeleton className="w-28 h-28 rounded-full bg-white/8 border-4 border-[#0a0a0a]" />
        <div className="mt-4 space-y-3">
          <Skeleton className="h-7 w-48 rounded bg-white/5" />
          <Skeleton className="h-4 w-64 rounded bg-white/5" />
        </div>
        {/* Статистика */}
        <div className="flex gap-8 mt-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-1">
              <Skeleton className="h-6 w-10 rounded bg-white/5" />
              <Skeleton className="h-3 w-16 rounded bg-white/5" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
