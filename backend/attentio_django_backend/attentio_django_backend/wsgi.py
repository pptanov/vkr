"""
WSGI-конфиг для проекта attentio_django_backend.

Экспортирует WSGI callable как module-level переменную ``application``.

Подробнее:
https://docs.djangoproject.com/en/6.0/howto/deployment/wsgi/
"""

import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'attentio_django_backend.settings')

application = get_wsgi_application()
