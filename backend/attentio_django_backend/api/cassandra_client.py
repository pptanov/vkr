"""
Cassandra-клиент для высоконагруженных данных: лайки, комментарии, saved-контент.

Используем cassandra-driver напрямую (не через Django ORM).
Ленивый singleton-коннекшн - создаётся при первом обращении, с retry и
exponential backoff, чтобы медленно стартующая Cassandra не убила backend насовсем.
"""

import logging
import os
import random
import time
import uuid
from datetime import datetime, timezone

from cassandra.cluster import Cluster, NoHostAvailable
from cassandra.query import SimpleStatement

logger = logging.getLogger(__name__)

_session = None
_CONNECT_MAX_ATTEMPTS = int(os.environ.get('CASSANDRA_CONNECT_ATTEMPTS', '6'))
_CONNECT_BASE_DELAY = float(os.environ.get('CASSANDRA_CONNECT_BASE_DELAY', '1.5'))


def _get_session():
    """Ленивая singleton-сессия Cassandra с retry и exponential backoff."""
    global _session
    if _session is not None:
        return _session

    host = os.environ.get('CASSANDRA_HOST', 'cassandra')
    port = int(os.environ.get('CASSANDRA_PORT', '9042'))
    keyspace = os.environ.get('CASSANDRA_KEYSPACE', 'attentio')

    last_exc = None
    for attempt in range(1, _CONNECT_MAX_ATTEMPTS + 1):
        try:
            # В проде включаем TLS через ssl_context:
            #   import ssl
            #   ctx = ssl.create_default_context(cafile='/etc/ssl/cassandra-ca.pem')
            #   ctx.load_cert_chain('/etc/ssl/client.pem', '/etc/ssl/client.key')
            #   Cluster([host], port=port, ssl_context=ctx)
            # плюс аутентификация через PlainTextAuthProvider.
            cluster = Cluster([host], port=port, connect_timeout=5)
            _session = cluster.connect(keyspace)
            _ensure_lookup_tables(_session)
            logger.info(
                'Connected to Cassandra keyspace %s at %s:%s (attempt %d)',
                keyspace, host, port, attempt,
            )
            return _session
        except (NoHostAvailable, Exception) as exc:
            last_exc = exc
            if attempt >= _CONNECT_MAX_ATTEMPTS:
                break
            # Exponential backoff с jitter: 1.5s, 3s, 6s, 12s, 24s
            delay = _CONNECT_BASE_DELAY * (2 ** (attempt - 1))
            delay = min(delay, 30.0) + random.uniform(0, 0.5)
            logger.warning(
                'Cassandra connect attempt %d/%d failed (%s); retrying in %.1fs',
                attempt, _CONNECT_MAX_ATTEMPTS, type(exc).__name__, delay,
            )
            time.sleep(delay)

    logger.error('Cassandra connection failed after %d attempts', _CONNECT_MAX_ATTEMPTS)
    raise last_exc if last_exc else RuntimeError('Cassandra unreachable')


def _reset_session():
    """Сбрасываем кэшированную сессию, чтобы следующий вызов попробовал заново."""
    global _session
    if _session is not None:
        try:
            _session.shutdown()
        except Exception:
            pass
    _session = None


_lookup_table_ready = False


def _ensure_lookup_tables(session):
    """
    Идемпотентная миграция схемы для lookup-таблицы comment-by-id.
    Выполняется один раз на процесс при получении первой сессии. Безопасно
    вызывать многократно: CREATE TABLE IF NOT EXISTS ничего не делает, если таблица есть.
    """
    global _lookup_table_ready
    if _lookup_table_ready:
        return
    session.execute(
        "CREATE TABLE IF NOT EXISTS content_comments_by_id ("
        "comment_id TIMEUUID PRIMARY KEY, "
        "content_type TEXT, object_id INT, author_id INT, text TEXT, "
        "created_at TIMESTAMP"
        ")"
    )
    _lookup_table_ready = True


# Лайки

def add_like(content_type: str, object_id: int, user_id: int):
    """Добавить лайк. Пишем в обе таблицы - content_likes и user_likes."""
    session = _get_session()
    now = datetime.now(timezone.utc)
    session.execute(
        "INSERT INTO content_likes (content_type, object_id, user_id, created_at) "
        "VALUES (%s, %s, %s, %s)",
        (content_type, object_id, user_id, now),
    )
    session.execute(
        "INSERT INTO user_likes (user_id, created_at, content_type, object_id) "
        "VALUES (%s, %s, %s, %s)",
        (user_id, now, content_type, object_id),
    )


def remove_like(content_type: str, object_id: int, user_id: int):
    """Удаляет лайк из обеих таблиц."""
    session = _get_session()
    row = session.execute(
        "SELECT created_at FROM content_likes "
        "WHERE content_type=%s AND object_id=%s AND user_id=%s",
        (content_type, object_id, user_id),
    ).one()
    if row:
        session.execute(
            "DELETE FROM user_likes "
            "WHERE user_id=%s AND created_at=%s AND content_type=%s AND object_id=%s",
            (user_id, row.created_at, content_type, object_id),
        )
    session.execute(
        "DELETE FROM content_likes "
        "WHERE content_type=%s AND object_id=%s AND user_id=%s",
        (content_type, object_id, user_id),
    )


