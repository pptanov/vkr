import { Outlet, useNavigate, useLocation, NavLink } from "react-router";
import { useState, useEffect } from "react";
import { Home, Users, Library, UserCircle, Clapperboard, Menu, X } from "lucide-react";
import { t } from "../i18n";
import { NavigationBar } from "./NavigationBar";

export function Layout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const navItems = [
    { path: "/home", icon: Home, label: t("nav.home") },
    { path: "/home/studio", icon: Clapperboard, label: t("nav.studio") },
    { path: "/home/subscriptions", icon: Users, label: t("nav.subscriptions") },
    { path: "/home/library", icon: Library, label: t("nav.library") },
    { path: "/home/profile", icon: UserCircle, label: t("nav.profile") },
  ];

  // Закрываем меню при смене маршрута
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // Прокручиваем в начало при переходе. Учитываем кастомный viewport
  // overlayscrollbars (он навешен на body): обнуляем и нативный window-scroll,
  // и scrollTop у тех элементов, которые могли стать viewport'ом.
  useEffect(() => {
    window.scrollTo(0, 0);
    const osViewport = document.querySelector('[data-overlayscrollbars-viewport]');
    if (osViewport instanceof HTMLElement) osViewport.scrollTop = 0;
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [location.pathname]);

  // Тень и блюр при скролле
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0a0a]">
      {/* Десктопная верхняя навигация */}
      <header
        className={`hidden lg:block fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
          scrolled
            ? "bg-[#0a0a0a]/80 backdrop-blur-xl border-b border-white/10 shadow-lg shadow-black/30"
            : "bg-[#0a0a0a]/60 backdrop-blur-md border-b border-white/5"
        }`}
      >
        <div className="max-w-[1600px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Лого */}
          <h1
            onClick={() => navigate("/home")}
            className="font-display italic text-2xl font-bold bg-gradient-to-r from-emerald-300 via-teal-400 to-cyan-400 bg-clip-text text-transparent cursor-pointer hover:opacity-80 transition-opacity shrink-0 drop-shadow-[0_0_12px_rgba(52,211,153,0.35)] pr-1.5 leading-tight"
          >
            Attentio
          </h1>

          {/* Центральная навигация (по умолчанию раскрыта, на узком десктопе сворачивается в гамбургер) */}
          {!menuOpen && (
            <nav className="flex-1 flex items-center justify-center gap-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === "/home"}
                  className={({ isActive }) =>
                    `group relative flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                      isActive
                        ? "text-white"
                        : "text-gray-400 hover:text-white"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span className="absolute inset-0 rounded-lg bg-gradient-to-r from-emerald-500/20 to-teal-500/20 border border-emerald-500/30 animate-fade-in-up" />
                      )}
                      <span className="absolute inset-x-4 -bottom-0.5 h-px bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                      <item.icon className={`relative w-4 h-4 transition-transform duration-200 group-hover:scale-110 ${isActive ? "text-emerald-300" : ""}`} />
                      <span className="relative">{item.label}</span>
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          )}

          {/* Тоггл меню (сворачивает навигацию в гамбургер) */}
          <button
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Toggle menu"
            className="shrink-0 w-10 h-10 rounded-lg flex items-center justify-center text-gray-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Раскрывающееся меню (по тогглу) */}
        <div
          className={`overflow-hidden transition-[max-height,opacity] duration-300 ease-out ${
            menuOpen ? "max-h-96 opacity-100" : "max-h-0 opacity-0"
          }`}
        >
          <div className="max-w-[1600px] mx-auto px-6 pb-4">
            <nav className="grid grid-cols-5 gap-2">
              {navItems.map((item, i) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === "/home"}
                  style={{ animationDelay: menuOpen ? `${i * 50}ms` : "0ms" }}
                  className={({ isActive }) =>
                    `flex flex-col items-center justify-center gap-2 py-4 rounded-xl transition-all duration-200 animate-fade-in-up ${
                      isActive
                        ? "bg-gradient-to-br from-emerald-500/20 to-teal-500/10 border border-emerald-500/30 text-emerald-300"
                        : "bg-white/[0.02] border border-white/5 text-gray-400 hover:bg-white/5 hover:text-white hover:border-white/10"
                    }`
                  }
                >
                  <item.icon className="w-5 h-5" />
                  <span className="text-xs font-medium">{item.label}</span>
                </NavLink>
              ))}
            </nav>
          </div>
        </div>
      </header>

      {/* Основной контент */}
      <main className="pt-0 lg:pt-16 pb-20 lg:pb-8">
        <div className="max-w-[1400px] mx-auto animate-fade-in-up">
          <Outlet />
        </div>
      </main>

      {/* Мобильная нижняя навигация (без изменений) */}
      <NavigationBar />
    </div>
  );
}
