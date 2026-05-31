"""
Классы пагинации для Attentio API.

CursorPagination - для лент (бесконечный скролл).
PageNumberPagination - для списков в админке/студии.
"""

from rest_framework.pagination import CursorPagination, PageNumberPagination


class FeedCursorPagination(CursorPagination):
    """
    Курсорная пагинация для публичной ленты.
    Эффективна на больших объёмах - без COUNT(*) и OFFSET.
    Клиент получает ссылку `next` на следующую страницу.
    """
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 50
    ordering = '-created_at'


class StandardPagination(PageNumberPagination):
    """
    Стандартная пагинация по номерам страниц для studio/admin.
    """
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100