def check_user_liked(content_type: str, object_id: int, user_id: int) -> bool:
    """Проверяет, лайкнул ли пользователь конкретный контент."""
    session = _get_session()
    row = session.execute(
        "SELECT user_id FROM content_likes "
        "WHERE content_type=%s AND object_id=%s AND user_id=%s",
        (content_type, object_id, user_id),
    ).one()
    return row is not None


def bulk_check_liked(content_type: str, object_ids: list, user_id: int) -> set:
    """
    Проверяет, какие из объектов пользователь лайкнул. Один запрос на объект,
    но батчим в Python, чтобы убрать N+1 в сериализаторах.
    Возвращает множество лайкнутых object_id.
    """
    if not object_ids or not user_id:
        return set()
    session = _get_session()
    liked = set()
    # Partition key у content_likes - (content_type, object_id), так что каждый
    # запрос - это эффективный point-lookup, без ALLOW FILTERING.
    for oid in object_ids:
        row = session.execute(
            "SELECT user_id FROM content_likes "
            "WHERE content_type=%s AND object_id=%s AND user_id=%s",
            (content_type, oid, user_id),
        ).one()
        if row is not None:
            liked.add(oid)
    return liked


def bulk_check_saved(content_type: str, object_ids: list, user_id: int) -> set:
    """
    Проверяет, какие объекты пользователь сохранил - пакетный lookup.
    Возвращает множество сохранённых object_id.
    """
    if not object_ids or not user_id:
        return set()
    session = _get_session()
    saved = set()
    for oid in object_ids:
        row = session.execute(
            "SELECT user_id FROM content_saved "
            "WHERE content_type=%s AND object_id=%s AND user_id=%s",
            (content_type, oid, user_id),
        ).one()
        if row is not None:
            saved.add(oid)
    return saved


def get_user_likes(user_id: int, limit: int = 20, before_ts=None):
    """
    Лайки пользователя с курсорной пагинацией.
    - limit: размер страницы (по умолчанию 20)
    - before_ts: datetime-курсор: возвращаем только лайки старше этого
    Возвращает (rows, next_cursor), где next_cursor - created_at последней
    строки или None, если страниц больше нет.
    """
    session = _get_session()
    if before_ts:
        rows = session.execute(
            SimpleStatement(
                "SELECT content_type, object_id, created_at FROM user_likes "
                "WHERE user_id=%s AND created_at < %s LIMIT %s"
            ),
            (user_id, before_ts, limit),
        )
    else:
        rows = session.execute(
            SimpleStatement(
                "SELECT content_type, object_id, created_at FROM user_likes "
                "WHERE user_id=%s LIMIT %s"
            ),
            (user_id, limit),
        )
    result = list(rows)
    next_cursor = result[-1].created_at.isoformat() if result else None
    return result, next_cursor


# Комментарии

def add_comment(content_type: str, object_id: int, author_id: int, text: str):
    """
    Добавить комментарий. Возвращает (comment_id, created_at).

    Dual-write: основная таблица (ключ под фид-запросы по content_type+object_id)
    И lookup-таблица (ключ по comment_id для O(1) point-запросов).
    """
    session = _get_session()
    comment_id = uuid.uuid1()
    now = datetime.now(timezone.utc)
    session.execute(
        "INSERT INTO content_comments "
        "(content_type, object_id, comment_id, author_id, text, created_at) "
        "VALUES (%s, %s, %s, %s, %s, %s)",
        (content_type, object_id, comment_id, author_id, text, now),
    )
    session.execute(
        "INSERT INTO content_comments_by_id "
        "(comment_id, content_type, object_id, author_id, text, created_at) "
        "VALUES (%s, %s, %s, %s, %s, %s)",
        (comment_id, content_type, object_id, author_id, text, now),
    )
    return comment_id, now


def delete_comment(content_type: str, object_id: int, comment_id: str, created_at):
    """Удаляет комментарий из основной и lookup-таблицы."""
    session = _get_session()
    if isinstance(comment_id, str):
        comment_id = uuid.UUID(comment_id)
    session.execute(
        "DELETE FROM content_comments "
        "WHERE content_type=%s AND object_id=%s AND created_at=%s AND comment_id=%s",
        (content_type, object_id, created_at, comment_id),
    )
    session.execute(
        "DELETE FROM content_comments_by_id WHERE comment_id=%s",
        (comment_id,),
    )


def get_comment(content_type: str, object_id: int, comment_id: str):
    """
    O(1) point-lookup по comment_id через денормализованную lookup-таблицу.
    Один partition-запрос - никаких сканов, ALLOW FILTERING и линейного поиска
    в Python. Масштабируется на миллиарды комментариев.

    Аргументы `content_type` / `object_id` оставлены для совместимости API, но
    дополнительно сверяются - если кто-то передал чужие id, возвращаем None,
    а не комментарий от другого объекта.
    """
    session = _get_session()
    if isinstance(comment_id, str):
        comment_id = uuid.UUID(comment_id)
    rows = session.execute(
        "SELECT comment_id, author_id, text, created_at, content_type, object_id "
        "FROM content_comments_by_id WHERE comment_id=%s",
        (comment_id,),
    )
    row = rows.one()
    if row is None:
        return None
    if row.content_type != content_type or row.object_id != object_id:
        return None
    return row


