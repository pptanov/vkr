from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.contenttypes.models import ContentType

from .models import (
    Post,
    PostImage,
    PostAudio,
    Video,
    VideoTag,
    ContentComment,
    ContentLike,
    SavedContent,
    Playlist,
    PlaylistItem,
)
from . import cassandra_client as cass

User = get_user_model()


# Bulk prefetch helpers (избавляемся от N+1 в list-сериализаторах)

def _prefetch_liked_saved(request, model, object_ids):
    """
    Пакетная проверка, какие объекты текущий пользователь лайкнул/сохранил.
    Возвращает (liked_set, saved_set).
    Вызывается ОДИН раз на list-вью, а не на каждый объект.
    """
    if not request or not getattr(request.user, 'is_authenticated', False):
        return set(), set()
    ct = model.__name__.lower()
    try:
        liked = cass.bulk_check_liked(ct, object_ids, request.user.id)
    except Exception:
        liked = set()
    try:
        saved = cass.bulk_check_saved(ct, object_ids, request.user.id)
    except Exception:
        saved = set()
    return liked, saved


# Auth-сериализаторы

class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, validators=[validate_password])
    password_confirm = serializers.CharField(write_only=True)

    class Meta:
        model = User
        fields = ('email', 'username', 'display_name', 'password', 'password_confirm')

    def validate(self, attrs):
        if attrs['password'] != attrs['password_confirm']:
            raise serializers.ValidationError({'password_confirm': 'Пароли не совпадают.'})
        return attrs

    def create(self, validated_data):
        validated_data.pop('password_confirm')
        user = User.objects.create_user(
            email=validated_data['email'],
            username=validated_data['username'],
            display_name=validated_data.get('display_name', ''),
            password=validated_data['password'],
        )
        return user


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)


def _resolve_media_url(value: str) -> str:
    """
    Хранимые значения avatar/cover - это пути в object storage. На каждое чтение
    генерируем свежий подписанный URL (у подписанных истекает срок - хранить их нельзя).
    Если значение уже похоже на HTTP URL (легаси-данные) - отдаём как есть.
    """
    if not value:
        return ''
    if value.startswith(('http://', 'https://')):
        return value
    try:
        from django.core.files.storage import default_storage
        return default_storage.url(value)
    except Exception:
        return value


class UserSerializer(serializers.ModelSerializer):
    avatar = serializers.SerializerMethodField()
    cover_image = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            'id', 'email', 'username', 'display_name', 'avatar',
            'cover_image', 'bio', 'date_of_birth', 'followers_count',
            'following_count', 'is_private', 'language', 'email_verified', 'created_at',
        )
        read_only_fields = (
            'id', 'email', 'followers_count', 'following_count',
            'email_verified', 'created_at',
        )

    def get_avatar(self, obj):
        return _resolve_media_url(obj.avatar)

    def get_cover_image(self, obj):
        return _resolve_media_url(obj.cover_image)


class UserUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ('display_name', 'avatar', 'cover_image', 'bio', 'date_of_birth', 'language', 'is_private')


class ChangePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, validators=[validate_password])

    def validate_old_password(self, value):
        user = self.context['request'].user
        if not user.check_password(value):
            raise serializers.ValidationError('Неверный текущий пароль.')
        return value


# Комментарии

class CommentSerializer(serializers.ModelSerializer):
    author_name = serializers.CharField(source='author.display_name', read_only=True)
    author_username = serializers.CharField(source='author.username', read_only=True)
    author_avatar = serializers.CharField(source='author.avatar', read_only=True, allow_blank=True)

    class Meta:
        model = ContentComment
        fields = (
            'id', 'author', 'author_name', 'author_username', 'author_avatar',
            'text', 'created_at',
        )
        read_only_fields = (
            'id', 'author', 'author_name', 'author_username', 'author_avatar', 'created_at',
        )


# Посты

class PostImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = PostImage
        fields = ('id', 'image')


class PostAudioSerializer(serializers.ModelSerializer):
    class Meta:
        model = PostAudio
        fields = ('id', 'audio', 'original_name')


