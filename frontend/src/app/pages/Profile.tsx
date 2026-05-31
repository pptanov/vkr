import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import {
  Settings,
  Globe,
  Edit,
  LogOut,
  Loader2,
  X,
  Check,
  Upload,
  ChevronRight,
} from "lucide-react";
import { ImageWithFallback } from "../components/fallback/ImageWithFallback";
import { unsplash_tool } from "../utils/unsplash";
import { useAuth } from "../contexts/AuthContext";
import { useDropzone } from "../hooks/useDropzone";
import { Dialog } from "../components/Dialog";
import { usePageLoading } from "../components/TopProgress";
import { Globe as GlobeIcon, Edit as EditIcon, Image as ImageIcon } from "lucide-react";
import { t, setLanguage as setAppLanguage, getLanguage } from "../i18n";
import api from "../services/api";

type SettingsPanel = null | "language" | "edit-profile" | "upload-avatar" | "upload-cover";

export function Profile() {
  const navigate = useNavigate();
  const { user, logout, updateUser, refreshProfile } = useAuth();
  const [avatarUrl, setAvatarUrl] = useState<string>("");
  const [coverUrl, setCoverUrl] = useState<string>("");
  // Загрузилась ли картинка обложки (не URL - а реально подсосалась с сервера).
  // До этого момента под обложкой показываем нейтральный тёмный фон.
  const [coverLoaded, setCoverLoaded] = useState(false);
  const loader = usePageLoading();
  const [loggingOut, setLoggingOut] = useState(false);
  const [activePanel, setActivePanel] = useState<SettingsPanel>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [, forceUpdate] = useState(0);

  // Состояние формы редактирования профиля
  const [editName, setEditName] = useState("");
  const [editBio, setEditBio] = useState("");

  // Состояние загрузки файла
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string>("");
  const [uploading, setUploading] = useState(false);

  // Состояние настроек
  const [language, setLanguage] = useState(getLanguage());

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout();
    navigate("/");
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2000);
  };

  useEffect(() => {
    async function loadImages() {
      if (user?.avatar) {
        setAvatarUrl(user.avatar);
      } else {
        const avatar = await unsplash_tool("portrait person profile");
        setAvatarUrl(avatar);
      }
      if (user?.cover_image) {
        setCoverUrl(user.cover_image);
      } else {
        const cover = await unsplash_tool("abstract gradient purple");
        setCoverUrl(cover);
      }
    }
    loadImages();
  }, [user]);

  // Пока обложка не загрузилась - крутим верхний прогресс-бар. Снимаем
  // загрузку, когда onLoad пришёл (или после короткого тайм-аута, чтобы
  // бар точно не висел вечно при сетевых проблемах).
  useEffect(() => {
    if (!coverUrl || coverLoaded) return;
    loader.start();
    const t = window.setTimeout(() => {
      // Защита: если 5с обложка не пришла - снимаем бар. Сама картинка дойдёт
      // когда дойдёт, под ней будет нейтральный тёмный фон.
      setCoverLoaded(true);
    }, 5000);
    return () => {
      window.clearTimeout(t);
      loader.done();
    };
  }, [coverUrl, coverLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (user) {
      setLanguage(user.language || getLanguage());
    }
  }, [user]);

  const openEditProfile = () => {
    setEditName(user?.display_name || "");
    setEditBio(user?.bio || "");
    setActivePanel("edit-profile");
  };

  const saveProfile = async () => {
    setSaving(true);
    try {
      await updateUser({ display_name: editName, bio: editBio });
      setActivePanel(null);
      showToast(t("profile.saved"));
    } catch {
      showToast(t("profile.error"));
    } finally {
      setSaving(false);
    }
  };

  const openUploadPanel = (kind: "upload-avatar" | "upload-cover") => {
    setSelectedFile(null);
    setFilePreview("");
    setActivePanel(kind);
  };

  const acceptFile = (file: File) => {
    setSelectedFile(file);
    setFilePreview(URL.createObjectURL(file));
  };

  const onFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) acceptFile(file);
  };

  const { dragging: avatarDragging, handlers: avatarDropHandlers } = useDropzone({
    accept: "image",
    onFiles: (files) => acceptFile(files[0]),
  });

  const uploadFile = async () => {
    if (!selectedFile) return;
    const kind = activePanel === "upload-avatar" ? "avatar" : "cover";
    setUploading(true);
    try {
      const form = new FormData();
      form.append("kind", kind);
      form.append("file", selectedFile);
      await api.post("/profile/upload-image/", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      await refreshProfile();
      setActivePanel(null);
      showToast(t("profile.saved"));
    } catch {
      showToast(t("profile.error"));
    } finally {
      setUploading(false);
    }
  };

  const saveLanguageSetting = async () => {
    setSaving(true);
    try {
      setAppLanguage(language);
      await updateUser({ language } as any);
      forceUpdate((n) => n + 1); // ререндер с новым языком
      setActivePanel(null);
      showToast(t("profile.langSaved"));
    } catch {
      showToast(t("profile.error"));
    } finally {
      setSaving(false);
    }
  };

  const displayName = user?.display_name || user?.username || "Пользователь";
  const username = user?.username ? `@${user.username}` : "";
  const bio = user?.bio || t("profile.noBio");

  const settingItems = [
    { icon: Globe, label: t("profile.language"), description: language === "ru" ? "Русский" : "English", panel: "language" as SettingsPanel },
  ];

  const chevron = (
    <svg className="w-5 h-5 text-gray-400 group-hover:text-white transition-colors flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
    </svg>
  );

  return (
    <div className="min-h-screen pb-8">
      {/* Тост */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-green-500/90 text-white px-4 py-2 rounded-lg shadow-lg flex items-center gap-2">
          <Check className="w-4 h-4" /> {toast}
        </div>
      )}

      {/* Обложка. Подложка нейтрально-тёмная, не зелёный градиент - иначе
          до загрузки картинки светится бросающимся в глаза зелёным. */}
      <div className="relative h-48 sm:h-64 rounded-t-2xl overflow-hidden bg-white/[0.04]">
        {coverUrl && (
          <ImageWithFallback
            src={coverUrl}
            alt="Cover"
            onLoad={() => setCoverLoaded(true)}
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              coverLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0a] to-transparent" />
        <button
          onClick={() => openUploadPanel("upload-cover")}
          className="absolute top-3 right-3 sm:right-6 bg-black/40 backdrop-blur-sm text-white w-9 h-9 rounded-full flex items-center justify-center hover:bg-black/60 transition-colors"
          aria-label={t("profile.editCover")}
        >
          <Edit className="w-4 h-4" />
        </button>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Информация профиля - центр, минимализм */}
        <div className="relative -mt-20 mb-8 flex flex-col items-center text-center">
          {/* Аватар сам по себе - кнопка: клик открывает диалог загрузки,
              hover слегка затемняет круг. Никаких отдельных edit-кнопок. */}
          <button
            type="button"
            onClick={() => openUploadPanel("upload-avatar")}
            aria-label={t("profile.changeAvatar")}
            title={t("profile.changeAvatar")}
            className="group relative w-32 h-32 rounded-full ring-4 ring-[#0a0a0a] overflow-hidden cursor-pointer"
          >
            {avatarUrl && (
              <ImageWithFallback
                src={avatarUrl}
                alt="Profile"
                className="w-full h-full object-cover transition-opacity group-hover:opacity-70"
              />
            )}
            {/* Лёгкий оверлей затемнения поверх - даёт стабильный hover-эффект
                даже когда картинка не загрузилась. */}
            <span className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors" />
          </button>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-4">{displayName}</h1>
          {/* Хэндл + круглая кнопка-карандаш справа от него - без текста, в
              стилистике других флоат-кнопок страницы (cover/avatar edit). */}
          <div className="mt-0.5 inline-flex items-center gap-2">
            <p className="text-sm text-gray-500">{username}</p>
            <button
              onClick={openEditProfile}
              className="w-8 h-8 rounded-full bg-white/10 backdrop-blur-md border border-white/15 hover:bg-white/20 hover:border-white/25 transition-colors flex items-center justify-center"
              aria-label={t("profile.editProfile")}
              title={t("profile.editProfile")}
            >
              <Edit className="w-3.5 h-3.5 text-white" />
            </button>
          </div>
          {user?.bio && (
            <p className="text-base text-gray-300 max-w-2xl mt-4 leading-relaxed">{bio}</p>
          )}
        </div>

        {/* Тонкий разделитель */}
        <div className="h-px bg-white/5 my-8" />

        {/* Настройки.
            ширина плашек адаптивна по содержимому контейнера,
            расстояние от текста до стрелочки px-5, чтобы визуально было симметрично с иконкой. */}
        <div className="flex flex-col items-center gap-2.5">
          <h2 className="flex items-center justify-center gap-2 text-lg font-semibold text-white mb-4">
            <Settings className="w-5 h-5 text-emerald-400" />
            {t("profile.settings")}
          </h2>
          {settingItems.map((setting) => (
            <button
              key={setting.label}
              onClick={() => setActivePanel(setting.panel)}
              className="bg-transparent rounded-xl px-5 py-4 border-2 border-dashed border-white/10 hover:border-solid hover:bg-emerald-500/5 hover:border-emerald-400/60 transition-colors text-left group inline-flex items-center gap-5"
            >
              <div className="w-11 h-11 rounded-xl bg-emerald-500/10 ring-1 ring-emerald-500/20 flex items-center justify-center flex-shrink-0 group-hover:bg-emerald-500/20 transition-colors">
                <setting.icon className="w-5 h-5 text-emerald-300" />
              </div>
              <div className="min-w-0">
                <h3 className="text-white text-base font-medium leading-tight mb-0.5">{setting.label}</h3>
                <p className="text-sm text-gray-500 truncate">{setting.description}</p>
              </div>
              <ChevronRight className="w-5 h-5 text-gray-500 group-hover:text-white group-hover:translate-x-0.5 transition-all flex-shrink-0" />
            </button>
          ))}
          <button
            className="bg-transparent rounded-xl px-5 py-4 border-2 border-dashed border-white/10 hover:border-solid hover:bg-red-500/5 hover:border-red-400/60 transition-colors text-left group inline-flex items-center gap-5"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            <div className="w-11 h-11 rounded-xl bg-red-500/10 ring-1 ring-red-500/20 flex items-center justify-center flex-shrink-0 group-hover:bg-red-500/20 transition-colors">
              {loggingOut ? <Loader2 className="w-5 h-5 text-red-300 animate-spin" /> : <LogOut className="w-5 h-5 text-red-300" />}
            </div>
            <h3 className="text-white text-base font-medium leading-tight">{t("profile.logout")}</h3>
            <ChevronRight className="w-5 h-5 text-gray-500 group-hover:text-red-300 group-hover:translate-x-0.5 transition-all flex-shrink-0" />
          </button>
        </div>
      </div>

      {/* Едит профиля */}
      <Dialog
        open={activePanel === "edit-profile"}
        onClose={() => setActivePanel(null)}
        title={t("profile.editProfile")}
        icon={<span className="inline-flex w-9 h-9 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/20 items-center justify-center"><EditIcon className="w-4 h-4 text-emerald-300" /></span>}
        footer={(
          <button
            type="button"
            onClick={saveProfile}
            disabled={saving}
            className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white px-5 py-2 rounded-lg font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            {t("profile.save")}
          </button>
        )}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-gray-400 mb-1">{t("profile.name")}</label>
            <input value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors" />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-1">{t("profile.aboutMe")}</label>
            <textarea value={editBio} onChange={(e) => setEditBio(e.target.value)} rows={3} className="w-full bg-transparent border-2 border-dashed border-white/10 rounded-lg px-4 py-2.5 text-white focus:outline-none focus:border-solid focus:border-emerald-500/60 focus:bg-emerald-500/5 transition-colors resize-none" />
          </div>
        </div>
      </Dialog>

      {/* Загрузка аватара / обложки */}
      <Dialog
        open={activePanel === "upload-avatar" || activePanel === "upload-cover"}
        onClose={() => setActivePanel(null)}
        title={activePanel === "upload-avatar" ? t("profile.changeAvatar") : t("profile.changeCover")}
        icon={<span className="inline-flex w-9 h-9 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/20 items-center justify-center"><ImageIcon className="w-4 h-4 text-emerald-300" /></span>}
        footer={selectedFile ? (
          <button
            type="button"
            onClick={uploadFile}
            disabled={uploading}
            className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white px-5 py-2 rounded-lg font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            {uploading ? t("profile.uploading") : t("profile.upload")}
          </button>
        ) : null}
      >
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={onFileSelected} />
        {filePreview ? (
          <div className="relative">
            <img
              src={filePreview}
              alt="Preview"
              className={`w-full object-cover rounded-lg ${activePanel === "upload-avatar" ? "aspect-square max-w-[200px] mx-auto rounded-full" : "aspect-video"}`}
            />
            <button
              type="button"
              onClick={() => { setSelectedFile(null); setFilePreview(""); }}
              className="absolute top-2 right-2 bg-black/60 rounded-full p-1 text-white hover:bg-black/80"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            {...avatarDropHandlers}
            className={`w-full border-2 border-dashed rounded-lg p-12 flex flex-col items-center gap-3 transition-all ${
              avatarDragging
                ? "border-emerald-500 bg-emerald-500/10 scale-[1.01]"
                : "border-white/20 hover:border-emerald-500/50"
            }`}
          >
            <Upload className={`w-10 h-10 transition-colors ${avatarDragging ? "text-emerald-300" : "text-gray-400"}`} />
            <span className={avatarDragging ? "text-emerald-300" : "text-gray-400"}>{t("profile.chooseFile")}</span>
          </button>
        )}
      </Dialog>

      {/* Язык */}
      <Dialog
        open={activePanel === "language"}
        onClose={() => setActivePanel(null)}
        title={t("profile.language")}
        icon={<span className="inline-flex w-9 h-9 rounded-xl bg-emerald-500/15 ring-1 ring-emerald-500/20 items-center justify-center"><GlobeIcon className="w-4 h-4 text-emerald-300" /></span>}
        footer={(
          <button
            type="button"
            onClick={saveLanguageSetting}
            disabled={saving}
            className="bg-gradient-to-r from-emerald-500 to-teal-500 text-white px-5 py-2 rounded-lg font-medium hover:opacity-90 transition-opacity disabled:opacity-50 flex items-center gap-2"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {t("profile.save")}
          </button>
        )}
      >
        <div className="space-y-2">
          {[
            { label: "Русский", value: "ru" },
            { label: "English", value: "en" },
          ].map((item) => (
            <button
              type="button"
              key={item.value}
              onClick={() => setLanguage(item.value)}
              className={`w-full flex items-center justify-between p-4 rounded-lg border-2 border-dashed transition-colors ${
                language === item.value
                  ? "border-solid border-emerald-500 bg-emerald-500/10"
                  : "border-white/10 hover:border-emerald-400/50 hover:bg-emerald-500/5"
              }`}
            >
              <span className="text-white">{item.label}</span>
              {language === item.value && <Check className="w-5 h-5 text-emerald-400" />}
            </button>
          ))}
        </div>
      </Dialog>
    </div>
  );
}
