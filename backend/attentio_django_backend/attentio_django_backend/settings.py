"""
Django settings проекта.

Сгенерировано 'django-admin startproject' (Django 6.0.3).

Подробнее:
https://docs.djangoproject.com/en/6.0/topics/settings/
https://docs.djangoproject.com/en/6.0/ref/settings/
"""

import os
from datetime import timedelta
from pathlib import Path

# Пути внутри проекта строим как BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent


# SECURITY

# SECRET_KEY: в проде обязательно через переменную окружения.
# Без неё в non-debug падаем с ошибкой.
_secret = os.environ.get('DJANGO_SECRET_KEY', '')
DEBUG = os.environ.get('DJANGO_DEBUG', 'False').lower() in ('1', 'true', 'yes')

if not _secret:
    if DEBUG:
        _secret = 'django-insecure-dev-only-do-not-use-in-production'
    else:
        raise ValueError(
            'DJANGO_SECRET_KEY environment variable is required in production. '
            'Generate one with: python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"'
        )
SECRET_KEY = _secret

_allowed = os.environ.get('DJANGO_ALLOWED_HOSTS', 'localhost,127.0.0.1').strip()
if _allowed == '*':
    ALLOWED_HOSTS = ['*']
else:
    ALLOWED_HOSTS = [h.strip() for h in _allowed.split(',') if h.strip()]

# Security-заголовки (выставляет Django SecurityMiddleware)
if not DEBUG:
    # Настройки HTTPS (включаем когда TLS настроен)
    SECURE_SSL_REDIRECT = os.environ.get('SECURE_SSL_REDIRECT', 'False').lower() in ('1', 'true')
    SECURE_HSTS_SECONDS = 31536000          # 1 год
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    # NOTE: SECURE_HSTS_PRELOAD=True работает только если домен реально
    # засабмичен на https://hstspreload.org/ - один заголовок не зачисляет.
    SECURE_HSTS_PRELOAD = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True

    # За reverse proxy (nginx/ALB), который терминирует TLS. Говорим Django
    # считать запросы с X-Forwarded-Proto: https безопасными, иначе каждый
    # redirect на HTTPS будет ошибочно даунгрейднут до HTTP.
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    USE_X_FORWARDED_HOST = True

# Эти ставим всегда, независимо от DEBUG
SECURE_CONTENT_TYPE_NOSNIFF = True          # X-Content-Type-Options: nosniff
SECURE_BROWSER_XSS_FILTER = True            # X-XSS-Protection: 1; mode=block
X_FRAME_OPTIONS = 'DENY'                    # защита от clickjacking
CSRF_COOKIE_HTTPONLY = True                  # CSRF-куки недоступна из JS
SESSION_COOKIE_HTTPONLY = True               # session-куки недоступна из JS
SESSION_COOKIE_SAMESITE = 'Lax'             # атрибут SameSite
CSRF_COOKIE_SAMESITE = 'Lax'

# Origin'ы, которым разрешено отправлять CSRF-защищённые формы (Django admin и т.п.).
# В проде переопределяется через env CSRF_TRUSTED_ORIGINS=https://your-domain.
_csrf_origins_env = os.environ.get('CSRF_TRUSTED_ORIGINS', '').strip()
if _csrf_origins_env:
    CSRF_TRUSTED_ORIGINS = [o.strip() for o in _csrf_origins_env.split(',') if o.strip()]
else:
    # Разумные дефолты для локальной разработки за nginx на :18080.
    CSRF_TRUSTED_ORIGINS = [
        'http://localhost:18080',
        'http://127.0.0.1:18080',
        'http://localhost:8080',
    ]


# INSTALLED APPS

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'rest_framework',
    'corsheaders',
    'storages',
    'api',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',
    'drf_spectacular',
    'axes',
]


# MIDDLEWARE

MIDDLEWARE = [
    'api.logging_utils.RequestIDMiddleware',              # X-Request-ID должен идти первым
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    # Отклоняем cross-site POST/PUT/DELETE на Bearer-эндпоинтах (defence in
    # depth от CSRF при утечке access-токена).
    'api.logging_utils.OriginCheckMiddleware',
    # django-axes должен быть последним, чтобы видел финальное состояние запроса.
    'axes.middleware.AxesMiddleware',
]


# django-axes - блокировка аккаунта при brute-force

# Throttle-классы защищают per-IP, но распределённый ботнет (1 IP - 1 попытка) проскакивает.
# django-axes блокирует *per-account* после N неудачных попыток.

# После AXES_FAILURE_LIMIT неудачных логинов под ОДНИМ username аккаунт
# замораживается на AXES_COOLOFF_TIME. Успешный логин сбрасывает счётчик.

