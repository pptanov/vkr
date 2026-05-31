import logging

from django.contrib.contenttypes.models import ContentType
from django.db import transaction
from django.db.models import F, Value
from django.db.models.functions import Greatest
from django.shortcuts import get_object_or_404

from .logging_utils import client_ip
from . import emails as email_helpers

_security_log = logging.getLogger('api.security')

# Настройки куки с refresh-токеном
REFRESH_COOKIE_NAME = 'attentio_refresh'
REFRESH_COOKIE_PATH = '/api/auth/'         # отправляется только на auth-эндпоинты
REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60  # 7 дней (совпадает со сроком refresh)


def _set_refresh_cookie(response, refresh_value: str):
    from django.conf import settings as djsettings
    response.set_cookie(
        REFRESH_COOKIE_NAME,
        refresh_value,
        max_age=REFRESH_COOKIE_MAX_AGE,
        path=REFRESH_COOKIE_PATH,
        httponly=True,                      # недоступно из JavaScript (защита от XSS)
        secure=not djsettings.DEBUG,        # HTTPS-only в проде
        samesite='Lax',                     # блокирует cross-site POST (CSRF)
    )


def _clear_refresh_cookie(response):
    response.delete_cookie(REFRESH_COOKIE_NAME, path=REFRESH_COOKIE_PATH)

from rest_framework import status, generics, permissions
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView
from django.contrib.auth import authenticate, get_user_model
from drf_spectacular.utils import extend_schema, extend_schema_view, OpenApiResponse, inline_serializer
from rest_framework import serializers as drf_serializers

from .models import Post, Video, ContentComment, ContentLike, SavedContent, Follow, Playlist, PlaylistItem
from .feed_serialize import post_to_feed_dict, video_to_feed_dict
from . import cassandra_client as cass
from .pagination import FeedCursorPagination, StandardPagination
from .serializers import (
    _prefetch_liked_saved,
    _resolve_media_url,
    RegisterSerializer,
    LoginSerializer,
    UserSerializer,
    UserUpdateSerializer,
    ChangePasswordSerializer,
    PostSerializer,
    PostCreateSerializer,
    VideoSerializer,
    VideoCreateSerializer,
    FeedItemSerializer,
    CommentSerializer,
)
from .throttles import LoginRateThrottle, RegisterRateThrottle, UploadRateThrottle

User = get_user_model()


# Хелперы для документации

_TokensSchema = inline_serializer(
    name='Tokens',
    fields={
        'access': drf_serializers.CharField(),
        'refresh': drf_serializers.CharField(),
    },
)

_AuthResponseSchema = inline_serializer(
    name='AuthResponse',
    fields={
        'user': UserSerializer(),
        'tokens': _TokensSchema,
    },
)


# Хелперы

def _ct_label(model):
    """Возвращает стабильную строку content_type, например 'post' или 'video'."""
    return model.__name__.lower()


def _resolve_pk(queryset, pk):
    """
    Находит объект либо по числовому pk (легаси), либо по непрозрачному public_id
    (URL в стиле Instagram, по умолчанию). Сохраняет обратную совместимость
    с числовыми URL.
    """
    s = str(pk)
    if s.isdigit():
        return queryset.filter(pk=int(s))
    return queryset.filter(public_id=s)


def _get_by_pk_or_404(model_or_qs, pk, **extra_filters):
    qs = model_or_qs.objects.all() if hasattr(model_or_qs, 'objects') else model_or_qs
    qs = _resolve_pk(qs, pk)
    if extra_filters:
        qs = qs.filter(**extra_filters)
    obj = qs.first()
    if obj is None:
        from django.http import Http404
        raise Http404
    return obj


class PublicIdLookupMixin:
    """Mixin для generic detail-вью DRF, принимающих числовой pk ИЛИ public_id."""
    def get_object(self):
        qs = self.filter_queryset(self.get_queryset())
        return _get_by_pk_or_404(qs, self.kwargs['pk'])


# Views

