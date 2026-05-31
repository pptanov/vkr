"""
Валидаторы паролей сверх стандартного набора Django.

HIBPRangeValidator использует range-query API HaveIBeenPwned - берём SHA-1
от пароля, отправляем только первые 5 hex-символов, а сервер возвращает все
скомпрометированные пароли с таким префиксом. Полный пароль наружу не уходит,
k-anonymity сохраняет приватность и при этом ловит 600M+ слитых паролей
(против ~20K в встроенном словаре Django).
"""

import hashlib
import logging

from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _

logger = logging.getLogger(__name__)

_HIBP_ENDPOINT = "https://api.pwnedpasswords.com/range/{prefix}"
_HIBP_TIMEOUT = 2.0  # держим тайм-аут жёстким - регистрация синхронная
_HIBP_MIN_COUNT = 10  # помечаем пароль только если утёк >= этого числа раз


class HIBPRangeValidator:
    """
    Отклоняет пароли, засветившиеся в HaveIBeenPwned, через k-anonymity range query.

    Fail-open: если HIBP API недоступен - пользователя не блокируем. Деплой
    Django не должен превращаться в кирпич только потому, что упал сторонний
    сервис. Встроенный CommonPasswordValidator всё равно отсечёт самое очевидное.
    """

    def __init__(self, min_count: int = _HIBP_MIN_COUNT):
        self.min_count = int(min_count)

    def validate(self, password, user=None):
        try:
            import requests
        except ImportError:
            return  # пакет не установлен: тихо пропускаем
        sha1 = hashlib.sha1(password.encode("utf-8")).hexdigest().upper()
        prefix, suffix = sha1[:5], sha1[5:]
        try:
            resp = requests.get(
                _HIBP_ENDPOINT.format(prefix=prefix),
                timeout=_HIBP_TIMEOUT,
                headers={"User-Agent": "Attentio-PasswordCheck/1.0"},
            )
            resp.raise_for_status()
        except Exception as e:
            # Fail-open: HIBP недоступен - пользователя не блокируем.
            logger.warning("HIBP check unreachable: %s", e)
            return

        for line in resp.text.splitlines():
            # NOTE: не разбираем в `_` - это перекроет gettext_lazy и
            # превратит вызов `_("...")` ниже в TypeError на горячем пути.
            line_suffix, _sep, count = line.strip().partition(":")
            if line_suffix == suffix:
                try:
                    n = int(count)
                except ValueError:
                    return
                if n >= self.min_count:
                    raise ValidationError(
                        _("This password has appeared in %(count)s known data "
                          "breaches. Please choose a different password."),
                        code="password_pwned",
                        params={"count": n},
                    )
                return

    def get_help_text(self):
        return _(
            "Your password must not appear in known data-breach compilations "
            "(checked against haveibeenpwned.com)."
        )
