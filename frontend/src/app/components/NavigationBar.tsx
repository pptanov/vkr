import { NavLink } from "react-router";
import { Home, Users, Library, UserCircle, Clapperboard } from "lucide-react";
import { t } from "../i18n";

/**
 * Мобильная нижняя навигация (на lg скрыта).
 * Десктопная навигация - в <Layout/> (верхний бар).
 */
export function NavigationBar() {
  const navItems = [
    { path: "/home", icon: Home, label: t("nav.home") },
    { path: "/home/studio", icon: Clapperboard, label: t("nav.studio") },
    { path: "/home/subscriptions", icon: Users, label: t("nav.subscriptions") },
    { path: "/home/library", icon: Library, label: t("nav.library") },
    { path: "/home/profile", icon: UserCircle, label: t("nav.profile") },
  ];

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-[#0a0a0a]/90 backdrop-blur-xl border-t border-white/10">
      <div className="flex items-center justify-around h-16 px-2 max-w-lg mx-auto">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === "/home"}
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-1 px-3 py-2 rounded-lg transition-all duration-200 ${
                isActive ? "text-emerald-300" : "text-gray-500 hover:text-gray-200"
              }`
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute -top-0.5 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-gradient-to-r from-emerald-300 to-teal-400" />
                )}
                <item.icon
                  className={`w-5 h-5 transition-transform duration-200 ${
                    isActive ? "scale-110" : ""
                  }`}
                />
                <span className="text-[10px] font-medium">{item.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
