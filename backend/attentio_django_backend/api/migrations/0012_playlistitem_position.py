from django.db import migrations, models


def init_positions(apps, schema_editor):
    """Заполняем position для существующих элементов в порядке -added_at:
    верхний элемент в плейлисте -> position=0, следующий 1, и так далее.
    После этого новые элементы будут вставаться в конец (max+1).
    """
    PlaylistItem = apps.get_model('api', 'PlaylistItem')
    Playlist = apps.get_model('api', 'Playlist')
    for pl in Playlist.objects.all():
        # Прежний порядок - по убыванию added_at (последний добавленный сверху).
        items = list(pl.items.order_by('-added_at'))
        for i, it in enumerate(items):
            it.position = float(i)
        if items:
            PlaylistItem.objects.bulk_update(items, ['position'])


def noop_reverse(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0011_playlists'),
    ]

    operations = [
        migrations.AddField(
            model_name='playlistitem',
            name='position',
            field=models.FloatField(db_index=True, default=0.0),
        ),
        migrations.RunPython(init_positions, noop_reverse),
        migrations.AlterModelOptions(
            name='playlistitem',
            options={'ordering': ['position', '-added_at']},
        ),
        # Старый индекс (playlist, added_at) больше не основной - заменим на (playlist, position).
        migrations.RemoveIndex(
            model_name='playlistitem',
            name='playlist_it_playlis_idx',
        ),
        migrations.AddIndex(
            model_name='playlistitem',
            index=models.Index(fields=['playlist', 'position'], name='playlist_it_playlis_pos_idx'),
        ),
    ]