class PostSerializer(serializers.ModelSerializer):
    """
    Сериализатор поста для detail/list.
    liked_by_me / saved_by_me берут заранее подгруженные множества из context
    (их кладёт view), чтобы избежать N+1 запросов к Cassandra.
    """
    images = PostImageSerializer(many=True, read_only=True)
    audios = PostAudioSerializer(many=True, read_only=True)
    author_name = serializers.CharField(source='author.display_name', read_only=True)
    author_username = serializers.CharField(source='author.username', read_only=True)
    author_avatar = serializers.SerializerMethodField()
    liked_by_me = serializers.SerializerMethodField()
    saved_by_me = serializers.SerializerMethodField()

    class Meta:
        model = Post
        fields = (
            'id', 'public_id', 'author', 'author_name', 'author_username', 'author_avatar',
            'title', 'content', 'status', 'images', 'audios',
            'views_count', 'likes_count', 'comments_count',
            'liked_by_me', 'saved_by_me',
            'created_at', 'updated_at',
        )
        read_only_fields = (
            'id', 'public_id', 'author', 'author_name', 'author_username', 'author_avatar',
            'views_count', 'likes_count', 'comments_count',
            'liked_by_me', 'saved_by_me',
            'created_at', 'updated_at',
        )

    def get_author_avatar(self, obj):
        return _resolve_media_url(obj.author.avatar) if obj.author else ''

    def get_liked_by_me(self, obj):
        # Берём предзагруженное множество из context (O(1)), а не отдельный запрос на объект
        liked_set = self.context.get('_liked_post_ids')
        if liked_set is not None:
            return obj.pk in liked_set
        # Fallback для одиночных вью (detail endpoint)
        request = self.context.get('request')
        if not request or not getattr(request.user, 'is_authenticated', False):
            return False
        try:
            return cass.check_user_liked('post', obj.pk, request.user.id)
        except Exception:
            return False

    def get_saved_by_me(self, obj):
        saved_set = self.context.get('_saved_post_ids')
        if saved_set is not None:
            return obj.pk in saved_set
        request = self.context.get('request')
        if not request or not getattr(request.user, 'is_authenticated', False):
            return False
        try:
            return cass.check_user_saved('post', obj.pk, request.user.id)
        except Exception:
            return False


class PostCreateSerializer(serializers.ModelSerializer):
    # Жёсткий лимит на тело поста - 12 000 символов. Применяется и при создании,
    # и при апдейте (ниже PostCreateSerializer переиспользуется в PostUpdateSerializer).
    # Тот же лимит зеркалится на фронте - но валидация на бэке обязательна.
    content = serializers.CharField(allow_blank=True, max_length=12000, required=False)
    uploaded_images = serializers.ListField(
        child=serializers.ImageField(), write_only=True, required=False, default=[],
    )
    uploaded_audios = serializers.ListField(
        child=serializers.FileField(), write_only=True, required=False, default=[],
    )
    audio_names = serializers.ListField(
        child=serializers.CharField(), write_only=True, required=False, default=[],
    )

    class Meta:
        model = Post
        fields = ('title', 'content', 'status', 'uploaded_images', 'uploaded_audios', 'audio_names')

    def create(self, validated_data):
        from django.db import transaction

        images = validated_data.pop('uploaded_images', [])
        audios = validated_data.pop('uploaded_audios', [])
        audio_names = validated_data.pop('audio_names', [])

        # Atomic: если падает хоть одно вложение - откатываем весь пост. Без этого
        # частичное падение оставит сиротские Post-строки без контента.
        with transaction.atomic():
            post = Post.objects.create(
                author=self.context['request'].user,
                **validated_data,
            )
            for img_file in images:
                PostImage.objects.create(post=post, image=img_file)
            for idx, audio_file in enumerate(audios):
                name = audio_names[idx] if idx < len(audio_names) else audio_file.name
                PostAudio.objects.create(post=post, audio=audio_file, original_name=name)

        return post


# Видео

class VideoTagSerializer(serializers.ModelSerializer):
    class Meta:
        model = VideoTag
        fields = ('id', 'name')


class VideoSerializer(serializers.ModelSerializer):
    """
    Сериализатор видео для detail/list.
    liked_by_me / saved_by_me берут предзагруженные множества из context.
    """
    tags = VideoTagSerializer(many=True, read_only=True)
    author_name = serializers.CharField(source='author.display_name', read_only=True)
    author_username = serializers.CharField(source='author.username', read_only=True)
    author_avatar = serializers.SerializerMethodField()
    liked_by_me = serializers.SerializerMethodField()
    saved_by_me = serializers.SerializerMethodField()

    class Meta:
        model = Video
        fields = (
            'id', 'public_id', 'author', 'author_name', 'author_username', 'author_avatar',
            'title', 'description', 'video_file', 'thumbnail', 'duration',
            'status', 'visibility', 'tags',
            'processing_status', 'processing_error',
            'views_count', 'likes_count', 'comments_count',
            'dopamine_index',
            'liked_by_me', 'saved_by_me',
            'created_at', 'updated_at',
        )
        read_only_fields = (
            'id', 'public_id', 'author', 'author_name', 'author_username', 'author_avatar',
            'processing_status', 'processing_error',
            'views_count', 'likes_count', 'comments_count',
            'dopamine_index',
            'liked_by_me', 'saved_by_me',
            'created_at', 'updated_at',
        )

    def get_author_avatar(self, obj):
        return _resolve_media_url(obj.author.avatar) if obj.author else ''

    def get_liked_by_me(self, obj):
        liked_set = self.context.get('_liked_video_ids')
        if liked_set is not None:
            return obj.pk in liked_set
        request = self.context.get('request')
        if not request or not getattr(request.user, 'is_authenticated', False):
            return False
        try:
            return cass.check_user_liked('video', obj.pk, request.user.id)
        except Exception:
            return False

    def get_saved_by_me(self, obj):
        saved_set = self.context.get('_saved_video_ids')
        if saved_set is not None:
            return obj.pk in saved_set
        request = self.context.get('request')
        if not request or not getattr(request.user, 'is_authenticated', False):
            return False
        try:
            return cass.check_user_saved('video', obj.pk, request.user.id)
        except Exception:
            return False


