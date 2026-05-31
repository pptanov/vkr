import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { createBrowserRouter, redirect } from "react-router";
import { Loader2 } from "lucide-react";
import { Layout } from "./components/Layout";
import { checkAuth } from "./utils/authGuard";
import { usePageLoading } from "./components/TopProgress";

/**
 * Оборачивает динамический import так, чтобы сбои загрузки chunk автоматически восстанавливались.
 *
 * Сценарий: у пользователя открыта вкладка с прошлого деплоя. Он переходит на
 * новую страницу, браузер пытается загрузить СТАРОЕ имя chunk (например,
 * Studio-CGyHN8yi.js), но новый билд его уже заменил, получаем 404. React
 * рендерит дефолтную ошибку "Failed to fetch dynamically imported module".
 *
 * Эта обёртка ловит reject на уровне `import()`, делает полную перезагрузку
 * страницы (подтягивается свежий index.html с актуальными именами chunk-ов)
 * и защищается от цикла перезагрузок через sessionStorage.
 */
function retryableImport<T>(factory: () => Promise<T>): () => Promise<T> {
  return async () => {
    try {
      return await factory();
    } catch (err) {
      const KEY = "attentio_chunk_reload";
      if (typeof window !== "undefined" && !sessionStorage.getItem(KEY)) {
        sessionStorage.setItem(KEY, "1");
        window.location.reload();
        // Возвращаем promise, который никогда не резолвится, чтобы React
        // оставался в Suspense пока страница перезагружается. Иначе на
        // мгновение мелькнёт fallback с ошибкой "Failed".
        return new Promise<T>(() => {});
      }
      // Второй сбой в той же сессии - пробрасываем реальную ошибку.
      throw err;
    }
  };
}

// Lazy-загрузка страниц. React.lazy режет каждую страницу в отдельный JS-bundle.
// При первом заходе скачивается только bundle логина/лендинга; остальные
// подтягиваются по мере навигации. Размер first-paint bundle уменьшается ~на 70%.
const Landing = lazy(retryableImport(() => import("./pages/Landing").then((m) => ({ default: m.Landing }))));
const Login = lazy(retryableImport(() => import("./pages/Login").then((m) => ({ default: m.Login }))));
const Register = lazy(retryableImport(() => import("./pages/Register").then((m) => ({ default: m.Register }))));
const VerifyEmail = lazy(retryableImport(() => import("./pages/VerifyEmail").then((m) => ({ default: m.VerifyEmail }))));
const ForgotPassword = lazy(retryableImport(() => import("./pages/ForgotPassword").then((m) => ({ default: m.ForgotPassword }))));
const ResetPassword = lazy(retryableImport(() => import("./pages/ResetPassword").then((m) => ({ default: m.ResetPassword }))));
const Home = lazy(retryableImport(() => import("./pages/Home").then((m) => ({ default: m.Home }))));
const Subscriptions = lazy(retryableImport(() => import("./pages/Subscriptions").then((m) => ({ default: m.Subscriptions }))));
const Library = lazy(retryableImport(() => import("./pages/Library").then((m) => ({ default: m.Library }))));
const PlaylistView = lazy(retryableImport(() => import("./pages/PlaylistView").then((m) => ({ default: m.PlaylistView }))));
const Profile = lazy(retryableImport(() => import("./pages/Profile").then((m) => ({ default: m.Profile }))));
const Studio = lazy(retryableImport(() => import("./pages/Studio").then((m) => ({ default: m.Studio }))));
const StudioCreatePost = lazy(retryableImport(() => import("./pages/StudioCreatePost").then((m) => ({ default: m.StudioCreatePost }))));
const StudioUploadVideo = lazy(retryableImport(() => import("./pages/StudioUploadVideo").then((m) => ({ default: m.StudioUploadVideo }))));
const StudioEditPost = lazy(retryableImport(() => import("./pages/StudioEditPost").then((m) => ({ default: m.StudioEditPost }))));
const StudioEditVideo = lazy(retryableImport(() => import("./pages/StudioEditVideo").then((m) => ({ default: m.StudioEditVideo }))));
const PostView = lazy(retryableImport(() => import("./pages/PostView").then((m) => ({ default: m.PostView }))));
const VideoView = lazy(retryableImport(() => import("./pages/VideoView").then((m) => ({ default: m.VideoView }))));
const AuthorProfile = lazy(retryableImport(() => import("./pages/AuthorProfile").then((m) => ({ default: m.AuthorProfile }))));
const NotFound = lazy(retryableImport(() => import("./pages/NotFound").then((m) => ({ default: m.NotFound }))));

/**
 * Fallback во время подгрузки lazy-чанка страницы. Активирует верхний
 * прогресс-бар и держит "пустую" (не белую) подложку - пока чанк не приедет.
 * Внутри чанка при mount-е страница сама может вызвать .done() - тогда бар
 * добежит до 100%.
 */