AXES_FAILURE_LIMIT = 10                              # попыток до блокировки
AXES_COOLOFF_TIME = timedelta(minutes=30)            # длительность блокировки
AXES_LOCKOUT_PARAMETERS = [['username', 'ip_address']]
AXES_RESET_ON_SUCCESS = True
AXES_CLIENT_IP_CALLABLE = 'api.logging_utils.client_ip'
AXES_ENABLE_ADMIN = False                            # не подключаем admin-маршруты axes


# EMAIL - верификация и сброс пароля
#
# Если SMTP-хост сконфигурирован - используем его независимо от DEBUG.
# В dev это локальный Mailpit-sink (compose service), в проде - реальный провайдер.
# Только при пустом EMAIL_HOST падаем на console-бэкенд, чтобы ничего не терялось.
_email_host = os.environ.get('EMAIL_HOST', '').strip()
if _email_host:
    EMAIL_BACKEND = 'django.core.mail.backends.smtp.EmailBackend'
    EMAIL_HOST = _email_host
    EMAIL_PORT = int(os.environ.get('EMAIL_PORT', '587'))
    EMAIL_HOST_USER = os.environ.get('EMAIL_HOST_USER', '')
    EMAIL_HOST_PASSWORD = os.environ.get('EMAIL_HOST_PASSWORD', '')
    EMAIL_USE_TLS = os.environ.get('EMAIL_USE_TLS', 'True').lower() in ('1', 'true', 'yes')
else:
    EMAIL_BACKEND = 'django.core.mail.backends.console.EmailBackend'

DEFAULT_FROM_EMAIL = os.environ.get('DEFAULT_FROM_EMAIL', 'noreply@attentio.app')
# Базовый URL для ссылок password-reset / email-verification.
FRONTEND_URL = os.environ.get('FRONTEND_URL', 'http://localhost:18080')

# TTL токенов (в секундах)
EMAIL_VERIFICATION_TTL = 60 * 60 * 24 * 3      # 3 дня
PASSWORD_RESET_TTL = 60 * 60 * 1               # 1 час


# LOGGING - структурированные JSON-логи с корреляцией по request_id
#
# Каждая запись прогоняется через `JSONFormatter`: один JSON-объект на строку
# {"ts":..., "level":..., "logger":..., "message":..., "request_id":...}.
# Это формат, который ждёт Loki, Elasticsearch, CloudWatch и т.п.

# `RequestIDMiddleware` проставляет каждому HTTP-запросу UUID (из заголовка
# X-Request-ID либо генерирует новый), и этот id попадает во все записи лога
# в рамках запроса.

# Отдельные логгеры:
#   'api.security' - события auth (login success/failure, logout, rate-limits)
#   'api.tasks'    - жизненный цикл Celery-таски

# Поиск по логам: grep '"request_id":"<uuid>"' logs.jsonl

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'json': {
            '()': 'api.logging_utils.JSONFormatter',
        },
    },
    'filters': {
        'request_id': {
            '()': 'api.logging_utils.RequestIDFilter',
        },
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'json',
            'filters': ['request_id'],
        },
    },
    'root': {
        'handlers': ['console'],
        'level': os.environ.get('LOG_LEVEL', 'INFO'),
    },
    'loggers': {
        'django': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
        'django.request': {
            'handlers': ['console'],
            'level': 'WARNING',
            'propagate': False,
        },
        'api.security': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
        'api.tasks': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
    },
}


# CORS - кросс-доменные запросы

# По дефолту разрешены только известные dev-origin'ы.
# CORS_ALLOW_ALL_ORIGINS=true должен использоваться ТОЛЬКО на локальной машине, никогда в проде.
_cors_all = os.environ.get('CORS_ALLOW_ALL_ORIGINS', 'false').lower() in ('1', 'true', 'yes')
CORS_ALLOW_ALL_ORIGINS = _cors_all

if not _cors_all:
    _cors_origins = os.environ.get('CORS_ALLOWED_ORIGINS', '')
    if _cors_origins.strip():
        CORS_ALLOWED_ORIGINS = [o.strip() for o in _cors_origins.split(',') if o.strip()]
    else:
        CORS_ALLOWED_ORIGINS = [
            'http://localhost:5173',
            'http://localhost:8080',
            'http://127.0.0.1:8080',
            'http://localhost:18080',
            'http://127.0.0.1:18080',
        ]

CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = [
    'accept', 'accept-encoding', 'authorization', 'content-type',
    'dnt', 'origin', 'user-agent', 'x-csrftoken', 'x-requested-with',
]


