import { createRoot } from "react-dom/client";
import App from "./app/App.tsx";
import "./styles/index.css";

// Чистим legacy-токены от старых билдов (больше их не храним).
localStorage.removeItem("tokens");

createRoot(document.getElementById("root")!).render(<App />);

// OverlayScrollbars - чисто косметика поверх нативного скроллбара. Грузим
// его лениво после первого пейнта (idle callback с фолбэком на setTimeout),
// чтобы не задерживать LCP/TTI на первичной загрузке.
type IdleCb = (cb: () => void) => void;
const schedule: IdleCb = (cb) => {
  const w = window as Window & { requestIdleCallback?: (cb: () => void) => void };
  if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(cb);
  else setTimeout(cb, 200);
};

schedule(() => {
  Promise.all([
    import("overlayscrollbars"),
    import("overlayscrollbars/overlayscrollbars.css"),
  ]).then(([{ OverlayScrollbars }]) => {
    OverlayScrollbars(
      { target: document.body, cancel: { nativeScrollbarsOverlaid: false } },
      {
        scrollbars: {
          theme: "os-theme-dark",
          autoHide: "scroll",
          autoHideDelay: 800,
          dragScroll: true,
          clickScroll: true,
        },
      },
    );
  });
});
