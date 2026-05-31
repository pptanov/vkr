"""
Конвертация загруженных видео в MP4 (H.264 + AAC) для совместимости с браузером.
Запускает ffmpeg в процессе и подменяет оригинальный файл в storage.
"""

import logging
import os
import subprocess
import tempfile

from django.core.files.base import ContentFile

logger = logging.getLogger(__name__)

# Расширения, которые браузер играет нативно (H.264 MP4, WebM VP8/VP9)
BROWSER_PLAYABLE = {'.mp4', '.webm'}

THUMBNAIL_QUALITY = '2'  # ffmpeg -q:v шкала (1=лучшее, 31=худшее)


def generate_thumbnail(video_instance):
    """Достаёт первый кадр видео в JPEG-превью через ffmpeg."""
    if not video_instance.video_file:
        return

    from django.core.files.storage import default_storage

    original_name = video_instance.video_file.name
    ext = os.path.splitext(original_name)[1] or '.mp4'

    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as src:
        src_path = src.name
        for chunk in default_storage.open(original_name).chunks():
            src.write(chunk)

    dst_path = src_path.rsplit('.', 1)[0] + '_thumb.jpg'

    try:
        # Жёстко тянем до Full HD по ширине (1920px) через Lanczos. Высота считается
        # автоматически, чтобы сохранить пропорции (-2 даёт чётное число под кодеки).
        # Маленькие источники апскейлятся, 4K+ - даунскейлятся; качество высокое
        # за счёт Lanczos и JPEG q:v 2.
        result = subprocess.run(
            [
                'ffmpeg', '-i', src_path,
                '-ss', '0', '-frames:v', '1',
                '-vf', 'scale=1920:-2:flags=lanczos',
                '-q:v', THUMBNAIL_QUALITY,
                '-y', dst_path,
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )

        if result.returncode != 0:
            logger.error('Thumbnail extraction failed: %s', result.stderr[-500:] if result.stderr else 'unknown')
            return

        from datetime import datetime
        now = datetime.now()
        thumb_name = f'videos/thumbnails/{now:%Y}/{now:%m}/{os.path.basename(original_name).rsplit(".", 1)[0]}.jpg'

        with open(dst_path, 'rb') as f:
            saved = default_storage.save(thumb_name, ContentFile(f.read()))

        video_instance.thumbnail.name = saved
        video_instance.save(update_fields=['thumbnail'])
        logger.info('Auto-generated thumbnail: %s', saved)

    except subprocess.TimeoutExpired:
        logger.error('Thumbnail ffmpeg timed out for %s', original_name)
    except Exception as e:
        logger.error('Thumbnail generation error: %s', e)
    finally:
        for p in (src_path, dst_path):
            try:
                os.unlink(p)
            except OSError:
                pass


def needs_conversion(filename: str) -> bool:
    ext = os.path.splitext(filename)[1].lower()
    return ext not in BROWSER_PLAYABLE


def convert_to_mp4(video_instance):
    """
    Если видео не играется в браузере - конвертируем в MP4 через ffmpeg.
    Меняет video_instance.video_file на месте.
    """
    if not video_instance.video_file:
        return

    original_name = video_instance.video_file.name
    if not needs_conversion(original_name):
        return

    logger.info('Converting %s to MP4...', original_name)

    from django.core.files.storage import default_storage

    # Качаем оригинал во временный файл
    with tempfile.NamedTemporaryFile(suffix=os.path.splitext(original_name)[1], delete=False) as src:
        src_path = src.name
        for chunk in video_instance.video_file.chunks():
            src.write(chunk)

    dst_path = src_path.rsplit('.', 1)[0] + '.mp4'

    try:
        result = subprocess.run(
            [
                'ffmpeg', '-i', src_path,
                '-c:v', 'libx264', '-preset', 'fast', '-crf', '23',
                '-c:a', 'aac', '-b:a', '128k',
                '-movflags', '+faststart',
                '-y', dst_path,
            ],
            capture_output=True,
            text=True,
            timeout=1800,  # максимум 30 минут
        )

        if result.returncode != 0:
            logger.error('ffmpeg failed: %s', result.stderr[-500:] if result.stderr else 'unknown')
            return

        # Заливаем сконвертированный файл
        new_name = original_name.rsplit('.', 1)[0] + '.mp4'
        with open(dst_path, 'rb') as f:
            saved_path = default_storage.save(new_name, ContentFile(f.read()))

        # Удаляем оригинал из storage
        try:
            default_storage.delete(original_name)
        except Exception:
            pass

        # Обновляем модель
        video_instance.video_file.name = saved_path
        video_instance.save(update_fields=['video_file'])
        logger.info('Converted to %s', saved_path)

    except subprocess.TimeoutExpired:
        logger.error('ffmpeg timed out for %s', original_name)
    except Exception as e:
        logger.error('Conversion error: %s', e)
    finally:
        for p in (src_path, dst_path):
            try:
                os.unlink(p)
            except OSError:
                pass
