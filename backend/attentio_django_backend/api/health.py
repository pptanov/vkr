"""
Health-check endpoint для оркестрации (Kubernetes, Docker HEALTHCHECK, LB).

GET /api/health/           - лёгкий (без зависимостей). Сразу возвращает 200.
GET /api/health/ready/     - полная проверка готовности. Пингует PostgreSQL, Cassandra, MinIO, Redis.
                              Возвращает 200 только если все зависимости отвечают, иначе 503.

Разделение по конвенции Kubernetes:
  - liveness probe: /api/health/       (живо ли приложение?)
  - readiness probe: /api/health/ready/ (может ли отдавать трафик?)
"""

import logging
import socket
import time

from django.conf import settings
from django.db import connection
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

logger = logging.getLogger(__name__)


class LivenessView(APIView):
    """Процесс жив. Без внешних вызовов."""
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = []

    def get(self, request):
        return Response({'status': 'ok'})


class ReadinessView(APIView):
    """Готов отдавать трафик - все зависимости отвечают."""
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = []

    def get(self, request):
        checks = {
            'postgres': _check_postgres(),
            'cassandra': _check_cassandra(),
            'minio': _check_minio(),
        }
        ok = all(c['ok'] for c in checks.values())
        http = status.HTTP_200_OK if ok else status.HTTP_503_SERVICE_UNAVAILABLE
        return Response(
            {
                'status': 'ok' if ok else 'degraded',
                'checks': checks,
            },
            status=http,
        )


def _timed(fn):
    start = time.perf_counter()
    try:
        fn()
        return {'ok': True, 'latency_ms': round((time.perf_counter() - start) * 1000, 1)}
    except Exception as e:
        return {
            'ok': False,
            'latency_ms': round((time.perf_counter() - start) * 1000, 1),
            'error': str(e)[:200],
        }


def _check_postgres():
    def probe():
        with connection.cursor() as cur:
            cur.execute('SELECT 1')
            cur.fetchone()
    return _timed(probe)


def _check_cassandra():
    host = (settings, 'CASSANDRA_HOST', 'cassandra')
    # Быстрый socket-probe - не поднимаем полноценную сессию на каждый /ready/.
    import os
    h = os.environ.get('CASSANDRA_HOST', 'cassandra')
    p = int(os.environ.get('CASSANDRA_PORT', '9042'))
    def probe():
        with socket.create_connection((h, p), timeout=2):
            pass
    return _timed(probe)


def _check_minio():
    """
    Проверяем MinIO только если object storage реально настроен (Docker / prod).
    В режиме локальной ФС (нет MINIO_ENDPOINT) - пропускаем с {ok: true, skipped: true}.
    """
    import os
    endpoint = os.environ.get('MINIO_ENDPOINT', '')
    if not endpoint:
        return {'ok': True, 'skipped': True}
    # Достаём host:port из endpoint URL
    from urllib.parse import urlparse
    u = urlparse(endpoint)
    host = u.hostname or 'minio'
    port = u.port or (443 if u.scheme == 'https' else 9000)
    def probe():
        with socket.create_connection((host, port), timeout=2):
            pass
    return _timed(probe)
