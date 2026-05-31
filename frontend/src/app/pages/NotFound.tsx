import { useNavigate } from "react-router";
import { Home as HomeIcon } from "lucide-react";
import { t } from "../i18n";

export function NotFound() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4">
      <div className="text-center">
        <h1 className="text-6xl font-bold bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 bg-clip-text text-transparent mb-4">
          404
        </h1>
        <h2 className="text-2xl font-bold text-white mb-2">
          {t("notFound.title")}
        </h2>
        <p className="text-gray-400 mb-8">
          {t("notFound.text")}
        </p>
        <button
          onClick={() => navigate(-1)}
          className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white px-6 py-3 rounded-lg hover:opacity-90 transition-opacity inline-flex items-center gap-2"
        >
          <HomeIcon className="w-5 h-5" />
          {t("notFound.back")}
        </button>
      </div>
    </div>
  );
}
