"""
Кастомный MinIO/S3 storage backend с поддержкой подписанных URL.

Решает проблему сети в Docker: backend ходит в MinIO по
http://minio:9000 (внутренний адрес), а браузеру нужен
http://localhost:9000 (внешний). Этот backend переписывает
подписанные URL на внешний endpoint.
"""

from django.conf import settings
from storages.backends.s3boto3 import S3Boto3Storage


class SecureMinIOStorage(S3Boto3Storage):
    """
    Подкласс S3Boto3Storage, который выдаёт подписанные URL
    через внешний (доступный из браузера) endpoint MinIO.
    """

    def url(self, name, parameters=None, expire=None, http_method=None):
        url = super().url(name, parameters=parameters, expire=expire, http_method=http_method)
        # Подменяем внутренний Docker-хост на внешний URL
        internal = getattr(settings, 'AWS_S3_ENDPOINT_URL', '')
        external = getattr(settings, 'MINIO_EXTERNAL_ENDPOINT', '')
        if internal and external and internal != external:
            url = url.replace(internal, external)
        return url
