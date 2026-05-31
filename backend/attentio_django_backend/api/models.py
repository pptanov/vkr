import secrets
import string

from django.contrib.auth.models import AbstractUser
from django.contrib.contenttypes.fields import GenericForeignKey
from django.contrib.contenttypes.models import ContentType
from django.db import models
from django.db.models.signals import pre_delete
from django.dispatch import receiver
from django.conf import settings


# Публичный непрозрачный идентификатор (11 символов, base62 - как у YouTube/Instagram)
_PUBLIC_ID_ALPHABET = string.ascii_letters + string.digits + '-_'


def gen_public_id(length: int = 11) -> str:
    """Короткий URL-safe id, 11 символов ~ 65 бит энтропии."""
    return ''.join(secrets.choice(_PUBLIC_ID_ALPHABET) for _ in range(length))


class User(AbstractUser):
    email = models.EmailField(unique=True)
    display_name = models.CharField(max_length=150, blank=True)
    # Храним как путь в object storage (например, 'profiles/avatar/1/foo.jpg'),
    # а не подписанный URL - у них истекает срок. Подписанные URL генерируются
    # на лету в сериализаторе при каждом чтении записи.
    avatar = models.CharField(max_length=500, blank=True)
    cover_image = models.CharField(max_length=500, blank=True)
    bio = models.TextField(max_length=500, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)

    # Соцсетевая статистика
    followers_count = models.PositiveIntegerField(default=0)
    following_count = models.PositiveIntegerField(default=0)

    # Настройки
    is_private = models.BooleanField(default=False)
    language = models.CharField(max_length=10, default='ru')

    # Подтверждение email - ставится в True после клика по подписанной ссылке.
    email_verified = models.BooleanField(default=False)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['username']

    class Meta:
        db_table = 'users'

    def __str__(self):
        return self.display_name or self.username


# Контент авторов

class Post(models.Model):
    """Пост автора - текст, картинки, аудио."""

    class Status(models.TextChoices):
        PUBLISHED = 'published', 'Опубликовано'
        DRAFT = 'draft', 'Черновик'

    # Непрозрачный идентификатор для URL (как у Instagram "DXNDnAOjH-5"). Числовой
    # `id` остаётся PK в БД для джоинов, а `public_id` светится в адресной строке.
    public_id = models.CharField(max_length=14, unique=True, default=gen_public_id)
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='posts',
    )
    title = models.CharField(max_length=200, blank=True)
    content = models.TextField(blank=True)
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.DRAFT,
    )

    views_count = models.PositiveIntegerField(default=0)
    likes_count = models.PositiveIntegerField(default=0)
    comments_count = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'posts'
        ordering = ['-created_at']

    def __str__(self):
        return f'Post #{self.pk} by {self.author}'


class PostImage(models.Model):
    """Изображение, прикреплённое к посту."""
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name='images')
    image = models.ImageField(upload_to='posts/images/%Y/%m/')

    class Meta:
        db_table = 'post_images'


class PostAudio(models.Model):
    """Аудиофайл, прикреплённый к посту."""
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name='audios')
    audio = models.FileField(upload_to='posts/audio/%Y/%m/')
    original_name = models.CharField(max_length=255, blank=True)

    class Meta:
        db_table = 'post_audios'


class Video(models.Model):
    """Видео автора - как на YouTube."""

    class Status(models.TextChoices):
        PUBLISHED = 'published', 'Опубликовано'
        DRAFT = 'draft', 'Черновик'

    class Visibility(models.TextChoices):
        PUBLIC = 'public', 'Публичное'
        UNLISTED = 'unlisted', 'По ссылке'
        PRIVATE = 'private', 'Приватное'

    class ProcessingStatus(models.TextChoices):
        PENDING = 'pending', 'В очереди'
        PROCESSING = 'processing', 'Обработка'
        COMPLETED = 'completed', 'Готово'
        FAILED = 'failed', 'Ошибка'

    # Непрозрачный идентификатор для URL (см. Post.public_id).
    public_id = models.CharField(max_length=14, unique=True, default=gen_public_id)
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='videos',
    )
    title = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    video_file = models.FileField(upload_to='videos/files/%Y/%m/')
    thumbnail = models.ImageField(upload_to='videos/thumbnails/%Y/%m/', blank=True)
    # Длительность в секундах - int даёт возможность фильтровать по диапазону (WHERE duration > 60).
    duration = models.PositiveIntegerField(default=0)

    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.DRAFT,
    )
    visibility = models.CharField(
        max_length=10,
        choices=Visibility.choices,
        default=Visibility.PUBLIC,
    )

    # Статус асинхронного pipeline обработки (Celery)
    processing_status = models.CharField(
        max_length=12,
        choices=ProcessingStatus.choices,
        default=ProcessingStatus.PENDING,
    )
    processing_error = models.TextField(blank=True)

    views_count = models.PositiveIntegerField(default=0)
    likes_count = models.PositiveIntegerField(default=0)
    comments_count = models.PositiveIntegerField(default=0)
    dopamine_index = models.PositiveSmallIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'videos'
        ordering = ['-created_at']

    def __str__(self):
        return self.title


