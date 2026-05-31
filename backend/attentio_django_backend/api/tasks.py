"""
Celery-задачи для асинхронной обработки видео.

Pipeline (выполняется последовательно в одной задаче):
  1. Генерация превью (ffmpeg, первый кадр)
  2. Конвертация в MP4 если нужно (ffmpeg, H.264 + AAC)
  3. Предсказание dopamine index (ML-модель)
  4. Обновление Video-модели результатами

Каждый шаг обёрнут в try/except, чтобы падение одного
не мешало выполнению остальных.
"""

import logging
import os
import tempfile

from celery import shared_task

logger = logging.getLogger(__name__)


@shared_task(
    bind=True,
    max_retries=2,
    default_retry_delay=30,
    acks_late=True,
    name='api.process_video',
)
def process_video(self, video_id: int):
    """
    Асинхронный pipeline обработки видео.
    Вызывается после того, как VideoCreateView сохранил загруженный файл.
    """
    from django.core.files.storage import default_storage
    from .models import Video

    try:
        video = Video.objects.get(pk=video_id)
    except Video.DoesNotExist:
        logger.error('process_video: Video %s does not exist', video_id)
        return {'status': 'error', 'detail': 'Video not found'}

    # Помечаем как processing
    Video.objects.filter(pk=video_id).update(
        processing_status=Video.ProcessingStatus.PROCESSING,
        processing_error='',
    )

    errors = []

    # Шаг 1: генерация превью
    if not video.thumbnail:
        try:
            from .video_convert import generate_thumbnail
            generate_thumbnail(video)
            video.refresh_from_db(fields=['thumbnail'])
            logger.info('process_video[%s]: thumbnail generated', video_id)
        except Exception as e:
            msg = f'Thumbnail generation failed: {e}'
            logger.warning('process_video[%s]: %s', video_id, msg)
            errors.append(msg)

    # Шаг 2: конвертация в MP4, играющийся в браузере
    try:
        from .video_convert import convert_to_mp4, needs_conversion
        if needs_conversion(video.video_file.name):
            convert_to_mp4(video)
            video.refresh_from_db(fields=['video_file'])
            logger.info('process_video[%s]: converted to MP4', video_id)
    except Exception as e:
        msg = f'MP4 conversion failed: {e}'
        logger.warning('process_video[%s]: %s', video_id, msg)
        errors.append(msg)

    # Шаг 3: предсказание dopamine index + извлечение длительности
    try:
        from .dopamine import predict_dopamine, _get_duration

        # Качаем из storage (MinIO/S3) во временный файл для анализа
        with tempfile.NamedTemporaryFile(suffix='.mp4', delete=False) as tmp:
            tmp_path = tmp.name
            with default_storage.open(video.video_file.name) as f:
                for chunk in f.chunks():
                    tmp.write(chunk)

        # Длительность в секундах (int) - форматирование для отображения на стороне вызывающего.
        try:
            dur_seconds = int(_get_duration(tmp_path) or 0)
            if dur_seconds > 0:
                Video.objects.filter(pk=video_id).update(duration=dur_seconds)
                logger.info('process_video[%s]: duration=%ds', video_id, dur_seconds)
        except Exception as e:
            logger.warning('process_video[%s]: duration extraction failed: %s', video_id, e)

        di = predict_dopamine(tmp_path)
        if di > 0:
            Video.objects.filter(pk=video_id).update(dopamine_index=di)
            logger.info('process_video[%s]: dopamine_index=%d', video_id, di)

        os.unlink(tmp_path)
    except Exception as e:
        msg = f'Dopamine prediction failed: {e}'
        logger.warning('process_video[%s]: %s', video_id, msg)
        errors.append(msg)
        # Чистим временный файл при ошибке
        try:
            os.unlink(tmp_path)
        except (OSError, NameError):
            pass

    # Финал
    Video.objects.filter(pk=video_id).update(
        processing_status=Video.ProcessingStatus.COMPLETED,
        processing_error='; '.join(errors) if errors else '',
    )

    logger.info(
        'process_video[%s]: completed (%d warnings)',
        video_id,
        len(errors),
    )
    return {
        'status': 'completed',
        'video_id': video_id,
        'warnings': errors,
    }
