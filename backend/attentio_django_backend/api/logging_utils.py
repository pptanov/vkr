"""
Структурированное логирование для Attentio.

- `JSONFormatter` - пишет каждую запись лога одной JSON-строкой.
  Совместим с Loki / ELK / CloudWatch / Datadog.
- `RequestIDMiddleware` - подхватывает входящий заголовок X-Request-ID (или
  генерирует новый), пробрасывает его в записи логов для корреляции.
"""

from __future__ import annotations

import json
import logging
import time
import uuid
from contextvars import ContextVar

# Контекст запроса - доступен из любой точки стека через current_request_id().
_request_id_ctx: ContextVar[str] = ContextVar('request_id', default='-')


def current_request_id() -> str:
    return _request_id_ctx.get()


class RequestIDFilter(logging.Filter):
    """Подмешивает текущий request_id в каждую запись лога."""
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = current_request_id()
        return True


class JSONFormatter(logging.Formatter):
    """
    Лог в виде одной JSON-строки с фиксированными ключами:
      ts, level, logger, message, request_id, + любые extras
    """
    _RESERVED = {
        'args', 'asctime', 'created', 'exc_info', 'exc_text', 'filename',
        'funcName', 'levelname', 'levelno', 'lineno', 'message', 'module',
        'msecs', 'msg', 'name', 'pathname', 'process', 'processName',
        'relativeCreated', 'stack_info', 'thread', 'threadName', 'taskName',
    }

    def format(self, record: logging.LogRecord) -> str:
        payload: dict = {
            'ts': time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime(record.created))
                  + f'.{int(record.msecs):03d}Z',
            'level': record.levelname,
            'logger': record.name,
            'message': record.getMessage(),
            'request_id': getattr(record, 'request_id', '-'),
        }
        if record.exc_info:
            payload['exception'] = self.formatException(record.exc_info)

        # Подбираем кастомные поля, переданные через logger.info("msg", extra={...})
        for key, value in record.__dict__.items():
            if key in self._RESERVED or key in payload or key == 'request_id':
                continue
            try:
                json.dumps(value)  # выкидываем то, что не сериализуется
                payload[key] = value
            except (TypeError, ValueError):
                payload[key] = repr(value)

        return json.dumps(payload, ensure_ascii=False)


class RequestIDMiddleware:
    """
    Django middleware: читает/назначает X-Request-ID, прокидывает в логи и в ответ.

    Подключается ДО всех чувствительных к логам middleware. Генерирует новый UUID4
    если клиент не передал свой - клиенты и обратные прокси смогут отслеживать
    один запрос через весь стек.
    """
    HEADER_IN = 'HTTP_X_REQUEST_ID'
    HEADER_OUT = 'X-Request-ID'

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        rid = request.META.get(self.HEADER_IN) or str(uuid.uuid4())
        token = _request_id_ctx.set(rid)
        try:
            request.request_id = rid
            response = self.get_response(request)
        finally:
            _request_id_ctx.reset(token)
        response[self.HEADER_OUT] = rid
        return response


def client_ip(request) -> str:
    """Достаёт настоящий IP клиента, учитывая возможный обратный прокси."""
    xff = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if xff:
        return xff.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', '-')


class OriginCheckMiddleware:
    """
    Defence-in-depth защита от CSRF для JWT-запросов, меняющих состояние.

    Для любого POST/PUT/PATCH/DELETE с `Bearer`-токеном проверяем, что
    Origin (или Referer как fallback) есть в whitelist фронтов. Это блокирует
    cross-site JS, который пытается ездить на залогиненной сессии, даже если
    атакующий каким-то образом достал access-токен. SameSite=Lax refresh-кука
    закрывает refresh-сторону, а это закрывает access-сторону.

    Безопасные методы (GET/HEAD/OPTIONS) пропускаем - они не должны менять состояние.
    """

    UNSAFE_METHODS = {'POST', 'PUT', 'PATCH', 'DELETE'}

    def __init__(self, get_response):
        self.get_response = get_response
        from django.conf import settings
        # Доверенные origin: CORS whitelist + ALLOWED_HOSTS в виде URL.
        origins = set(getattr(settings, 'CORS_ALLOWED_ORIGINS', []) or [])
        for h in getattr(settings, 'ALLOWED_HOSTS', []) or []:
            if h == '*':
                continue
            origins.add(f'http://{h}')
            origins.add(f'https://{h}')
        self._trusted = {o.rstrip('/') for o in origins}

    def __call__(self, request):
        if self._needs_check(request):
            origin = (request.META.get('HTTP_ORIGIN') or '').rstrip('/')
            referer = request.META.get('HTTP_REFERER', '')
            ref_origin = ''
            if referer:
                from urllib.parse import urlparse
                p = urlparse(referer)
                if p.scheme and p.netloc:
                    ref_origin = f'{p.scheme}://{p.netloc}'
            incoming = origin or ref_origin
            if incoming and incoming not in self._trusted:
                from django.http import HttpResponseForbidden
                return HttpResponseForbidden('Origin not allowed.')
        return self.get_response(request)

    def _needs_check(self, request) -> bool:
        if request.method not in self.UNSAFE_METHODS:
            return False
        # Применяем только к API-запросам с Bearer; у session-auth уже есть CSRF.
        auth = request.META.get('HTTP_AUTHORIZATION', '')
        return auth.startswith('Bearer ')