ROOT_URLCONF = 'attentio_django_backend.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'attentio_django_backend.wsgi.application'


# DATABASE

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.environ.get('POSTGRES_DB', 'attentio_postgres'),
        'USER': os.environ.get('POSTGRES_USER', 'postgres'),
        'PASSWORD': os.environ.get('POSTGRES_PASSWORD', ''),
        'HOST': os.environ.get('POSTGRES_HOST', 'localhost'),
        'PORT': os.environ.get('POSTGRES_PORT', '5432'),
    }
}


# PASSWORD VALIDATION

AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
     'OPTIONS': {'min_length': 8}},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
    # HIBP k-anonymity range query - 600M+ утёкших паролей.
    # Fail-open, если API недоступен.
    {'NAME': 'api.password_validators.HIBPRangeValidator'},
]


# Локализация

LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True


# STATIC FILES

STATIC_URL = 'static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'


# MinIO / S3 object storage (media-файлы)

_minio_endpoint = os.environ.get('MINIO_ENDPOINT', '')
MINIO_EXTERNAL_ENDPOINT = os.environ.get('MINIO_EXTERNAL_ENDPOINT', 'http://localhost:9000')

if _minio_endpoint:
    # Docker / прод: MinIO (S3-совместимый)
    AWS_ACCESS_KEY_ID = os.environ.get('MINIO_ACCESS_KEY', 'minioadmin')
    AWS_SECRET_ACCESS_KEY = os.environ.get('MINIO_SECRET_KEY', 'minioadmin')
    AWS_STORAGE_BUCKET_NAME = os.environ.get('MINIO_BUCKET_NAME', 'attentio-media')
    AWS_S3_ENDPOINT_URL = _minio_endpoint                 # http://minio:9000 (внутри Docker)
    AWS_S3_FILE_OVERWRITE = False
    AWS_S3_URL_PROTOCOL = 'http:'
    AWS_S3_USE_SSL = False

    # SECURITY: приватный bucket + signed URLs
    # Bucket ACL = private: объекты НЕ доступны публично.
    # Каждая URL'а от Django содержит криптографическую подпись и expiration.
    # Без валидной подписи MinIO отдаёт 403.
    AWS_DEFAULT_ACL = 'private'
    AWS_QUERYSTRING_AUTH = True                             # генерируем pre-signed URL
    # TTL 7 дней: достаточно, чтобы открытые на выходных вкладки всё ещё
    # подгружали аватарки/превьюхи, но и не вечный grant при утечке URL.
    # Хорошо сочетается с регенерацией signed URL на каждом чтении сериалайзера.
    AWS_QUERYSTRING_EXPIRE = 7 * 24 * 3600                  # 7 дней

    # NOTE: AWS_S3_CUSTOM_DOMAIN намеренно не выставляем.
    # При signed URLs URL должен генерироваться boto3 (включая подпись).
    # AWS_S3_CUSTOM_DOMAIN обходит boto3 и ломает подпись.
    # Вместо этого наш кастомный storage-бэкенд переписывает внутренние Docker URL
    # на внешний endpoint (см. api/storage.py).

    STORAGES = {
        'default': {
            'BACKEND': 'api.storage.SecureMinIOStorage',   # кастомный бэкенд с переписыванием URL
        },
        'staticfiles': {
            'BACKEND': 'whitenoise.storage.CompressedStaticFilesStorage',
        },
    }
    MEDIA_URL = f'{MINIO_EXTERNAL_ENDPOINT}/{AWS_STORAGE_BUCKET_NAME}/'
else:
    # Локальная разработка без Docker: файловое хранилище
    STORAGES = {
        'default': {
            'BACKEND': 'django.core.files.storage.FileSystemStorage',
        },
        'staticfiles': {
            'BACKEND': 'whitenoise.storage.CompressedStaticFilesStorage',
        },
    }
    MEDIA_URL = '/media/'

MEDIA_ROOT = BASE_DIR / 'media'

# Лимиты загрузки (500 МБ)
DATA_UPLOAD_MAX_MEMORY_SIZE = 524288000
FILE_UPLOAD_MAX_MEMORY_SIZE = 524288000

DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'


# AUTH

AUTH_USER_MODEL = 'api.User'

AUTHENTICATION_BACKENDS = [
    # AxesStandaloneBackend ОБЯЗАН быть первым - он оборачивает все последующие
    # бэкенды и блокирует аутентификацию при превышении AXES_FAILURE_LIMIT.
    'axes.backends.AxesStandaloneBackend',
    'api.backends.EmailBackend',
]


