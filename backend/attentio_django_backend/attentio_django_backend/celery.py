"""
Celery-приложение проекта

Broker:  RabbitMQ  (AMQP - индустриальный стандарт, надёжная доставка, acknowledgements)
Backend: Redis     (быстрое хранилище результатов для polling статусов)
"""

import logging
import os

from celery import Celery
from celery.signals import worker_ready

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'attentio_django_backend.settings')

app = Celery('attentio')

# Загружаем конфиг из Django settings, все Celery-ключи с префиксом CELERY_
app.config_from_object('django.conf:settings', namespace='CELERY')

# Автодискавер тасок во всех INSTALLED_APPS (api/tasks.py и т.д.)
app.autodiscover_tasks()


# Прогреваем ML-модель дофамина при старте воркера, чтобы первый аплоад видео
# не платил 100-500 мс на cold-start joblib.load.
# Дальше предсказания переиспользуют module-level singleton в api.dopamine.
@worker_ready.connect
def _preload_dopamine_model(**_kwargs):  # pragma: no cover - только side-effect
    try:
        from api.dopamine import _get_model
        _get_model()
    except Exception as e:
        logging.getLogger(__name__).warning('dopamine model preload failed: %s', e)
