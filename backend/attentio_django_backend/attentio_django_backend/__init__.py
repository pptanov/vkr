# Гарантируем, что Celery app загружается при старте Django,
# чтобы декораторы @shared_task использовали именно это приложение.
from .celery import app as celery_app

__all__ = ('celery_app',)
