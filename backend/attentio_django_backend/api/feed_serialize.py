"""Сборка элементов ленты (пост / видео) в единый dict для FeedItemSerializer."""

from .serializers import _resolve_media_url


def post_to_feed_dict(post):
    return {
        'id': post.id,
        'public_id': post.public_id,
        'type': 'post',
        # Если автор задал title - отдаём его. Иначе fallback на первые 80 символов content,
        # как раньше - чтобы старые посты без title в ленте оставались осмысленными.
        'title': post.title or ((post.content[:80] + '…') if len(post.content) > 80 else post.content),
        'content': post.content,
        'author_id': post.author_id,
        'author_name': post.author.display_name or post.author.username,
        'author_username': post.author.username,
        'author_avatar': _resolve_media_url(post.author.avatar),
        'thumbnail': '',
        'images': [img.image.url for img in post.images.all()],
        'tags': [],
        'status': post.status,
        'visibility': 'public',
        'views_count': post.views_count,
        'likes_count': post.likes_count,
        'comments_count': post.comments_count,
        'dopamine_index': 0,
        'processing_status': 'completed',
        'duration': 0,
        'created_at': post.created_at,
    }


def video_to_feed_dict(video):
    return {
        'id': video.id,
        'public_id': video.public_id,
        'type': 'video',
        'title': video.title,
        'content': video.description,
        'author_id': video.author_id,
        'author_name': video.author.display_name or video.author.username,
        'author_username': video.author.username,
        'author_avatar': _resolve_media_url(video.author.avatar),
        'thumbnail': video.thumbnail.url if video.thumbnail else '',
        'images': [],
        'tags': [t.name for t in video.tags.all()],
        'status': video.status,
        'visibility': video.visibility,
        'views_count': video.views_count,
        'likes_count': video.likes_count,
        'comments_count': video.comments_count,
        'dopamine_index': video.dopamine_index,
        'processing_status': video.processing_status,
        'duration': video.duration or 0,
        'created_at': video.created_at,
    }