# DJANGO REST FRAMEWORK

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': (
        'rest_framework_simplejwt.authentication.JWTAuthentication',
    ),
    'DEFAULT_PERMISSION_CLASSES': (
        'rest_framework.permissions.IsAuthenticated',
    ),
    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema',

    # Rate limiting (троттлинг)
    # Защищает от brute-force и злоупотребления API.
    # Анонимы: 30 req/min burst-лимит.
    # Залогиненные: 200 req/min sustained-лимит.
    # У auth-эндпоинтов дополнительный per-view throttle (см. views.py).
    'DEFAULT_THROTTLE_CLASSES': [
        'api.throttles.BurstRateThrottle',
        'api.throttles.SustainedRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'burst': '30/min',
        'sustained': '200/min',
        'login': '3/min',
        'register': '3/min',
        'upload': '5/min',
    },
}


# drf-spectacular (Swagger / OpenAPI)

SPECTACULAR_SETTINGS = {
    'TITLE': 'Attentio API',
    'DESCRIPTION': 'API of Attentio social media platform.',
    'VERSION': '1.0.0',
    'SERVE_INCLUDE_SCHEMA': False,
    'COMPONENT_SPLIT_REQUEST': True,
    'SCHEMA_PATH_PREFIX': '/api/',
    'TAGS': [
        {'name': 'Auth', 'description': 'Registration, login, logout, token refresh'},
        {'name': 'Profile', 'description': 'User profile'},
        {'name': 'Posts', 'description': 'Author posts (text, images, audio)'},
        {'name': 'Videos', 'description': 'Author videos (upload, tags)'},
        {'name': 'Feed', 'description': 'Content feed'},
    ],
}


# JWT (Simple JWT)
#
# Архитектура blacklist'а:
#
# Access-токены КОРОТКОЖИВУЩИЕ (15 мин) - stateless, не проверяются в БД.
# Даже если пользователь разлогинился, access-токен просто протухнет за 15 мин.
# Это сохраняет stateless-свойство.
#
# Refresh-токены ДОЛГОЖИВУЩИЕ (7 дней) и ОБЯЗАНЫ быть отзываемыми.
# Приложение token_blacklist хранит отозванные refresh-токены в PostgreSQL.
# Это стандартный подход, рекомендованный OWASP:
# - При logout: refresh-токен попадает в blacklist, новые access уже не выпустить.
# - При ротации: старый refresh-токен blacklist'ится - защита от replay-атак.
#
# Если сервер упадёт и перезапустится, blacklist цел в PostgreSQL.
# Пользователь НЕ теряет возможность разлогиниться - может всегда отозвать
# свой refresh-токен. Худший случай: уже выданный access-токен будет валиден
# ещё до 15 минут (приемлемый трейд-офф для stateless auth).

# CELERY - асинхронная очередь задач
#
# Архитектура:
#   Broker  = RabbitMQ (AMQP) - надёжная доставка с acknowledgements.
#   Backend = Redis - быстрый in-memory storage для статуса таски.
#   Worker  = отдельный контейнер с `celery -A attentio_django_backend worker`.
#
# Pipeline обработки видео (thumbnail, конвертация ffmpeg, предсказание дофамина)
# крутится асинхронно в Celery-воркере, освобождая gunicorn под HTTP-запросы.

CELERY_BROKER_URL = os.environ.get('CELERY_BROKER_URL', 'amqp://guest:guest@rabbitmq:5672//')
CELERY_RESULT_BACKEND = os.environ.get('CELERY_RESULT_BACKEND', 'redis://redis:6379/0')

CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TIMEZONE = 'UTC'

# Retry на старте при коннекте к брокеру (воркер ждёт готовности RabbitMQ)
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True

# Результат таски протухает через час (cleanup)
CELERY_RESULT_EXPIRES = 3600

# Late ack: ack отправляется ПОСЛЕ выполнения, а не до.
# Если воркер падает посреди таски, RabbitMQ передоставит сообщение.
CELERY_TASK_ACKS_LATE = True

# По одной таске за раз на процесс (обработка видео - CPU-heavy)
CELERY_WORKER_PREFETCH_MULTIPLIER = 1


SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=15),     # короткоживущий, stateless
    'REFRESH_TOKEN_LIFETIME': timedelta(days=7),
    'ROTATE_REFRESH_TOKENS': True,                       # новый refresh-токен на каждом refresh
    'BLACKLIST_AFTER_ROTATION': True,                    # старый refresh-токен в blacklist
    'AUTH_HEADER_TYPES': ('Bearer',),
    'UPDATE_LAST_LOGIN': True,
}