class VideoTag(models.Model):
    """Тег видео."""
    video = models.ForeignKey(Video, on_delete=models.CASCADE, related_name='tags')
    name = models.CharField(max_length=50)

    class Meta:
        db_table = 'video_tags'
        unique_together = ('video', 'name')

    def __str__(self):
        return self.name


# Взаимодействия: комментарии, лайки, сохранения


class ContentComment(models.Model):
    """Комментарий к посту или видео (generic)."""
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='content_comments',
    )
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey('content_type', 'object_id')
    text = models.TextField(max_length=2000)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'content_comments'
        ordering = ['created_at']
        indexes = [
            models.Index(fields=['content_type', 'object_id', 'created_at']),
        ]

    def __str__(self):
        return f'Comment #{self.pk} by {self.author_id}'


class ContentLike(models.Model):
    """Лайк поста или видео (один пользователь - одна запись на объект)."""
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='content_likes',
    )
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey('content_type', 'object_id')

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'content_likes'
        unique_together = [('user', 'content_type', 'object_id')]
        indexes = [
            models.Index(fields=['user', 'created_at']),
        ]


class SavedContent(models.Model):
    """Сохранённый пост или видео в библиотеке пользователя."""
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='saved_contents',
    )
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey('content_type', 'object_id')

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'saved_contents'
        unique_together = [('user', 'content_type', 'object_id')]
        indexes = [
            models.Index(fields=['user', 'created_at']),
        ]


class Playlist(models.Model):
    """Пользовательский плейлист - именованная коллекция контента."""
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='playlists',
    )
    name = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'playlists'
        unique_together = [('user', 'name')]
        ordering = ['-created_at']

    def __str__(self):
        return f'Playlist({self.name}) by {self.user_id}'


class PlaylistItem(models.Model):
    """Элемент плейлиста - пост или видео.

    Порядок задаётся через `position` (fractional indexing): чтобы переставить
    элемент между двумя соседями, достаточно обновить ОДНУ строку - новое
    значение берётся как среднее (a+b)/2 от позиций соседей. Это «щадящий»
    подход - никакой массовой перенумерации при каждом drag.
    """
    playlist = models.ForeignKey(
        Playlist, on_delete=models.CASCADE, related_name='items',
    )
    content_type = models.ForeignKey(ContentType, on_delete=models.CASCADE)
    object_id = models.PositiveIntegerField()
    content_object = GenericForeignKey('content_type', 'object_id')
    added_at = models.DateTimeField(auto_now_add=True)
    position = models.FloatField(default=0.0, db_index=True)

    class Meta:
        db_table = 'playlist_items'
        unique_together = [('playlist', 'content_type', 'object_id')]
        # Сначала по position (drag-and-drop), затем -added_at как стабильный
        # тай-брейкер для записей с одинаковой position (миграция, новые элементы).
        ordering = ['position', '-added_at']
        indexes = [
            models.Index(fields=['playlist', 'position']),
        ]


class Follow(models.Model):
    """Подписка пользователя на автора (как подписка на YouTube)."""
    follower = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='following_set',
    )
    followee = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='followers_set',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'follows'
        unique_together = [('follower', 'followee')]
        indexes = [
            models.Index(fields=['follower', 'created_at']),
            models.Index(fields=['followee', 'created_at']),
        ]


def _purge_engagement_for(model_cls, object_id: int):
    ct = ContentType.objects.get_for_model(model_cls)
    ContentComment.objects.filter(content_type=ct, object_id=object_id).delete()
    ContentLike.objects.filter(content_type=ct, object_id=object_id).delete()
    SavedContent.objects.filter(content_type=ct, object_id=object_id).delete()
    PlaylistItem.objects.filter(content_type=ct, object_id=object_id).delete()


@receiver(pre_delete, sender=Post)
def _purge_post_engagement(sender, instance, **kwargs):
    _purge_engagement_for(Post, instance.pk)


@receiver(pre_delete, sender=Video)
def _purge_video_engagement(sender, instance, **kwargs):
    _purge_engagement_for(Video, instance.pk)
