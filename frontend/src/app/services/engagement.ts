import api from "./api";
import type { FeedItem } from "./studio";

export type ContentKind = "post" | "video";

export interface CommentDto {
  id: number;
  author: number;
  author_name: string;
  author_username: string;
  author_avatar: string;
  text: string;
  created_at: string;
}

function basePath(kind: ContentKind, id: number | string) {
  return kind === "post" ? `/posts/${id}` : `/videos/${id}`;
}

export const engagementService = {
  async getComments(kind: ContentKind, id: number | string): Promise<CommentDto[]> {
    const { data } = await api.get(`${basePath(kind, id)}/comments/`);
    // Совместимость: бэк отдаёт {results,next_cursor}; старые версии возвращали массив.
    if (Array.isArray(data)) return data;
    return (data as { results: CommentDto[] }).results ?? [];
  },

  async addComment(
    kind: ContentKind,
    id: number,
    text: string,
  ): Promise<{ comment: CommentDto; comments_count: number }> {
    const { data } = await api.post(`${basePath(kind, id)}/comments/`, {
      text,
    });
    return data;
  },

  async deleteComment(
    kind: ContentKind,
    contentId: number,
    commentId: number,
  ): Promise<{ comments_count: number }> {
    const { data } = await api.delete(
      `${basePath(kind, contentId)}/comments/${commentId}/`,
    );
    return data;
  },

  async toggleLike(
    kind: ContentKind,
    id: number,
  ): Promise<{ liked: boolean; likes_count: number }> {
    const { data } = await api.post(`${basePath(kind, id)}/like/`);
    return data;
  },

  async toggleSave(kind: ContentKind, id: number): Promise<{ saved: boolean }> {
    const { data } = await api.post(`${basePath(kind, id)}/save/`);
    return data;
  },

  async getLikedLibrary(cursor?: string): Promise<{ results: FeedItem[]; next_cursor: string | null }> {
    const params: Record<string, string> = {};
    if (cursor) params.cursor = cursor;
    const { data } = await api.get("/library/liked/", { params });
    if (Array.isArray(data)) return { results: data, next_cursor: null };
    return data;
  },

  async getSavedLibrary(cursor?: string): Promise<{ results: FeedItem[]; next_cursor: string | null }> {
    const params: Record<string, string> = {};
    if (cursor) params.cursor = cursor;
    const { data } = await api.get("/library/saved/", { params });
    if (Array.isArray(data)) return { results: data, next_cursor: null };
    return data;
  },

  async toggleFollow(
    authorId: number,
  ): Promise<{ following: boolean; followers_count: number }> {
    const { data } = await api.post(`/authors/${authorId}/follow/`);
    return data;
  },

  async getAuthor(
    authorId: number,
  ): Promise<{ id: number; is_following?: boolean; followers_count: number; [k: string]: unknown }> {
    const { data } = await api.get(`/authors/${authorId}/`);
    return data;
  },

  async recordView(
    kind: ContentKind,
    id: number,
  ): Promise<{ counted: boolean; views_count: number }> {
    const { data } = await api.post(`${basePath(kind, id)}/view/`);
    return data;
  },

  async getProfileStats(): Promise<{
    posts_count: number;
    videos_count: number;
    total_views: number;
    total_likes: number;
    total_comments: number;
  }> {
    const { data } = await api.get("/profile/stats/");
    return data;
  },
};
