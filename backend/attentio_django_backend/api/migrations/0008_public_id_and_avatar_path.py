"""
Миграция 0008:
  1. User.avatar / cover_image: URLField -> CharField.
  2. Post / Video: добавляем `public_id` (11 символов, opaque id, unique).

По реализации:
  - Сначала заводим колонку как обычную (без unique), бэкфиллим значения
    через RunPython, и только потом ALTER на unique=True.
  - В PostgreSQL `unique=True` уже создаёт индекс, поэтому `db_index=True`
    не ставим (иначе получим дубль индекса и упадём).
"""

from django.db import migrations, models

from api.models import gen_public_id


def backfill_public_ids(apps, schema_editor):
    Post = apps.get_model('api', 'Post')
    Video = apps.get_model('api', 'Video')
    for model in (Post, Video):
        for obj in model.objects.all():
            while True:
                pid = gen_public_id()
                if not model.objects.filter(public_id=pid).exists():
                    break
            model.objects.filter(pk=obj.pk).update(public_id=pid)


def noop(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0007_video_duration_to_integer'),
    ]

    operations = [
        # User avatar/cover -> CharField
        migrations.AlterField(
            model_name='user',
            name='avatar',
            field=models.CharField(blank=True, max_length=500),
        ),
        migrations.AlterField(
            model_name='user',
            name='cover_image',
            field=models.CharField(blank=True, max_length=500),
        ),

        # Сначала заводим public_id как обычную колонку 
        migrations.AddField(
            model_name='post',
            name='public_id',
            field=models.CharField(default='', max_length=14),
            preserve_default=False,
        ),
        migrations.AddField(
            model_name='video',
            name='public_id',
            field=models.CharField(default='', max_length=14),
            preserve_default=False,
        ),

        # Бэкфиллим уникальными значениями.
        migrations.RunPython(backfill_public_ids, noop),

        # Теперь включаем uniqueness + ставим callable default для будущих вставок.
        migrations.AlterField(
            model_name='post',
            name='public_id',
            field=models.CharField(default=gen_public_id, max_length=14, unique=True),
        ),
        migrations.AlterField(
            model_name='video',
            name='public_id',
            field=models.CharField(default=gen_public_id, max_length=14, unique=True),
        ),
    ]
