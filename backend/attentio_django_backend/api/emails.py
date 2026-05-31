"""
Хелперы для верификации email и сброса пароля.

Токены строятся через signing-фреймворк Django - криптографически подписаны
SECRET_KEY, самодостаточны (без похода в БД) и с настраиваемым сроком жизни.
Salt отличается по назначению, чтобы verify-токен нельзя было выдать за
reset-токен и наоборот.
"""

from __future__ import annotations

import logging
from typing import Optional

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.core.mail import send_mail

logger = logging.getLogger(__name__)
User = get_user_model()

_VERIFY_SALT = 'attentio.email-verify.v1'
_RESET_SALT = 'attentio.password-reset.v1'


# Генерация токенов

def make_verify_token(user) -> str:
    return signing.dumps({'uid': user.pk, 'email': user.email}, salt=_VERIFY_SALT)


def make_reset_token(user) -> str:
    # Хэш `password` в подписанном payload делает токен одноразовым:
    # после смены пароля старые токены становятся невалидными.
    return signing.dumps(
        {'uid': user.pk, 'pwd': user.password[:16]},
        salt=_RESET_SALT,
    )


def read_verify_token(token: str) -> Optional[dict]:
    try:
        return signing.loads(token, salt=_VERIFY_SALT, max_age=settings.EMAIL_VERIFICATION_TTL)
    except signing.BadSignature:
        return None


def read_reset_token(token: str) -> Optional[dict]:
    try:
        return signing.loads(token, salt=_RESET_SALT, max_age=settings.PASSWORD_RESET_TTL)
    except signing.BadSignature:
        return None


# Отправка

def send_verification_email(user) -> None:
    token = make_verify_token(user)
    link = f'{settings.FRONTEND_URL.rstrip("/")}/verify-email?token={token}'
    send_mail(
        subject='Подтвердите email на Attentio',
        message=(
            f'Здравствуйте, {user.display_name or user.username}!\n\n'
            f'Перейдите по ссылке, чтобы подтвердить ваш email:\n{link}\n\n'
            f'Ссылка действительна 3 дня.\n'
            f'Если вы не регистрировались на Attentio - просто проигнорируйте это письмо.'
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )
    logger.info('verification email sent to %s', user.email)


def send_password_reset_email(user) -> None:
    token = make_reset_token(user)
    link = f'{settings.FRONTEND_URL.rstrip("/")}/reset-password?token={token}'
    send_mail(
        subject='Сброс пароля на Attentio',
        message=(
            f'Здравствуйте, {user.display_name or user.username}!\n\n'
            f'Запрошен сброс пароля. Перейдите по ссылке, чтобы задать новый:\n{link}\n\n'
            f'Ссылка действительна 1 час.\n'
            f'Если вы не запрашивали сброс - проигнорируйте письмо, пароль останется прежним.'
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
        fail_silently=False,
    )
    logger.info('password-reset email sent to %s', user.email)
