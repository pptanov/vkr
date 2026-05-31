"""
Конфигурация Django admin для Attentio.

Решения по безопасности:
  * Чувствительные счётчики (`followers_count`, `*_count` и пр.) - read-only.
    Их атомарно ведут views/Cassandra, ручное редактирование уводит источник
    правды и одним неосторожным кликом портит статистику.
  * Метки времени и непрозрачные ID - read-only.
  * `list_select_related` везде, чтобы не было N+1 SQL на changelist.
  * Широкий поиск и фильтры, чтобы модератор быстро нашёл запись.
  * Engagement-таблицы (Like/Save/Comment) - это PostgreSQL-зеркало
    канонического хранилища в Cassandra. В админке они read-only:
    добавление или удаление здесь рассинхронит Cassandra и попортит счётчики.
"""

from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.contrib.auth import get_user_model
from django.utils.html import format_html

from .models import (
    Post, PostImage, PostAudio,
    Video, VideoTag,
    ContentComment, ContentLike, SavedContent,
    Follow,
)

User = get_user_model()


# User

@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = (
        'email', 'username', 'display_name',
        'email_verified', 'is_staff', 'is_active',
        'followers_count', 'created_at',
    )
    list_filter = (
        'email_verified', 'is_staff', 'is_active', 'is_private', 'language',
    )
    search_fields = ('email', 'username', 'display_name')
    ordering = ('-created_at',)
    readonly_fields = (
        'followers_count', 'following_count',
        'created_at', 'updated_at', 'last_login', 'date_joined',
    )

    fieldsets = BaseUserAdmin.fieldsets + (
        ('Профиль', {'fields': ('display_name', 'avatar', 'cover_image', 'bio', 'date_of_birth')}),
        ('Соцсеть',  {'fields': ('followers_count', 'following_count', 'is_private', 'language')}),
        ('Email',    {'fields': ('email_verified',)}),
        ('Метки времени', {'fields': ('created_at', 'updated_at')}),
    )


# Posts

class PostImageInline(admin.TabularInline):
    model = PostImage
    extra = 0
    readonly_fields = ('image',)


class PostAudioInline(admin.TabularInline):
    model = PostAudio
    extra = 0
    readonly_fields = ('audio', 'original_name')


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = (
        'id', 'public_id', 'author_link', 'short_content',
        'status', 'views_count', 'likes_count', 'comments_count', 'created_at',
    )
    list_filter = ('status', 'created_at')
    search_fields = ('content', 'author__email', 'author__username', 'public_id')
    ordering = ('-created_at',)
    readonly_fields = (
        'public_id', 'views_count', 'likes_count', 'comments_count',
        'created_at', 'updated_at',
    )
    list_select_related = ('author',)
    inlines = (PostImageInline, PostAudioInline)
    autocomplete_fields = ('author',)

    @admin.display(description='Автор', ordering='author__username')
    def author_link(self, obj):
        if not obj.author_id:
            return '-'
        return format_html(
            '<a href="/admin/api/user/{}/change/">{}</a>',
            obj.author_id, obj.author.username,
        )

    @admin.display(description='Контент')
    def short_content(self, obj):
        text = obj.content or ''
        return (text[:80] + '…') if len(text) > 80 else text


# Videos

class VideoTagInline(admin.TabularInline):
    model = VideoTag
    extra = 0


@admin.register(Video)
class VideoAdmin(admin.ModelAdmin):
    list_display = (
        'id', 'public_id', 'author_link', 'title',
        'status', 'visibility', 'duration',
        'views_count', 'likes_count', 'dopamine_index', 'created_at',
    )
    list_filter = ('status', 'visibility', 'processing_status', 'created_at')
    search_fields = ('title', 'description', 'author__email', 'author__username', 'public_id')
    ordering = ('-created_at',)
    readonly_fields = (
        'public_id', 'duration', 'dopamine_index', 'processing_status',
        'views_count', 'likes_count', 'comments_count',
        'created_at', 'updated_at',
    )
    list_select_related = ('author',)
    inlines = (VideoTagInline,)
    autocomplete_fields = ('author',)
    fieldsets = (
        (None,            {'fields': ('public_id', 'author', 'title', 'description')}),
        ('Файлы',         {'fields': ('video_file', 'thumbnail', 'duration')}),
        ('Публикация',    {'fields': ('status', 'visibility')}),
        ('Обработка',     {'fields': ('processing_status', 'dopamine_index')}),
        ('Счётчики',      {'fields': ('views_count', 'likes_count', 'comments_count')}),
        ('Метки времени', {'fields': ('created_at', 'updated_at')}),
    )

    @admin.display(description='Автор', ordering='author__username')
    def author_link(self, obj):
        if not obj.author_id:
            return '-'
        return format_html(
            '<a href="/admin/api/user/{}/change/">{}</a>',
            obj.author_id, obj.author.username,
        )


# Engagement (read-only зеркало Cassandra)

class _EngagementAdminBase(admin.ModelAdmin):
    """
    Engagement-строки в PostgreSQL - денормализованное зеркало канонического
    хранилища в Cassandra. Редактирование или удаление здесь рассинхронит
    Cassandra и попортит счётчики. Админка только для просмотра.
    """
    ordering = ('-created_at',)
    list_filter = ('content_type', 'created_at')

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ContentLike)
class ContentLikeAdmin(_EngagementAdminBase):
    list_display = ('id', 'user', 'content_type', 'object_id', 'created_at')
    list_select_related = ('user',)
    search_fields = ('user__email', 'user__username')


@admin.register(SavedContent)
class SavedContentAdmin(_EngagementAdminBase):
    list_display = ('id', 'user', 'content_type', 'object_id', 'created_at')
    list_select_related = ('user',)
    search_fields = ('user__email', 'user__username')


@admin.register(ContentComment)
class ContentCommentAdmin(_EngagementAdminBase):
    list_display = ('id', 'author', 'content_type', 'object_id', 'short_text', 'created_at')
    list_select_related = ('author',)
    search_fields = ('text', 'author__email', 'author__username')

    @admin.display(description='Текст')
    def short_text(self, obj):
        text = obj.text or ''
        return (text[:80] + '…') if len(text) > 80 else text


# Follow

@admin.register(Follow)
class FollowAdmin(admin.ModelAdmin):
    list_display = ('id', 'follower', 'followee', 'created_at')
    search_fields = (
        'follower__email', 'follower__username',
        'followee__email', 'followee__username',
    )
    list_filter = ('created_at',)
    ordering = ('-created_at',)
    list_select_related = ('follower', 'followee')
    autocomplete_fields = ('follower', 'followee')
    readonly_fields = ('created_at',)
