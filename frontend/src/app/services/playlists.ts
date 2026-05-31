import api from "./api";

export interface PlaylistSummary {
  id: number;
  name: string;
  created_at: string;
  updated_at: string;
  items_count: number;
  /** true/false если запросили с check_kind+check_id; иначе null */
  contains: boolean | null;
}

export interface VideoSnapshot {
  type: "video";
  id: number;
  public_id?: string;
  title: string;
  thumbnail: string;
  duration: number;
  dopamine_index: number;
}

export interface PostSnapshot {
  type: "post";
  id: number;
  public_id?: string;
  title: string;
}

export interface PlaylistItem {
  id: number;
  object_id: number;
  added_at: string;
  content_snapshot: VideoSnapshot | PostSnapshot | null;
}

export interface PlaylistDetail extends PlaylistSummary {
  items: PlaylistItem[];
}

export const playlistsService = {
  /**
   * Список плейлистов текущего пользователя.
   * Если переданы checkKind и checkId - у каждого плейлиста будет contains: bool
   * (входит ли указанный контент в плейлист).
   */
  async list(checkKind?: "video" | "post", checkId?: number): Promise<PlaylistSummary[]> {
    const params: Record<string, string> = {};
    if (checkKind && checkId != null) {
      params.check_kind = checkKind;
      params.check_id = String(checkId);
    }
    const { data } = await api.get<PlaylistSummary[]>("/playlists/", { params });
    return data;
  },

  /** Получить плейлист со всеми элементами. */
  async get(id: number): Promise<PlaylistDetail> {
    const { data } = await api.get<PlaylistDetail>(`/playlists/${id}/`);
    return data;
  },

  /** Создать плейлист с указанным именем (или вернуть существующий, если уже есть). */
  async create(name: string): Promise<PlaylistSummary> {
    const { data } = await api.post<PlaylistSummary>("/playlists/", { name });
    return data;
  },

  /** Удалить плейлист. */
  async remove(id: number): Promise<void> {
    await api.delete(`/playlists/${id}/`);
  },

  /**
   * Перестановка элемента drag-and-drop. Передаём id соседей в новом порядке:
   * `beforeId` - элемент, который окажется ПОСЛЕ нашего (сосед снизу),
   * `afterId`  - элемент, который окажется ПЕРЕД нашим (сосед сверху).
   * Достаточно передать один из них для краёв списка.
   * Бэкенд обновляет ровно одну строку (fractional indexing).
   */
  async reorderItem(
    playlistId: number,
    itemId: number,
    neighbours: { beforeId?: number | null; afterId?: number | null },
  ): Promise<void> {
    await api.post(`/playlists/${playlistId}/items/${itemId}/reorder/`, {
      before_id: neighbours.beforeId ?? null,
      after_id: neighbours.afterId ?? null,
    });
  },

  /**
   * Toggle: если контент уже в плейлисте - удаляет его; иначе добавляет.
   * Возвращает новое состояние { added: bool, items_count: number }.
   */
  async toggleItem(
    playlistId: number,
    kind: "video" | "post",
    objectId: number,
  ): Promise<{ added: boolean; items_count: number }> {
    const { data } = await api.post(`/playlists/${playlistId}/items/`, {
      kind,
      object_id: objectId,
    });
    return data;
  },
};
