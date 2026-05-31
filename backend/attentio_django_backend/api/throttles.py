"""
Классы rate limiting (throttling) для API.

Защищают от брутфорса паролей, спама регистраций и общего злоупотребления API.
"""

from rest_framework.throttling import AnonRateThrottle, UserRateThrottle


class LoginRateThrottle(AnonRateThrottle):
    """
    Лимит на попытки логина.
    3 попытки логина в минуту с одного IP-адреса - защита от брутфорса.
    """
    rate = '3/min'
    scope = 'login'

class RegisterRateThrottle(AnonRateThrottle):
    """
    Лимит на регистрацию.
    3 регистрации в минуту с одного IP-адреса - защита от ботов.
    """
    rate = '3/min'
    scope = 'register'


class BurstRateThrottle(AnonRateThrottle):
    """
    Общая защита от всплесков для анонимов.
    30 запросов в минуту - против скрапинга и лёгкого DDoS.
    """
    rate = '30/min'
    scope = 'burst'
    

class SustainedRateThrottle(UserRateThrottle):
    """
    Постоянный лимит для авторизованных пользователей.
    200 запросов в минуту - щедро, но с потолком.
    """
    rate = '200/min'
    scope = 'sustained'


class UploadRateThrottle(UserRateThrottle):
    """
    Лимит на загрузку файлов (видео, изображения).
    5 загрузок в минуту - защита от злоупотребления хранилищем.
    """
    rate = '5/min'
    scope = 'upload'