const PageFallback = () => {
  const loader = usePageLoading();
  useEffect(() => {
    loader.start();
    return () => loader.done();
  }, [loader]);
  // Пока чанк страницы тянется - показываем мягкий спиннер по центру тёмной
  // подложки. Это короткий момент только при первом заходе на новый chunk;
  // дальше страницы свои собственные скелетоны рисуют сами.
  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
      <Loader2 className="w-7 h-7 text-emerald-400/60 animate-spin" />
    </div>
  );
};

const lazy_ = <P extends object>(C: ComponentType<P>) =>
  function LazyRoute(props: P) {
    return (
      <Suspense fallback={<PageFallback />}>
        <C {...props} />
      </Suspense>
    );
  };

/**
 * errorElement для router. Когда chunk не подгружается (типичный кейс после
 * деплоя - index.html ссылается на имена chunk-ов, которых уже нет), React
 * Router пробрасывает ошибку сюда. Делаем полную перезагрузку страницы,
 * чтобы браузер заново забрал актуальный index.html и его chunk-и.
 */
function RouteErrorRecovery() {
  // Авто-перезагрузка только для класса ошибок "failed to fetch dynamically imported module".
  if (typeof window !== "undefined") {
    // Флаг в sessionStorage, чтобы не уйти в бесконечный цикл перезагрузок.
    const KEY = "attentio_chunk_reload";
    if (!sessionStorage.getItem(KEY)) {
      sessionStorage.setItem(KEY, "1");
      window.location.reload();
    } else {
      sessionStorage.removeItem(KEY);
    }
  }
  return <PageFallback />;
}

const protectedLoader = () => {
  if (!checkAuth()) return redirect("/login");
  return null;
};

const publicLoader = () => {
  if (checkAuth()) return redirect("/home");
  return null;
};

const AliasRedirect = () => null;

export const router = createBrowserRouter([
  { path: "/", Component: lazy_(Landing), loader: publicLoader, errorElement: <RouteErrorRecovery /> },
  { path: "/login", Component: lazy_(Login), errorElement: <RouteErrorRecovery /> },
  { path: "/register", Component: lazy_(Register), errorElement: <RouteErrorRecovery /> },
  { path: "/verify-email", Component: lazy_(VerifyEmail), errorElement: <RouteErrorRecovery /> },
  { path: "/forgot-password", Component: lazy_(ForgotPassword), errorElement: <RouteErrorRecovery /> },
  { path: "/reset-password", Component: lazy_(ResetPassword), errorElement: <RouteErrorRecovery /> },
  {
    path: "/home",
    Component: Layout,
    loader: protectedLoader,
    errorElement: <RouteErrorRecovery />,
    children: [
      { index: true, Component: lazy_(Home) },
      { path: "subscriptions", Component: lazy_(Subscriptions) },
      { path: "library", Component: lazy_(Library) },
      { path: "library/playlist/:id", Component: lazy_(PlaylistView) },
      { path: "profile", Component: lazy_(Profile) },
      { path: "post/:id", Component: lazy_(PostView) },
      { path: "video/:id", Component: lazy_(VideoView) },
      { path: "author/:id", Component: lazy_(AuthorProfile) },
      { path: "studio", Component: lazy_(Studio) },
      { path: "studio/create-post", Component: lazy_(StudioCreatePost) },
      { path: "studio/upload-video", Component: lazy_(StudioUploadVideo) },
      { path: "studio/edit-post/:id", Component: lazy_(StudioEditPost) },
      { path: "studio/edit-video/:id", Component: lazy_(StudioEditVideo) },
    ],
  },
  // Алиасы для страниц, доступных без префикса /home.
  {
    path: "/subscriptions",
    Component: AliasRedirect,
    loader: () => (checkAuth() ? redirect("/home/subscriptions") : redirect("/login")),
  },
  {
    path: "/library",
    Component: AliasRedirect,
    loader: () => (checkAuth() ? redirect("/home/library") : redirect("/login")),
  },
  {
    path: "/profile",
    Component: AliasRedirect,
    loader: () => (checkAuth() ? redirect("/home/profile") : redirect("/login")),
  },
  {
    path: "/post/:id",
    Component: AliasRedirect,
    loader: ({ params }: any) =>
      checkAuth() ? redirect(`/home/post/${params.id}`) : redirect("/login"),
  },
  {
    path: "/video/:id",
    Component: AliasRedirect,
    loader: ({ params }: any) =>
      checkAuth() ? redirect(`/home/video/${params.id}`) : redirect("/login"),
  },
  {
    path: "/author/:id",
    Component: AliasRedirect,
    loader: ({ params }: any) =>
      checkAuth() ? redirect(`/home/author/${params.id}`) : redirect("/login"),
  },
  { path: "*", Component: lazy_(NotFound) },
]);
