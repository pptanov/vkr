import api from './api';

// Типы

export interface FeedItem {
  id: number;
  type: 'post' | 'video';
  title: string;
  content: string;
  author_id: number;
  author_name: string;
  author_username: string;
  author_avatar: string;
  thumbnail: string;
  images: string[];
  tags: string[];
  status: 'published' | 'draft';
  visibility: string;
  views_count: number;
  likes_count: number;
  comments_count: number;
  dopamine_index: number;
  processing_status?: 'pending' | 'processing' | 'completed' | 'failed';
  duration?: number;      // секунды
  public_id?: string;     // непрозрачный id для URL (в стиле YouTube/Instagram)
  created_at: string;
}

export interface PostDetail {
  id: number;
  public_id?: string;
  author: number;
  author_name: string;
  author_username: string;
  author_avatar: string;
  title: string;
  content: string;
  status: string;
  images: { id: number; image: string }[];
  audios: { id: number; audio: string; original_name: string }[];
  views_count: number;
  likes_count: number;
  comments_count: number;
  liked_by_me?: boolean;
  saved_by_me?: boolean;
  created_at: string;
  updated_at: string;
}

export interface VideoDetail {
  id: number;
  public_id?: string;
  author: number;
  author_name: string;
  author_username: string;
  author_avatar: string;
  title: string;
  description: string;
  video_file: string;
  thumbnail: string;
  duration: number;
  status: string;
  visibility: string;
  tags: { id: number; name: string }[];
  views_count: number;
  likes_count: number;
  comments_count: number;
  dopamine_index?: number;
  processing_status?: 'pending' | 'processing' | 'completed' | 'failed';
  processing_error?: string;
  liked_by_me?: boolean;
  saved_by_me?: boolean;
  created_at: string;
  updated_at: string;
}

// API-вызовы

export const studioService = {
  // Студия (все мои материалы)
  async getMyContent(cursor?: string): Promise<{ results: FeedItem[]; next_cursor: string | null }> {
    const params: Record<string, string> = {};
    if (cursor) params.cursor = cursor;
    const { data } = await api.get('/studio/content/', { params });
    if (Array.isArray(data)) return { results: data, next_cursor: null };
    return data;
  },

  // Посты
  async createPost(payload: {
    title: string;
    content: string;
    status: 'published' | 'draft';
    images: File[];
    audios: File[];
    audioNames: string[];
  }): Promise<PostDetail> {
    const form = new FormData();
    form.append('title', payload.title);
    form.append('content', payload.content);
    form.append('status', payload.status);
    payload.images.forEach((f) => form.append('uploaded_images', f));
    payload.audios.forEach((f) => form.append('uploaded_audios', f));
    payload.audioNames.forEach((n) => form.append('audio_names', n));

    const { data } = await api.post('/posts/create/', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  async getPost(id: number | string): Promise<PostDetail> {
    const { data } = await api.get(`/posts/${id}/`);
    return data;
  },

  async updatePost(
    id: number | string,
    payload: { title?: string; content?: string; status?: string },
  ): Promise<PostDetail> {
    const form = new FormData();
    if (payload.title !== undefined) form.append('title', payload.title);
    if (payload.content !== undefined) form.append('content', payload.content);
    if (payload.status !== undefined) form.append('status', payload.status);
    const { data } = await api.patch(`/posts/${id}/update/`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  async deletePost(id: number | string): Promise<void> {
    await api.delete(`/posts/${id}/delete/`);
  },

  // Видео
  async createVideo(
    payload: {
      title: string;
      description: string;
      status: 'published' | 'draft';
      visibility: string;
      videoFile: File;
      thumbnail?: File;
      tags: string[];
    },
    onProgress?: (percent: number) => void,
  ): Promise<VideoDetail> {
    const form = new FormData();
    form.append('title', payload.title);
    form.append('description', payload.description);
    form.append('status', payload.status);
    form.append('visibility', payload.visibility);
    form.append('video_file', payload.videoFile);
    if (payload.thumbnail) {
      form.append('thumbnail', payload.thumbnail);
    }
    payload.tags.forEach((t) => form.append('tag_names', t));

    const { data } = await api.post('/videos/create/', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 600000,
      onUploadProgress: (e) => {
        if (onProgress && e.total) {
          onProgress(Math.round((e.loaded * 100) / e.total));
        }
      },
    });
    return data;
  },

  async getVideo(id: number | string): Promise<VideoDetail> {
    const { data } = await api.get(`/videos/${id}/`);
    return data;
  },

  /** Поллинг статуса обработки видео (лёгкий эндпоинт). */
  async getVideoStatus(id: number | string): Promise<{
    processing_status: 'pending' | 'processing' | 'completed' | 'failed';
    processing_error: string;
    thumbnail: string;
    dopamine_index: number;
  }> {
    const { data } = await api.get(`/videos/${id}/status/`);
    return data;
  },

  async updateVideo(
    id: number | string,
    payload: {
      title?: string;
      description?: string;
      status?: string;
      visibility?: string;
      tags?: string[];
      thumbnail?: File;
    },
  ): Promise<VideoDetail> {
    const form = new FormData();
    if (payload.title !== undefined) form.append('title', payload.title);
    if (payload.description !== undefined) form.append('description', payload.description);
    if (payload.status !== undefined) form.append('status', payload.status);
    if (payload.visibility !== undefined) form.append('visibility', payload.visibility);
    if (payload.thumbnail) form.append('thumbnail', payload.thumbnail);
    if (payload.tags) payload.tags.forEach((t) => form.append('tag_names', t));
    const { data } = await api.patch(`/videos/${id}/update/`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  async deleteVideo(id: number | string): Promise<void> {
    await api.delete(`/videos/${id}/delete/`);
  },

  // Публичная лента
  async getPublicFeed(cursor?: string): Promise<{ results: FeedItem[]; next_cursor: string | null }> {
    const params: Record<string, string> = {};
    if (cursor) params.cursor = cursor;
    const { data } = await api.get('/feed/', { params });
    // Поддерживаем оба формата: {results, next_cursor} и старый массив
    if (Array.isArray(data)) return { results: data, next_cursor: null };
    return data;
  },

  // Подписки
  async getSubscriptionsFeed(cursor?: string): Promise<{ results: FeedItem[]; next_cursor: string | null }> {
    const params: Record<string, string> = {};
    if (cursor) params.cursor = cursor;
    const { data } = await api.get('/feed/subscriptions/', { params });
    return data;
  },

  async getFollowing(): Promise<{ results: FollowedAuthor[] }> {
    const { data } = await api.get('/me/following/');
    return data;
  },
};

export interface FollowedAuthor {
  id: number;
  username: string;
  display_name: string;
  avatar: string;
  followers_count: number;
}
