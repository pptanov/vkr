import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  type ReactNode,
} from "react";
import { studioService, type FeedItem } from "../services/studio";

// Тип значения контекста

interface StudioContextType {
  items: FeedItem[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;

  createPost: (payload: {
    title: string;
    content: string;
    status: "published" | "draft";
    images: File[];
    audios: File[];
    audioNames: string[];
  }) => Promise<void>;

  createVideo: (payload: {
    title: string;
    description: string;
    status: "published" | "draft";
    visibility: string;
    videoFile: File;
    thumbnail?: File;
    tags: string[];
  }, onProgress?: (percent: number) => void) => Promise<void>;

  deleteItem: (id: number, type: "post" | "video") => Promise<void>;
}

const StudioContext = createContext<StudioContextType | null>(null);

// Провайдер

export function StudioProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await studioService.getMyContent();
      setItems(resp.results);
    } catch (e: any) {
      // Не авторизован - молча игнорируем (юзер на странице логина)
      if (e?.response?.status === 401) {
        setItems([]);
      } else {
        setError("Не удалось загрузить контент");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Грузим на монтировании только если пользователь авторизован. Проверяем
  // по кешу профиля (несекретный), а не по токену - токены больше не лежат
  // в localStorage.
  useEffect(() => {
    if (localStorage.getItem("user")) {
      refresh();
    }
  }, [refresh]);

  const createPost = useCallback(
    async (payload: {
      title: string;
      content: string;
      status: "published" | "draft";
      images: File[];
      audios: File[];
      audioNames: string[];
    }) => {
      await studioService.createPost(payload);
      await refresh();
    },
    [refresh],
  );

  const createVideo = useCallback(
    async (payload: {
      title: string;
      description: string;
      status: "published" | "draft";
      visibility: string;
      videoFile: File;
      thumbnail?: File;
      tags: string[];
    }, onProgress?: (percent: number) => void) => {
      await studioService.createVideo(payload, onProgress);
      await refresh();
    },
    [refresh],
  );

  const deleteItem = useCallback(
    async (id: number, type: "post" | "video") => {
      if (type === "post") {
        await studioService.deletePost(id);
      } else {
        await studioService.deleteVideo(id);
      }
      await refresh();
    },
    [refresh],
  );

  return (
    <StudioContext.Provider
      value={{
        items,
        loading,
        error,
        refresh,
        createPost,
        createVideo,
        deleteItem,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}

// Хук

export function useStudio() {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error("useStudio must be used within a StudioProvider");
  }
  return ctx;
}
