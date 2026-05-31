"""
Переводим Video.duration с CharField ("M:SS" / "H:MM:SS") в PositiveIntegerField (секунды).

Шаги:
  1. Заводим временную колонку `duration_int` (integer, default 0).
  2. Дата-миграция: парсим существующую строку в секунды.
  3. Сносим старую `duration` CharField.
  4. Переименовываем `duration_int` -> `duration`.

Двухшаговое переименование без потери данных, работает и в sqlite, и в postgres.
"""

from django.db import migrations, models


def _parse_to_seconds(s: str) -> int:
    s = (s or '').strip()
    if not s:
        return 0
    parts = s.split(':')
    try:
        parts = [int(p) for p in parts]
    except ValueError:
        return 0
    if len(parts) == 1:
        return parts[0]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    return 0


def forward(apps, schema_editor):
    Video = apps.get_model('api', 'Video')
    for v in Video.objects.all().only('id', 'duration'):
        secs = _parse_to_seconds(v.duration) if isinstance(v.duration, str) else 0
        if secs > 0:
            Video.objects.filter(pk=v.pk).update(duration_int=secs)


def backward(apps, schema_editor):
    # По возможности конвертим секунды обратно в "M:SS" или "H:MM:SS".
    Video = apps.get_model('api', 'Video')
    for v in Video.objects.all().only('id', 'duration_int'):
        n = int(v.duration_int or 0)
        if n <= 0:
            continue
        h, rem = divmod(n, 3600)
        m, s = divmod(rem, 60)
        txt = f'{h}:{m:02d}:{s:02d}' if h else f'{m}:{s:02d}'
        Video.objects.filter(pk=v.pk).update(duration=txt)


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0006_follow'),
    ]

    operations = [
        # 1. Добавляем новую integer-колонку
        migrations.AddField(
            model_name='video',
            name='duration_int',
            field=models.PositiveIntegerField(default=0),
        ),
        # 2. Бэкфиллим integer из строки
        migrations.RunPython(forward, backward),
        # 3. Сносим старую строковую колонку
        migrations.RemoveField(
            model_name='video',
            name='duration',
        ),
        # 4. Переименовываем новую колонку в финальное имя
        migrations.RenameField(
            model_name='video',
            old_name='duration_int',
            new_name='duration',
        ),
    ]