def get_comments_for_content(content_type: str, object_id: int, limit: int = 50, before_ts=None):
    """
    Свежие комментарии к объекту. Курсорная пагинация по `created_at`.

    Возвращает (rows, next_cursor). `next_cursor` - ISO-8601 timestamp, его
    клиент передаёт как `before_ts` для следующей страницы; None, если страница
    последняя. Жёсткий потолок - 100 за запрос.
    """
    session = _get_session()
    limit = min(max(1, int(limit)), 100)
    if before_ts is not None:
        rows = session.execute(
            "SELECT comment_id, author_id, text, created_at FROM content_comments "
            "WHERE content_type=%s AND object_id=%s AND created_at<%s LIMIT %s",
            (content_type, object_id, before_ts, limit + 1),
        )
    else:
        rows = session.execute(
            "SELECT comment_id, author_id, text, created_at FROM content_comments "
            "WHERE content_type=%s AND object_id=%s LIMIT %s",
            (content_type, object_id, limit + 1),
        )
    items = list(rows)
    next_cursor = None
    if len(items) > limit:
        items = items[:limit]
        next_cursor = items[-1].created_at.isoformat()
    return items, next_cursor


# Saved-контент

def add_saved(content_type: str, object_id: int, user_id: int):
    """Сохранить контент для пользователя. Пишем в обе таблицы."""
    session = _get_session()
    now = datetime.now(timezone.utc)
    session.execute(
        "INSERT INTO content_saved (content_type, object_id, user_id, created_at) "
        "VALUES (%s, %s, %s, %s)",
        (content_type, object_id, user_id, now),
    )
    session.execute(
        "INSERT INTO user_saved (user_id, created_at, content_type, object_id) "
        "VALUES (%s, %s, %s, %s)",
        (user_id, now, content_type, object_id),
    )


def remove_saved(content_type: str, object_id: int, user_id: int):
    """Удаляет сохранённый контент из обеих таблиц."""
    session = _get_session()
    row = session.execute(
        "SELECT created_at FROM content_saved "
        "WHERE content_type=%s AND object_id=%s AND user_id=%s",
        (content_type, object_id, user_id),
    ).one()
    if row:
        session.execute(
            "DELETE FROM user_saved "
            "WHERE user_id=%s AND created_at=%s AND content_type=%s AND object_id=%s",
            (user_id, row.created_at, content_type, object_id),
        )
    session.execute(
        "DELETE FROM content_saved "
        "WHERE content_type=%s AND object_id=%s AND user_id=%s",
        (content_type, object_id, user_id),
    )


def check_user_saved(content_type: str, object_id: int, user_id: int) -> bool:
    """Проверяет, сохранил ли пользователь конкретный контент."""
    session = _get_session()
    row = session.execute(
        "SELECT user_id FROM content_saved "
        "WHERE content_type=%s AND object_id=%s AND user_id=%s",
        (content_type, object_id, user_id),
    ).one()
    return row is not None


def get_user_saved(user_id: int, limit: int = 20, before_ts=None):
    """
    Сохранённый контент пользователя с курсорной пагинацией.
    - limit: размер страницы (по умолчанию 20)
    - before_ts: datetime-курсор: только сохранения старше этого
    Возвращает (rows, next_cursor).
    """
    session = _get_session()
    if before_ts:
        rows = session.execute(
            SimpleStatement(
                "SELECT content_type, object_id, created_at FROM user_saved "
                "WHERE user_id=%s AND created_at < %s LIMIT %s"
            ),
            (user_id, before_ts, limit),
        )
    else:
        rows = session.execute(
            SimpleStatement(
                "SELECT content_type, object_id, created_at FROM user_saved "
                "WHERE user_id=%s LIMIT %s"
            ),
            (user_id, limit),
        )
    result = list(rows)
    next_cursor = result[-1].created_at.isoformat() if result else None
    return result, next_cursor


# Views (антифрод: не больше 5 на одного зрителя за 24 часа на объект)

def record_view(content_type: str, object_id: int, viewer_id: str) -> bool:
    """Запись просмотра. True, если засчитан (в пределах лимита 5/24ч)."""
    session = _get_session()
    rows = session.execute(
        "SELECT viewed_at FROM content_views "
        "WHERE content_type=%s AND object_id=%s AND viewer_id=%s",
        (content_type, object_id, viewer_id),
    )
    if sum(1 for _ in rows) >= 5:
        return False
    now = datetime.now(timezone.utc)
    session.execute(
        "INSERT INTO content_views (content_type, object_id, viewer_id, viewed_at) "
        "VALUES (%s, %s, %s, %s)",
        (content_type, object_id, viewer_id, now),
    )
    return True
