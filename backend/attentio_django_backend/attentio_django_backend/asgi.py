"""
ASGI-конфиг проекта

Экспортирует ASGI callable как module-level переменную ``application``.

Подробнее:
https://docs.djangoproject.com/en/6.0/howto/deployment/asgi/
"""

import os

from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'attentio_django_backend.settings')

application = get_asgi_application()