class VideoCreateSerializer(serializers.ModelSerializer):
    tag_names = serializers.ListField(
        child=serializers.CharField(max_length=50),
        write_only=True,
        required=False,
        default=[],
    )

    class Meta:
        model = Video
        fields = (
            'title', 'description', 'video_file', 'thumbnail',
            'status', 'visibility', 'tag_names',
        )

    def create(self, validated_data):
        from django.db import transaction

        tag_names = validated_data.pop('tag_names', [])
        with transaction.atomic():
            video = Video.objects.create(
                author=self.context['request'].user,
                **validated_data,
            )
            for name in tag_names:
                name = name.strip().lower()
                if name:
                    VideoTag.objects.get_or_create(video=video, name=name)
        return video


# Лента (общий post + video)

class FeedItemSerializer(serializers.Serializer):
    """Унифицированный элемент ленты - пост или видео."""
    id = serializers.IntegerField()
    public_id = serializers.CharField(default='')
    type = serializers.CharField()  # "post" | "video"
    title = serializers.CharField()
    content = serializers.CharField(allow_blank=True)
    author_id = serializers.IntegerField()
    author_name = serializers.CharField()
    author_username = serializers.CharField()
    author_avatar = serializers.CharField(allow_blank=True)
    thumbnail = serializers.CharField(allow_blank=True)
    images = serializers.ListField(child=serializers.CharField())
    tags = serializers.ListField(child=serializers.CharField())
    status = serializers.CharField()
    visibility = serializers.CharField()
    views_count = serializers.IntegerField()
    likes_count = serializers.IntegerField()
    comments_count = serializers.IntegerField()
    dopamine_index = serializers.IntegerField(default=0)
    processing_status = serializers.CharField(default='completed')
    duration = serializers.IntegerField(default=0)
    created_at = serializers.DateTimeField()


#  Плейлисты

class PlaylistItemSerializer(serializers.ModelSerializer):
    """Элемент плейлиста с минимальным снепшотом контента для отображения."""
    content_snapshot = serializers.SerializerMethodField()

    class Meta:
        model = PlaylistItem
        fields = ('id', 'object_id', 'added_at', 'content_snapshot')

    def get_content_snapshot(self, obj):
        ct = obj.content_type
        if ct.model == 'video':
            try:
                v = Video.objects.only(
                    'id', 'public_id', 'title', 'thumbnail', 'duration', 'dopamine_index',
                ).get(pk=obj.object_id)
                return {
                    'type': 'video',
                    'id': v.id,
                    'public_id': v.public_id,
                    'title': v.title,
                    'thumbnail': _resolve_media_url(v.thumbnail.name if v.thumbnail else ''),
                    'duration': v.duration,
                    'dopamine_index': v.dopamine_index,
                }
            except Video.DoesNotExist:
                return None
        if ct.model == 'post':
            try:
                p = Post.objects.only('id', 'public_id', 'title', 'content').get(pk=obj.object_id)
                return {
                    'type': 'post',
                    'id': p.id,
                    'public_id': p.public_id,
                    'title': p.title or (p.content[:80] + '…' if len(p.content) > 80 else p.content),
                }
            except Post.DoesNotExist:
                return None
        return None


class PlaylistSerializer(serializers.ModelSerializer):
    """Плейлист со счётчиком элементов и опциональным флагом наличия объекта."""
    items_count = serializers.SerializerMethodField()
    contains = serializers.SerializerMethodField()

    class Meta:
        model = Playlist
        fields = ('id', 'name', 'created_at', 'updated_at', 'items_count', 'contains')
        read_only_fields = ('id', 'created_at', 'updated_at', 'items_count', 'contains')

    def get_items_count(self, obj):
        return obj.items.count()

    def get_contains(self, obj):
        # Если в context передали object_id и content_type - проверяем входит ли он в плейлист.
        target_oid = self.context.get('check_object_id')
        target_kind = self.context.get('check_content_kind')
        if target_oid is None or target_kind is None:
            return None
        ct = ContentType.objects.get(app_label='api', model=target_kind)
        return obj.items.filter(content_type=ct, object_id=target_oid).exists()


class PlaylistDetailSerializer(PlaylistSerializer):
    items = PlaylistItemSerializer(many=True, read_only=True)

    class Meta(PlaylistSerializer.Meta):
        fields = PlaylistSerializer.Meta.fields + ('items',)