@extend_schema(
    tags=['Auth'],
    summary='Регистрация нового пользователя',
    request=RegisterSerializer,
    responses={201: _AuthResponseSchema},
)
class RegisterView(generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = RegisterSerializer
    permission_classes = [permissions.AllowAny]
    throttle_classes = [RegisterRateThrottle]           # 3 регистрации в час с одного IP

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()

        _security_log.info(
            'auth.register.success',
            extra={
                'event': 'auth.register.success',
                'user_id': user.id,
                'email': user.email,
                'ip': client_ip(request),
            },
        )

        # Отправляем письмо для подтверждения.
        # токены тут НЕ выдаём - пользователь должен подтвердить адрес, прежде чем сможет войти.
        # Это закрывает тихое создание аккаунтов на чужие email-адреса.
        try:
            email_helpers.send_verification_email(user)
        except Exception as e:
            import logging
            logging.getLogger(__name__).warning('verification email failed: %s', e)

        return Response({
            'detail': 'Мы отправили письмо со ссылкой для подтверждения. Проверьте почту.',
            'email': user.email,
            'pending_verification': True,
        }, status=status.HTTP_201_CREATED)


@extend_schema(
    tags=['Auth'],
    summary='Вход в аккаунт',
    request=LoginSerializer,
    responses={
        200: _AuthResponseSchema,
        401: OpenApiResponse(description='Неверный email или пароль'),
    },
)
class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [LoginRateThrottle]               # 5 попыток в минуту с одного IP (защита от брутфорса)

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        email = serializer.validated_data['email']
        ip = client_ip(request)

        user = authenticate(
            request,
            username=email,
            password=serializer.validated_data['password'],
        )

        if user is None:
            _security_log.warning(
                'auth.login.failed',
                extra={
                    'event': 'auth.login.failed',
                    'email': email,
                    'ip': ip,
                    'user_agent': request.META.get('HTTP_USER_AGENT', '-'),
                },
            )
            return Response(
                {'detail': 'Неверный email или пароль.'},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        # Блокируем вход, пока email не подтверждён.
        # Возвращаем 403 со стабильным `code`, по которому фронт показывает "отправить ещё раз".
        if not user.email_verified:
            _security_log.info(
                'auth.login.blocked_unverified',
                extra={
                    'event': 'auth.login.blocked_unverified',
                    'user_id': user.id,
                    'email': user.email,
                    'ip': ip,
                },
            )
            return Response(
                {
                    'detail': 'Подтвердите email, чтобы войти. Проверьте вашу почту.',
                    'code': 'email_not_verified',
                    'email': user.email,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        _security_log.info(
            'auth.login.success',
            extra={
                'event': 'auth.login.success',
                'user_id': user.id,
                'email': user.email,
                'ip': ip,
            },
        )

        refresh = RefreshToken.for_user(user)
        response = Response({
            'user': UserSerializer(user).data,
            'tokens': {'access': str(refresh.access_token)},
        })
        _set_refresh_cookie(response, str(refresh))
        return response


@extend_schema(
    tags=['Auth'],
    summary='Выход из аккаунта (blacklist refresh token)',
    request=inline_serializer(
        name='LogoutRequest',
        fields={'refresh': drf_serializers.CharField()},
    ),
    responses={205: OpenApiResponse(description='Токен отозван')},
)
class CookieTokenRefreshView(TokenRefreshView):
    """
    Refresh через HttpOnly-куку.
    Копирует cookie в body до того, как с ним поработает SIMPLE_JWT, а потом
    перекладывает новый rotated refresh-токен из body обратно в куку.
    """
    permission_classes = [permissions.AllowAny]
    authentication_classes = []

    def post(self, request, *args, **kwargs):
        cookie_refresh = request.COOKIES.get(REFRESH_COOKIE_NAME)
        if cookie_refresh and not request.data.get('refresh'):
            # Мутируем request.data - DRF оборачивает его лениво.
            if hasattr(request.data, '_mutable'):
                request.data._mutable = True
            request.data['refresh'] = cookie_refresh

        # Детект повторного использования refresh-токена
        # SIMPLE_JWT ротирует и блэклистит токены. Если только что пришедшая кука
        # УЖЕ в блэклисте - значит, атакующий использовал refresh-токен ПОСЛЕ того,
        # как легитимный юзер его проротировал. Это replay-атака.
        # Реакция: убиваем все живые токены этого пользователя - пусть логинится заново.
        if cookie_refresh:
            try:
                from rest_framework_simplejwt.tokens import RefreshToken
                from rest_framework_simplejwt.token_blacklist.models import (
                    BlacklistedToken, OutstandingToken,
                )
                token = RefreshToken(cookie_refresh, verify=False)
                jti = token.get('jti')
                if jti and BlacklistedToken.objects.filter(token__jti=jti).exists():
                    user_id = token.get('user_id')
                    _security_log.warning(
                        'auth.refresh.reuse_detected',
                        extra={
                            'event': 'auth.refresh.reuse_detected',
                            'user_id': user_id,
                            'jti': jti,
                            'ip': client_ip(request),
                        },
                    )
                    # Инвалидируем ВСЕ живые refresh-токены этого пользователя.
                    for o in OutstandingToken.objects.filter(user_id=user_id):
                        BlacklistedToken.objects.get_or_create(token=o)
                    resp = Response(
                        {'detail': 'Token reuse detected. All sessions invalidated.'},
                        status=status.HTTP_401_UNAUTHORIZED,
                    )
                    _clear_refresh_cookie(resp)
                    return resp
            except Exception:
                # Если даже распарсить не смогли - падаем дальше,
                # родительский view сам корректно его отклонит.
                pass

        response = super().post(request, *args, **kwargs)

        # При успехе SIMPLE_JWT с ROTATE_REFRESH_TOKENS возвращает новый
        # refresh в body. Перекладываем его в HttpOnly-куку.
        if response.status_code == 200 and 'refresh' in response.data:
            new_refresh = response.data.pop('refresh')
            _set_refresh_cookie(response, new_refresh)
        return response


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        # Берём refresh-токен из куки (предпочтительно) или из body (легаси-клиенты).
        refresh_token = request.COOKIES.get(REFRESH_COOKIE_NAME) or request.data.get('refresh')
        try:
            if refresh_token:
                RefreshToken(refresh_token).blacklist()
        except Exception:
            pass
        _security_log.info(
            'auth.logout',
            extra={
                'event': 'auth.logout',
                'user_id': getattr(request.user, 'id', None),
                'ip': client_ip(request),
            },
        )
        response = Response(status=status.HTTP_205_RESET_CONTENT)
        _clear_refresh_cookie(response)
        return response


@extend_schema_view(
    get=extend_schema(tags=['Profile'], summary='Получить профиль текущего пользователя', responses={200: UserSerializer}),
    patch=extend_schema(tags=['Profile'], summary='Обновить профиль', request=UserUpdateSerializer, responses={200: UserSerializer}),
)
class ProfileView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        serializer = UserUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data)


class ProfileImageUploadView(APIView):
    """Загрузка аватара или обложки. Возвращает свежий подписанный URL."""
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [UploadRateThrottle]       # 10 загрузок в час на пользователя

    # Разрешённые типы изображений. Проверяем по содержимому (Pillow) И по расширению,
    # а НЕ по Content-Type от клиента - его легко подделать.
    _ALLOWED_EXT = {'.jpg', '.jpeg', '.png', '.webp', '.gif'}
    _MAX_BYTES = 10 * 1024 * 1024                  # 10 MB

    def post(self, request):
        from django.core.files.storage import default_storage
        from PIL import Image, UnidentifiedImageError
        import os

        kind = request.data.get('kind')  # 'avatar' или 'cover'
        file = request.FILES.get('file')
        if not file or kind not in ('avatar', 'cover'):
            return Response(
                {'detail': 'Требуются поля kind (avatar/cover) и file.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if file.size > self._MAX_BYTES:
            return Response(
                {'detail': f'Файл превышает {self._MAX_BYTES // (1024 * 1024)} MB.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ext = os.path.splitext(file.name)[1].lower()
        if ext not in self._ALLOWED_EXT:
            return Response(
                {'detail': f'Недопустимое расширение. Разрешены: {", ".join(sorted(self._ALLOWED_EXT))}.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Сниффим контент - Pillow откажется от не-изображений (например, .exe, переименованный в .jpg).
        try:
            file.seek(0)
            Image.open(file).verify()
            file.seek(0)
        except (UnidentifiedImageError, Exception):
            return Response(
                {'detail': 'Файл не является корректным изображением.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Храним только путь в object storage - никогда не подписанный URL,
        # у него истекает срок через час. UserSerializer заново подписывает при чтении.
        path = default_storage.save(f'profiles/{kind}/{request.user.id}/{file.name}', file)
        if kind == 'avatar':
            request.user.avatar = path
        else:
            request.user.cover_image = path
        request.user.save(update_fields=['avatar' if kind == 'avatar' else 'cover_image'])

        return Response({
            'url': default_storage.url(path),
            'user': UserSerializer(request.user).data,
        })


@extend_schema(
    tags=['Auth'],
    summary='Смена пароля',
    request=ChangePasswordSerializer,
    responses={200: OpenApiResponse(description='Пароль успешно изменён')},
)
class ChangePasswordView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data['new_password'])
        request.user.save()
        _security_log.info(
            'auth.password_changed',
            extra={
                'event': 'auth.password_changed',
                'user_id': request.user.id,
                'ip': client_ip(request),
            },
        )
        return Response({'detail': 'Пароль успешно изменён.'})


# Подтверждение email

@extend_schema(
    tags=['Auth'],
    summary='Подтверждение email по токену',
    responses={200: OpenApiResponse(description='Email подтверждён')},
)
class VerifyEmailConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [LoginRateThrottle]  # защита от брутфорса токенов

    def post(self, request):
        token = request.data.get('token', '').strip()
        if not token:
            return Response({'detail': 'Токен обязателен.'}, status=status.HTTP_400_BAD_REQUEST)
        payload = email_helpers.read_verify_token(token)
        if not payload:
            return Response({'detail': 'Ссылка недействительна или истекла.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user = User.objects.get(pk=payload['uid'], email=payload['email'])
        except (User.DoesNotExist, KeyError):
            return Response({'detail': 'Пользователь не найден.'}, status=status.HTTP_400_BAD_REQUEST)
        if not user.email_verified:
            user.email_verified = True
            user.save(update_fields=['email_verified'])
        _security_log.info(
            'auth.email.verified',
            extra={'event': 'auth.email.verified', 'user_id': user.id, 'email': user.email},
        )
        return Response({'detail': 'Email подтверждён.'})


@extend_schema(
    tags=['Auth'],
    summary='Повторная отправка письма с подтверждением',
    responses={200: OpenApiResponse(description='Письмо отправлено')},
)
class VerifyEmailRequestView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [UploadRateThrottle]  # переиспользуем "медленный" бакет - режем спам

    def post(self, request):
        if request.user.email_verified:
            return Response({'detail': 'Email уже подтверждён.'})
        try:
            email_helpers.send_verification_email(request.user)
        except Exception:
            return Response(
                {'detail': 'Не удалось отправить письмо. Попробуйте позже.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({'detail': 'Письмо с подтверждением отправлено.'})


@extend_schema(
    tags=['Auth'],
    summary='Повторная отправка письма (для анонима - по email)',
    responses={200: OpenApiResponse(description='Письмо отправлено (если аккаунт существует и не подтверждён)')},
)
class VerifyEmailResendPublicView(APIView):
    """
    Публичный аналог VerifyEmailRequestView: юзер, который не может залогиниться
    (потому что email ещё не подтверждён), должен иметь способ запросить новую
    ссылку. Всегда возвращает 200, чтобы не палить, есть ли аккаунт - как и
    PasswordResetRequestView.
    """
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [LoginRateThrottle]  # 5 в минуту с одного IP

    def post(self, request):
        email = (request.data.get('email') or '').strip().lower()
        if email:
            try:
                user = User.objects.get(email__iexact=email)
                if not user.email_verified:
                    email_helpers.send_verification_email(user)
                    _security_log.info(
                        'auth.verify_email.resent',
                        extra={
                            'event': 'auth.verify_email.resent',
                            'user_id': user.id,
                            'email': user.email,
                            'ip': client_ip(request),
                        },
                    )
            except User.DoesNotExist:
                _security_log.info(
                    'auth.verify_email.unknown_email',
                    extra={
                        'event': 'auth.verify_email.unknown_email',
                        'email': email,
                        'ip': client_ip(request),
                    },
                )
            except Exception as e:
                import logging
                logging.getLogger(__name__).warning('resend verification email failed: %s', e)
        return Response({'detail': 'Если такой email зарегистрирован и не подтверждён, мы отправили письмо.'})


# Сброс пароля

@extend_schema(
    tags=['Auth'],
    summary='Запрос ссылки для сброса пароля',
    responses={200: OpenApiResponse(description='Письмо отправлено (если аккаунт существует)')},
)
class PasswordResetRequestView(APIView):
    """
    Всегда возвращает 200, даже если email неизвестен - чтобы атакующий
    не мог перебирать существующие аккаунты по ответу.
    """
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [LoginRateThrottle]  # 5 в минуту с одного IP

    def post(self, request):
        email = (request.data.get('email') or '').strip().lower()
        if email:
            try:
                user = User.objects.get(email__iexact=email)
                email_helpers.send_password_reset_email(user)
                _security_log.info(
                    'auth.password_reset.requested',
                    extra={
                        'event': 'auth.password_reset.requested',
                        'user_id': user.id,
                        'email': user.email,
                        'ip': client_ip(request),
                    },
                )
            except User.DoesNotExist:
                _security_log.info(
                    'auth.password_reset.unknown_email',
                    extra={
                        'event': 'auth.password_reset.unknown_email',
                        'email': email,
                        'ip': client_ip(request),
                    },
                )
            except Exception as e:
                import logging
                logging.getLogger(__name__).warning('password reset email failed: %s', e)
        return Response({'detail': 'Если такой email зарегистрирован, вы получите письмо со ссылкой.'})


@extend_schema(
    tags=['Auth'],
    summary='Установка нового пароля по токену',
    responses={200: OpenApiResponse(description='Пароль изменён')},
)
class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [LoginRateThrottle]

    def post(self, request):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError

        token = (request.data.get('token') or '').strip()
        new_password = request.data.get('new_password') or ''
        if not token or not new_password:
            return Response({'detail': 'Токен и новый пароль обязательны.'}, status=status.HTTP_400_BAD_REQUEST)

        payload = email_helpers.read_reset_token(token)
        if not payload:
            return Response({'detail': 'Ссылка недействительна или истекла.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            user = User.objects.get(pk=payload['uid'])
        except (User.DoesNotExist, KeyError):
            return Response({'detail': 'Пользователь не найден.'}, status=status.HTTP_400_BAD_REQUEST)

        # Токен привязан к префиксу хэша текущего пароля - если пароль уже
        # сменили, старые токены тихо перестают работать.
        if user.password[:16] != payload.get('pwd'):
            return Response({'detail': 'Ссылка устарела (пароль уже менялся).'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            validate_password(new_password, user=user)
        except ValidationError as e:
            return Response({'detail': ' '.join(e.messages)}, status=status.HTTP_400_BAD_REQUEST)

        user.set_password(new_password)
        user.save(update_fields=['password'])

        # Инвалидируем все живые refresh-токены пользователя - пусть
        # логинится заново на каждом устройстве.
        try:
            from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken
            for o in OutstandingToken.objects.filter(user=user):
                BlacklistedToken.objects.get_or_create(token=o)
        except Exception:
            pass

        _security_log.info(
            'auth.password_reset.completed',
            extra={
                'event': 'auth.password_reset.completed',
                'user_id': user.id,
                'email': user.email,
                'ip': client_ip(request),
            },
        )
        return Response({'detail': 'Пароль успешно изменён. Войдите с новым паролем.'})


# Контент авторов - Посты

@extend_schema(tags=['Posts'], summary='Список моих постов')
class MyPostListView(generics.ListAPIView):
    serializer_class = PostSerializer
    pagination_class = StandardPagination

    def get_queryset(self):
        return Post.objects.filter(author=self.request.user).select_related('author').prefetch_related('images', 'audios').order_by('-created_at')

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        # Пакетно подгружаем liked/saved для всех постов на странице (фикс N+1 доп. запрос на сериализаторах)
        qs = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(qs)
        ids = [obj.pk for obj in (page or qs[:20])]
        liked, saved = _prefetch_liked_saved(self.request, Post, ids)
        ctx['_liked_post_ids'] = liked
        ctx['_saved_post_ids'] = saved
        return ctx


@extend_schema(tags=['Posts'], summary='Создать пост (multipart)')
class PostCreateView(generics.CreateAPIView):
    serializer_class = PostCreateSerializer
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [UploadRateThrottle]              # 10 загрузок в час

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        post = serializer.save()
        return Response(PostSerializer(post).data, status=status.HTTP_201_CREATED)


@extend_schema(tags=['Posts'], summary='Детали поста')
class PostDetailView(PublicIdLookupMixin, generics.RetrieveAPIView):
    serializer_class = PostSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        qs = Post.objects.prefetch_related('images', 'audios')
        user = self.request.user
        if user.is_authenticated:
            from django.db.models import Q
            return qs.filter(Q(status='published') | Q(author=user))
        return qs.filter(status='published')


@extend_schema(tags=['Posts'], summary='Обновить пост')
class PostUpdateView(PublicIdLookupMixin, generics.UpdateAPIView):
    serializer_class = PostCreateSerializer
    parser_classes = [MultiPartParser, FormParser]
    http_method_names = ['patch']

    def get_queryset(self):
        return Post.objects.filter(author=self.request.user)

    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', True)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        # Обновляем простые поля
        for attr, value in serializer.validated_data.items():
            if attr not in ('uploaded_images', 'uploaded_audios', 'audio_names'):
                setattr(instance, attr, value)
        instance.save()
        return Response(PostSerializer(instance).data)


@extend_schema(tags=['Posts'], summary='Удалить пост')
class PostDeleteView(PublicIdLookupMixin, generics.DestroyAPIView):
    def get_queryset(self):
        return Post.objects.filter(author=self.request.user)

    def perform_destroy(self, instance):
        _security_log.info(
            'content.post.deleted',
            extra={
                'event': 'content.post.deleted',
                'user_id': self.request.user.id,
                'object_id': instance.pk,
                'public_id': instance.public_id,
                'ip': client_ip(self.request),
            },
        )
        super().perform_destroy(instance)


# Контент авторов - Видео

@extend_schema(tags=['Videos'], summary='Список моих видео')
class MyVideoListView(generics.ListAPIView):
    serializer_class = VideoSerializer
    pagination_class = StandardPagination

    def get_queryset(self):
        return Video.objects.filter(author=self.request.user).select_related('author').prefetch_related('tags').order_by('-created_at')


@extend_schema(tags=['Videos'], summary='Загрузить видео (multipart)')
class VideoCreateView(generics.CreateAPIView):
    serializer_class = VideoCreateSerializer
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [UploadRateThrottle]              # 10 загрузок в час

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        video = serializer.save()

        # Отправляем тяжёлую обработку в Celery-воркер (async).
        # HTTP-ответ возвращается сразу с processing_status='pending'.
        # Фронт опрашивает /videos/<id>/status/ для отслеживания прогресса.
        from .tasks import process_video
        process_video.delay(video.pk)

        return Response(VideoSerializer(video).data, status=status.HTTP_201_CREATED)


@extend_schema(
    tags=['Videos'],
    summary='Статус обработки видео (polling)',
    responses={200: inline_serializer(
        name='VideoProcessingStatus',
        fields={
            'processing_status': drf_serializers.ChoiceField(choices=['pending', 'processing', 'completed', 'failed']),
            'processing_error': drf_serializers.CharField(),
            'thumbnail': drf_serializers.URLField(),
            'dopamine_index': drf_serializers.IntegerField(),
        },
    )},
)
class VideoProcessingStatusView(APIView):
    """Лёгкий эндпоинт, чтобы фронт опрашивал прогресс обработки видео."""

    def get(self, request, pk):
        video = _get_by_pk_or_404(Video, pk, author=request.user)
        return Response({
            'processing_status': video.processing_status,
            'processing_error': video.processing_error,
            'thumbnail': video.thumbnail.url if video.thumbnail else '',
            'dopamine_index': video.dopamine_index,
        })


@extend_schema(tags=['Videos'], summary='Детали видео')
class VideoDetailView(PublicIdLookupMixin, generics.RetrieveAPIView):
    serializer_class = VideoSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        qs = Video.objects.prefetch_related('tags')
        user = self.request.user
        if user.is_authenticated:
            from django.db.models import Q
            return qs.filter(Q(status='published') | Q(author=user))
        return qs.filter(status='published')


@extend_schema(tags=['Videos'], summary='Обновить видео')
class VideoUpdateView(PublicIdLookupMixin, generics.UpdateAPIView):
    serializer_class = VideoCreateSerializer
    parser_classes = [MultiPartParser, FormParser]
    http_method_names = ['patch']

    def get_queryset(self):
        return Video.objects.filter(author=self.request.user)

    def update(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        tag_names = serializer.validated_data.pop('tag_names', None)
        for attr, value in serializer.validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if tag_names is not None:
            instance.tags.all().delete()
            from .models import VideoTag
            for name in tag_names:
                name = name.strip().lower()
                if name:
                    VideoTag.objects.get_or_create(video=instance, name=name)
        return Response(VideoSerializer(instance).data)


@extend_schema(tags=['Videos'], summary='Удалить видео')
class VideoDeleteView(PublicIdLookupMixin, generics.DestroyAPIView):
    def get_queryset(self):
        return Video.objects.filter(author=self.request.user)

    def perform_destroy(self, instance):
        _security_log.info(
            'content.video.deleted',
            extra={
                'event': 'content.video.deleted',
                'user_id': self.request.user.id,
                'object_id': instance.pk,
                'public_id': instance.public_id,
                'ip': client_ip(self.request),
            },
        )
        super().perform_destroy(instance)


# Студия - весь контент автора (посты + видео)

@extend_schema(tags=['Feed'], summary='Весь контент текущего автора (посты + видео)')
class MyContentListView(APIView):
    """Постраничный список всего контента автора (посты + видео), отсортированный по дате."""

    def get(self, request):
        page_size = min(int(request.query_params.get('page_size', 20)), 50)
        cursor = request.query_params.get('cursor')  # строка ISO datetime

        posts_qs = Post.objects.filter(author=request.user).select_related('author').prefetch_related('images', 'audios')
        videos_qs = Video.objects.filter(author=request.user).select_related('author').prefetch_related('tags')

        if cursor:
            from django.utils.dateparse import parse_datetime
            ts = parse_datetime(cursor)
            if ts:
                posts_qs = posts_qs.filter(created_at__lt=ts)
                videos_qs = videos_qs.filter(created_at__lt=ts)

        # Берём на один больше - чтобы понять, есть ли следующая страница
        posts = list(posts_qs.order_by('-created_at')[:page_size + 1])
        videos = list(videos_qs.order_by('-created_at')[:page_size + 1])

        items = [post_to_feed_dict(p) for p in posts]
        items.extend(video_to_feed_dict(v) for v in videos)
        items.sort(key=lambda x: x['created_at'], reverse=True)

        has_next = len(items) > page_size
        items = items[:page_size]
        next_cursor = items[-1]['created_at'].isoformat() if has_next and items else None

        serializer = FeedItemSerializer(items, many=True)
        return Response({
            'results': serializer.data,
            'next_cursor': next_cursor,
        })


# Публичная лента - все опубликованные посты и видео

@extend_schema(tags=['Feed'], summary='Публичная лента контента')
class PublicFeedView(APIView):
    """Постраничная публичная лента всех опубликованных постов и видео."""
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        page_size = min(int(request.query_params.get('page_size', 20)), 50)
        cursor = request.query_params.get('cursor')  # строка ISO datetime

        posts_qs = Post.objects.filter(status='published').select_related('author').prefetch_related('images', 'audios')
        videos_qs = Video.objects.filter(
            status='published', visibility='public',
        ).select_related('author').prefetch_related('tags')

        if cursor:
            from django.utils.dateparse import parse_datetime
            ts = parse_datetime(cursor)
            if ts:
                posts_qs = posts_qs.filter(created_at__lt=ts)
                videos_qs = videos_qs.filter(created_at__lt=ts)

        posts = list(posts_qs.order_by('-created_at')[:page_size + 1])
        videos = list(videos_qs.order_by('-created_at')[:page_size + 1])

        items = [post_to_feed_dict(p) for p in posts]
        items.extend(video_to_feed_dict(v) for v in videos)
        items.sort(key=lambda x: x['created_at'], reverse=True)

        has_next = len(items) > page_size
        items = items[:page_size]
        next_cursor = items[-1]['created_at'].isoformat() if has_next and items else None

        serializer = FeedItemSerializer(items, many=True)
        return Response({
            'results': serializer.data,
            'next_cursor': next_cursor,
        })


# Библиотека: лайкнутое и сохранённое (Cassandra)


def _feed_item_from_content(content_type: str, object_id: int):
    """Достаёт контент из PG и возвращает feed dict, либо None."""
    if content_type == 'post':
        try:
            obj = Post.objects.select_related('author').prefetch_related('images', 'audios').get(
                pk=object_id, status=Post.Status.PUBLISHED,
            )
            return post_to_feed_dict(obj)
        except Post.DoesNotExist:
            return None
    elif content_type == 'video':
        try:
            obj = Video.objects.select_related('author').prefetch_related('tags').get(
                pk=object_id, status=Video.Status.PUBLISHED,
            )
            return video_to_feed_dict(obj)
        except Video.DoesNotExist:
            return None
    return None


@extend_schema(tags=['Library'], summary='Посты и видео, которые вы лайкнули')
class LikedLibraryView(APIView):
    def get(self, request):
        page_size = min(int(request.query_params.get('page_size', 20)), 50)
        cursor = request.query_params.get('cursor')

        before_ts = None
        if cursor:
            from django.utils.dateparse import parse_datetime
            before_ts = parse_datetime(cursor)

        likes, next_cursor = cass.get_user_likes(request.user.id, limit=page_size, before_ts=before_ts)
        items = []
        seen = set()
        for like in likes:
            row = _feed_item_from_content(like.content_type, like.object_id)
            if not row:
                continue
            key = (row['type'], row['id'])
            if key in seen:
                continue
            seen.add(key)
            items.append(row)
        return Response({
            'results': FeedItemSerializer(items, many=True).data,
            'next_cursor': next_cursor,
        })


@extend_schema(tags=['Library'], summary='Сохранённые посты и видео')
class SavedLibraryView(APIView):
    def get(self, request):
        page_size = min(int(request.query_params.get('page_size', 20)), 50)
        cursor = request.query_params.get('cursor')

        before_ts = None
        if cursor:
            from django.utils.dateparse import parse_datetime
            before_ts = parse_datetime(cursor)

        saved, next_cursor = cass.get_user_saved(request.user.id, limit=page_size, before_ts=before_ts)
        items = []
        seen = set()
        for s in saved:
            row = _feed_item_from_content(s.content_type, s.object_id)
            if not row:
                continue
            key = (row['type'], row['id'])
            if key in seen:
                continue
            seen.add(key)
            items.append(row)
        return Response({
            'results': FeedItemSerializer(items, many=True).data,
            'next_cursor': next_cursor,
        })


# Комментарии (Cassandra + счётчик в PG)


class PostCommentListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == 'POST':
            return [permissions.IsAuthenticated()]
        return [permissions.AllowAny()]

    def get(self, request, pk):
        post = _get_by_pk_or_404(Post, pk, status=Post.Status.PUBLISHED)
        limit = min(int(request.query_params.get('limit', 50)), 100)
        cursor = request.query_params.get('cursor')
        before_ts = None
        if cursor:
            from django.utils.dateparse import parse_datetime
            before_ts = parse_datetime(cursor)
        rows, next_cursor = cass.get_comments_for_content(
            'post', post.pk, limit=limit, before_ts=before_ts,
        )
        author_ids = {r.author_id for r in rows}
        authors = {u.id: u for u in User.objects.filter(id__in=author_ids)}
        comments = []
        for r in rows:
            author = authors.get(r.author_id)
            comments.append({
                'id': str(r.comment_id),
                'author': r.author_id,
                'author_name': (author.display_name or author.username) if author else '',
                'author_username': author.username if author else '',
                'author_avatar': _resolve_media_url(author.avatar) if author else '',
                'text': r.text,
                'created_at': r.created_at,
            })
        return Response({'results': comments, 'next_cursor': next_cursor})

    def post(self, request, pk):
        post = _get_by_pk_or_404(Post, pk, status=Post.Status.PUBLISHED)
        text = (request.data.get('text') or '').strip()
        if not text:
            return Response({'detail': 'Текст комментария обязателен.'}, status=status.HTTP_400_BAD_REQUEST)
        if len(text) > 2000:
            return Response({'detail': 'Комментарий не должен превышать 2000 символов.'}, status=status.HTTP_400_BAD_REQUEST)

        comment_id, created_at = cass.add_comment('post', post.pk, request.user.id, text)

        # Обновляем счётчик в PostgreSQL
        Post.objects.filter(pk=post.pk).update(comments_count=F('comments_count') + 1)
        post.refresh_from_db(fields=['comments_count'])

        comment_data = {
            'id': str(comment_id),
            'author': request.user.id,
            'author_name': request.user.display_name or request.user.username,
            'author_username': request.user.username,
            'author_avatar': _resolve_media_url(request.user.avatar),
            'text': text,
            'created_at': created_at,
        }
        return Response({
            'comment': comment_data,
            'comments_count': post.comments_count,
        }, status=status.HTTP_201_CREATED)


class PostCommentDeleteView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, pk, comment_id):
        post = _get_by_pk_or_404(Post, pk, status=Post.Status.PUBLISHED)

        comment = cass.get_comment('post', post.pk, comment_id)
        if not comment:
            return Response(status=status.HTTP_404_NOT_FOUND)

        if comment.author_id != request.user.id and post.author_id != request.user.id:
            return Response(status=status.HTTP_403_FORBIDDEN)

        cass.delete_comment('post', post.pk, comment_id, comment.created_at)

        Post.objects.filter(pk=post.pk).update(
            comments_count=Greatest(F('comments_count') - Value(1), Value(0)),
        )
        post.refresh_from_db(fields=['comments_count'])
        return Response({'comments_count': post.comments_count})


class VideoCommentListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == 'POST':
            return [permissions.IsAuthenticated()]
        return [permissions.AllowAny()]

    def get(self, request, pk):
        video = _get_by_pk_or_404(Video, pk, status=Video.Status.PUBLISHED)
        limit = min(int(request.query_params.get('limit', 50)), 100)
        cursor = request.query_params.get('cursor')
        before_ts = None
        if cursor:
            from django.utils.dateparse import parse_datetime
            before_ts = parse_datetime(cursor)
        rows, next_cursor = cass.get_comments_for_content(
            'video', video.pk, limit=limit, before_ts=before_ts,
        )
        author_ids = {r.author_id for r in rows}
        authors = {u.id: u for u in User.objects.filter(id__in=author_ids)}
        comments = []
        for r in rows:
            author = authors.get(r.author_id)
            comments.append({
                'id': str(r.comment_id),
                'author': r.author_id,
                'author_name': (author.display_name or author.username) if author else '',
                'author_username': author.username if author else '',
                'author_avatar': _resolve_media_url(author.avatar) if author else '',
                'text': r.text,
                'created_at': r.created_at,
            })
        return Response({'results': comments, 'next_cursor': next_cursor})

    def post(self, request, pk):
        video = _get_by_pk_or_404(Video, pk, status=Video.Status.PUBLISHED)
        text = (request.data.get('text') or '').strip()
        if not text:
            return Response({'detail': 'Текст комментария обязателен.'}, status=status.HTTP_400_BAD_REQUEST)
        if len(text) > 2000:
            return Response({'detail': 'Комментарий не должен превышать 2000 символов.'}, status=status.HTTP_400_BAD_REQUEST)

        comment_id, created_at = cass.add_comment('video', video.pk, request.user.id, text)

        Video.objects.filter(pk=video.pk).update(comments_count=F('comments_count') + 1)
        video.refresh_from_db(fields=['comments_count'])

        comment_data = {
            'id': str(comment_id),
            'author': request.user.id,
            'author_name': request.user.display_name or request.user.username,
            'author_username': request.user.username,
            'author_avatar': _resolve_media_url(request.user.avatar),
            'text': text,
            'created_at': created_at,
        }
        return Response({
            'comment': comment_data,
            'comments_count': video.comments_count,
        }, status=status.HTTP_201_CREATED)


class VideoCommentDeleteView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, pk, comment_id):
        video = _get_by_pk_or_404(Video, pk, status=Video.Status.PUBLISHED)

        comment = cass.get_comment('video', video.pk, comment_id)
        if not comment:
            return Response(status=status.HTTP_404_NOT_FOUND)

        if comment.author_id != request.user.id and video.author_id != request.user.id:
            return Response(status=status.HTTP_403_FORBIDDEN)

        cass.delete_comment('video', video.pk, comment_id, comment.created_at)

        Video.objects.filter(pk=video.pk).update(
            comments_count=Greatest(F('comments_count') - Value(1), Value(0)),
        )
        video.refresh_from_db(fields=['comments_count'])
        return Response({'comments_count': video.comments_count})


# Лайки и сохранения (Cassandra + счётчик в PG)


def _toggle_like(request, model, pk):
    """
    Race-safe переключение лайка.
    Источник правды: PostgreSQL ContentLike (unique (user, ct, object_id)).
    Cassandra - денормализованное зеркало под фид-запросы; если зеркало
    падает - основную транзакцию НЕ откатываем, лайки остаются консистентными
    даже когда Cassandra лежит.
    """
    obj = _get_by_pk_or_404(model, pk, status=model.Status.PUBLISHED)
    ct_obj = ContentType.objects.get_for_model(model)
    ct_label = _ct_label(model)

    with transaction.atomic():
        # select_for_update блокирует строку, чтобы два конкурентных тоггла сериализовались.
        obj_locked = model.objects.select_for_update().get(pk=obj.pk)
        existing = ContentLike.objects.filter(
            user=request.user, content_type=ct_obj, object_id=obj.pk,
        ).first()
        if existing:
            existing.delete()
            model.objects.filter(pk=obj.pk).update(
                likes_count=Greatest(F('likes_count') - Value(1), Value(0)),
            )
            liked = False
        else:
            ContentLike.objects.create(
                user=request.user, content_type=ct_obj, object_id=obj.pk,
            )
            model.objects.filter(pk=obj.pk).update(likes_count=F('likes_count') + 1)
            liked = True
        obj_locked.refresh_from_db(fields=['likes_count'])
        new_count = obj_locked.likes_count

    # Зеркалим в Cassandra вне PG-транзакции - best-effort.
    try:
        if liked:
            cass.add_like(ct_label, obj.pk, request.user.id)
        else:
            cass.remove_like(ct_label, obj.pk, request.user.id)
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning('Cassandra like-mirror failed: %s', e)

    return Response({'liked': liked, 'likes_count': new_count})


def _toggle_save(request, model, pk):
    """
    Race-safe переключение сохранения. Источник правды - unique-констрейнт SavedContent в PG.
    """
    obj = _get_by_pk_or_404(model, pk, status=model.Status.PUBLISHED)
    ct_obj = ContentType.objects.get_for_model(model)
    ct_label = _ct_label(model)

    with transaction.atomic():
        existing = SavedContent.objects.filter(
            user=request.user, content_type=ct_obj, object_id=obj.pk,
        ).first()
        if existing:
            existing.delete()
            saved = False
        else:
            SavedContent.objects.create(
                user=request.user, content_type=ct_obj, object_id=obj.pk,
            )
            saved = True

    try:
        if saved:
            cass.add_saved(ct_label, obj.pk, request.user.id)
        else:
            cass.remove_saved(ct_label, obj.pk, request.user.id)
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning('Cassandra save-mirror failed: %s', e)

    return Response({'saved': saved})


class PostLikeToggleView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        return _toggle_like(request, Post, pk)


class PostSaveToggleView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        return _toggle_save(request, Post, pk)


class VideoLikeToggleView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        return _toggle_like(request, Video, pk)


class VideoSaveToggleView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        return _toggle_save(request, Video, pk)


# Публичный профиль автора


class AuthorProfileView(APIView):
    """Публичный профиль автора по user ID."""
    permission_classes = [permissions.AllowAny]

    def get(self, request, pk):
        author = get_object_or_404(User, pk=pk)
        data = UserSerializer(author).data
        # Добавляем флаг is_following для запрашивающего
        if request.user.is_authenticated and request.user.id != author.id:
            data['is_following'] = Follow.objects.filter(
                follower=request.user, followee=author,
            ).exists()
        else:
            data['is_following'] = False
        return Response(data)


class AuthorFollowToggleView(APIView):
    """Переключение подписки/отписки на автора. Возвращает {following, followers_count}."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        author = get_object_or_404(User, pk=pk)
        if author.id == request.user.id:
            return Response(
                {'detail': 'Cannot follow yourself.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing = Follow.objects.filter(follower=request.user, followee=author).first()
        if existing:
            existing.delete()
            User.objects.filter(pk=author.pk).update(
                followers_count=Greatest(F('followers_count') - Value(1), Value(0)),
            )
            User.objects.filter(pk=request.user.pk).update(
                following_count=Greatest(F('following_count') - Value(1), Value(0)),
            )
            following = False
        else:
            Follow.objects.create(follower=request.user, followee=author)
            User.objects.filter(pk=author.pk).update(followers_count=F('followers_count') + 1)
            User.objects.filter(pk=request.user.pk).update(following_count=F('following_count') + 1)
            following = True

        _security_log.info(
            'social.follow.toggled',
            extra={
                'event': 'social.follow.toggled',
                'user_id': request.user.id,
                'followee_id': author.id,
                'following': following,
            },
        )

        author.refresh_from_db(fields=['followers_count'])
        return Response({
            'following': following,
            'followers_count': author.followers_count,
        })


class MyFollowingView(APIView):
    """
    Список авторов, на которых подписан текущий пользователь. Используется
    для карусели подписок - свежие подписки сверху.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        # Ограничиваем 200 - это карусель в UI, больше не нужно.
        follows = (
            Follow.objects
            .filter(follower=request.user)
            .select_related('followee')
            .order_by('-created_at')[:200]
        )
        authors = [f.followee for f in follows]
        return Response({
            'results': UserSerializer(authors, many=True).data,
        })


class SubscriptionsFeedView(APIView):
    """
    Постраничная лента контента (посты + видео) от авторов, на которых
    подписан текущий пользователь. Логика как у PublicFeedView, плюс
    дополнительный фильтр `author__in=followed_ids`; курсорная пагинация
    по `created_at`.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        page_size = min(int(request.query_params.get('page_size', 20)), 50)
        cursor = request.query_params.get('cursor')

        followed_ids = list(
            Follow.objects.filter(follower=request.user).values_list('followee_id', flat=True)
        )
        if not followed_ids:
            return Response({'results': [], 'next_cursor': None})

        posts_qs = (
            Post.objects
            .filter(status='published', author_id__in=followed_ids)
            .select_related('author')
            .prefetch_related('images', 'audios')
        )
        videos_qs = (
            Video.objects
            .filter(status='published', visibility='public', author_id__in=followed_ids)
            .select_related('author')
            .prefetch_related('tags')
        )

        if cursor:
            from django.utils.dateparse import parse_datetime
            ts = parse_datetime(cursor)
            if ts:
                posts_qs = posts_qs.filter(created_at__lt=ts)
                videos_qs = videos_qs.filter(created_at__lt=ts)

        posts = list(posts_qs.order_by('-created_at')[:page_size + 1])
        videos = list(videos_qs.order_by('-created_at')[:page_size + 1])

        items = [post_to_feed_dict(p) for p in posts]
        items.extend(video_to_feed_dict(v) for v in videos)
        items.sort(key=lambda x: x['created_at'], reverse=True)

        has_next = len(items) > page_size
        items = items[:page_size]
        next_cursor = items[-1]['created_at'].isoformat() if has_next and items else None

        serializer = FeedItemSerializer(items, many=True)
        return Response({
            'results': serializer.data,
            'next_cursor': next_cursor,
        })


class AuthorContentView(APIView):
    """Постраничный опубликованный контент конкретного автора."""
    permission_classes = [permissions.AllowAny]

    def get(self, request, pk):
        author = get_object_or_404(User, pk=pk)
        page_size = min(int(request.query_params.get('page_size', 20)), 50)
        cursor = request.query_params.get('cursor')

        posts_qs = Post.objects.filter(author=author, status='published').select_related('author').prefetch_related('images', 'audios')
        videos_qs = Video.objects.filter(author=author, status='published', visibility='public').select_related('author').prefetch_related('tags')

        if cursor:
            from django.utils.dateparse import parse_datetime
            ts = parse_datetime(cursor)
            if ts:
                posts_qs = posts_qs.filter(created_at__lt=ts)
                videos_qs = videos_qs.filter(created_at__lt=ts)

        posts = list(posts_qs.order_by('-created_at')[:page_size + 1])
        videos = list(videos_qs.order_by('-created_at')[:page_size + 1])

        items = [post_to_feed_dict(p) for p in posts]
        items.extend(video_to_feed_dict(v) for v in videos)
        items.sort(key=lambda x: x['created_at'], reverse=True)

        has_next = len(items) > page_size
        items = items[:page_size]
        next_cursor = items[-1]['created_at'].isoformat() if has_next and items else None

        serializer = FeedItemSerializer(items, many=True)
        return Response({
            'results': serializer.data,
            'next_cursor': next_cursor,
        })


# Просмотры (антифрод-подсчёт)


def _get_viewer_id(request):
    if request.user.is_authenticated:
        return f'user:{request.user.id}'
    xff = request.META.get('HTTP_X_FORWARDED_FOR', '')
    ip = xff.split(',')[0].strip() if xff else request.META.get('REMOTE_ADDR', '0.0.0.0')
    return f'ip:{ip}'


class PostViewCountView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request, pk):
        post = _get_by_pk_or_404(Post, pk, status=Post.Status.PUBLISHED)
        counted = cass.record_view('post', post.pk, _get_viewer_id(request))
        if counted:
            # Атомарный инкремент в БД; пропускаем refresh_from_db - мы и так
            # знаем, что новое значение это (текущее + 1).
            Post.objects.filter(pk=post.pk).update(views_count=F('views_count') + 1)
            post.views_count += 1
        return Response({'counted': counted, 'views_count': post.views_count})


class VideoViewCountView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request, pk):
        video = _get_by_pk_or_404(Video, pk, status=Video.Status.PUBLISHED)
        counted = cass.record_view('video', video.pk, _get_viewer_id(request))
        if counted:
            # Атомарный инкремент в БД; пропускаем refresh_from_db - мы и так
            # знаем, что новое значение это (текущее + 1).
            Video.objects.filter(pk=video.pk).update(views_count=F('views_count') + 1)
            video.views_count += 1
        return Response({'counted': counted, 'views_count': video.views_count})


# Статистика профиля (реальная)


class ProfileStatsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from django.db.models import Sum
        user = request.user
        posts = Post.objects.filter(author=user)
        videos = Video.objects.filter(author=user)
        pa = posts.aggregate(v=Sum('views_count'), l=Sum('likes_count'), c=Sum('comments_count'))
        va = videos.aggregate(v=Sum('views_count'), l=Sum('likes_count'), c=Sum('comments_count'))
        return Response({
            'posts_count': posts.count(),
            'videos_count': videos.count(),
            'total_views': (pa['v'] or 0) + (va['v'] or 0),
            'total_likes': (pa['l'] or 0) + (va['l'] or 0),
            'total_comments': (pa['c'] or 0) + (va['c'] or 0),
        })


# Плейлисты


class PlaylistListCreateView(APIView):
    """GET /api/playlists/   - список плейлистов текущего юзера.
    POST /api/playlists/  - создать плейлист {name: str}.
    Поддерживает query-параметры ?check_kind=video|post & ?check_id=<int>
    - тогда у каждого плейлиста в ответе будет contains: bool.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from .serializers import PlaylistSerializer
        qs = Playlist.objects.filter(user=request.user).order_by('-created_at')
        ctx = {}
        check_kind = request.query_params.get('check_kind')
        check_id = request.query_params.get('check_id')
        if check_kind in ('video', 'post') and check_id and check_id.isdigit():
            ctx['check_content_kind'] = check_kind
            ctx['check_object_id'] = int(check_id)
        return Response(PlaylistSerializer(qs, many=True, context=ctx).data)

    def post(self, request):
        from .serializers import PlaylistSerializer
        name = (request.data.get('name') or '').strip()
        if not name:
            return Response({'detail': 'Имя плейлиста обязательно.'},
                            status=status.HTTP_400_BAD_REQUEST)
        if len(name) > 100:
            return Response({'detail': 'Слишком длинное имя (макс. 100).'},
                            status=status.HTTP_400_BAD_REQUEST)
        # Уникальность по (user, name) - если уже есть, отдадим existing.
        pl, created = Playlist.objects.get_or_create(user=request.user, name=name)
        return Response(
            PlaylistSerializer(pl).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class PlaylistDetailView(APIView):
    """GET / DELETE одного плейлиста."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        from .serializers import PlaylistDetailSerializer
        try:
            pl = Playlist.objects.prefetch_related('items').get(pk=pk, user=request.user)
        except Playlist.DoesNotExist:
            return Response({'detail': 'Не найдено.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(PlaylistDetailSerializer(pl).data)

    def delete(self, request, pk):
        try:
            pl = Playlist.objects.get(pk=pk, user=request.user)
        except Playlist.DoesNotExist:
            return Response({'detail': 'Не найдено.'}, status=status.HTTP_404_NOT_FOUND)
        pl.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class PlaylistItemView(APIView):
    """POST /api/playlists/<pk>/items/   - добавить (или toggle) контент.
    Тело: {kind: 'video'|'post', object_id: int}.
    Если уже в плейлисте - удаляем; иначе добавляем. Возвращаем {added: bool}.
    """
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        try:
            pl = Playlist.objects.get(pk=pk, user=request.user)
        except Playlist.DoesNotExist:
            return Response({'detail': 'Не найдено.'}, status=status.HTTP_404_NOT_FOUND)

        kind = request.data.get('kind')
        object_id = request.data.get('object_id')
        if kind not in ('video', 'post') or not isinstance(object_id, int):
            return Response({'detail': 'Поля kind и object_id обязательны.'},
                            status=status.HTTP_400_BAD_REQUEST)

        model_cls = Video if kind == 'video' else Post
        if not model_cls.objects.filter(pk=object_id).exists():
            return Response({'detail': 'Контент не найден.'},
                            status=status.HTTP_404_NOT_FOUND)

        from django.contrib.contenttypes.models import ContentType
        from django.db.models import Max
        ct = ContentType.objects.get_for_model(model_cls)
        existing = pl.items.filter(content_type=ct, object_id=object_id).first()
        if existing:
            existing.delete()
            return Response({'added': False, 'items_count': pl.items.count()})
        # Новый элемент уезжает в конец списка: max(position) + 1.
        # Один SELECT для агрегата, один INSERT - без обновления остальных строк.
        max_pos = pl.items.aggregate(m=Max('position')).get('m') or 0.0
        PlaylistItem.objects.create(
            playlist=pl, content_type=ct, object_id=object_id,
            position=max_pos + 1.0,
        )
        return Response({'added': True, 'items_count': pl.items.count()},
                        status=status.HTTP_201_CREATED)


class PlaylistItemReorderView(APIView):
    """POST /api/playlists/<pk>/items/<item_id>/reorder/

    Перестановка одного элемента в плейлисте. Тело: {before_id?: int, after_id?: int}.
    `before_id` - новый сосед СНИЗУ (элемент будет помещён выше него),
    `after_id`  - новый сосед СВЕРХУ.
    Достаточно передать один из них (для краёв) или оба (для середины).

    Реализация - fractional indexing: новое значение position берётся как
    (after.position + before.position) / 2. Тем самым ОБНОВЛЯЕТСЯ ОДНА строка
    в БД на drag, без массовой перенумерации соседей.

    Если значение между соседями становится слишком близким к нулю (потеря
    точности float - после ~50 вставок в одну точку), мы один раз проводим
    «компакцию» - переписываем position всех элементов плейлиста как 0..N.
    """
    permission_classes = [permissions.IsAuthenticated]

    # Минимальный зазор: при сближении соседей теснее - компактим.
    MIN_GAP = 1e-6

    def post(self, request, pk, item_id):
        try:
            pl = Playlist.objects.get(pk=pk, user=request.user)
        except Playlist.DoesNotExist:
            return Response({'detail': 'Не найдено.'}, status=status.HTTP_404_NOT_FOUND)
        try:
            item = pl.items.get(pk=item_id)
        except PlaylistItem.DoesNotExist:
            return Response({'detail': 'Элемент не найден.'},
                            status=status.HTTP_404_NOT_FOUND)

        before_id = request.data.get('before_id')  # сосед снизу (после нашей позиции)
        after_id = request.data.get('after_id')    # сосед сверху (до нашей позиции)

        before_pos = None
        after_pos = None
        if before_id:
            try:
                before_pos = pl.items.get(pk=before_id).position
            except PlaylistItem.DoesNotExist:
                return Response({'detail': 'before_id не найден.'},
                                status=status.HTTP_400_BAD_REQUEST)
        if after_id:
            try:
                after_pos = pl.items.get(pk=after_id).position
            except PlaylistItem.DoesNotExist:
                return Response({'detail': 'after_id не найден.'},
                                status=status.HTTP_400_BAD_REQUEST)

        if before_pos is None and after_pos is None:
            return Response({'detail': 'Нужен before_id или after_id.'},
                            status=status.HTTP_400_BAD_REQUEST)

        # Вычисляем новую position (одна формула для трёх случаев):
        #  - в начало:    new = after_pos? нет, only before  -> before - 1
        #  - в конец:     only after                          -> after + 1
        #  - между:       (after + before) / 2
        if before_pos is None:
            new_pos = after_pos + 1.0
        elif after_pos is None:
            new_pos = before_pos - 1.0
        else:
            new_pos = (after_pos + before_pos) / 2.0

        # Проверяем, не схлопнулся ли зазор. Если да - компактим один раз и
        # пересчитываем new_pos по новой шкале (ровно один bulk_update на
        # плейлист, что всё равно дешевле, чем DB lock на каждую вставку).
        gap_too_small = (
            (after_pos is not None and abs(new_pos - after_pos) < self.MIN_GAP)
            or (before_pos is not None and abs(before_pos - new_pos) < self.MIN_GAP)
        )
        from django.db import transaction
        with transaction.atomic():
            if gap_too_small:
                # Берём актуальный порядок (с учётом тай-брейкера) и переписываем.
                items = list(pl.items.exclude(pk=item.pk))
                # Куда вставить наш элемент?
                target_index = 0
                if before_id and after_id:
                    target_index = next((i for i, it in enumerate(items) if it.pk == before_id), len(items))
                elif before_id:
                    target_index = next((i for i, it in enumerate(items) if it.pk == before_id), len(items))
                elif after_id:
                    target_index = next((i for i, it in enumerate(items) if it.pk == after_id), -1) + 1
                items.insert(target_index, item)
                for i, it in enumerate(items):
                    it.position = float(i)
                PlaylistItem.objects.bulk_update(items, ['position'])
            else:
                item.position = new_pos
                item.save(update_fields=['position'])

        # Возвращаем 204 - клиент уже отрисовал новый порядок оптимистично.
        return Response(status=status.HTTP_204_NO_CONTENT)
