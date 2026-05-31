"""
Рантайм-предсказание dopamine index для загруженных видео.
Использует предобученную модель из ml/dopamine_model.joblib.

Извлекаемые фичи (всего 12):
  Legacy 6 - то, что ест текущая прод-модель:
    duration, cuts_per_min, avg_brightness, avg_saturation, avg_motion,
    rms_loudness
  Новые 6 - считаются и логируются, чтобы будущая переобученная модель
  могла подхватить их без изменения pipeline:
    color_entropy, flow_pan_magnitude, flow_zoom_signal, flow_std,
    face_jump_rate, faces_per_frame

Когда модель переобучат на 12-фичевый вектор, переключаем
PREDICT_FEATURES на FEATURE_ORDER_V2 (смотри внизу файла) - всё остальное
работает без изменений.
"""

import logging
import os
import re
import subprocess
import tempfile

import cv2
import numpy as np

logger = logging.getLogger(__name__)

_model = None
MODEL_PATH = os.path.join(os.path.dirname(__file__), '..', 'ml', 'dopamine_model.joblib')

# Схемы фич

# Шесть фич, на которых обучалась задеплоенная модель - в точности в том порядке,
# который использовался в обучающем скрипте. Не переставляйте.
FEATURE_ORDER_V1 = (
    'duration',
    'cuts_per_min',
    'avg_brightness',
    'avg_saturation',
    'avg_motion',
    'rms_loudness',
)

# Расширенный набор из 12 фич - для использования после переобучения на
# расширенном датасете. Держим тут как стабильную схему, чтобы скрипты сбора
# данных и будущий inference сходились в порядке.
FEATURE_ORDER_V2 = FEATURE_ORDER_V1 + (
    'color_entropy',
    'flow_pan_magnitude',
    'flow_zoom_signal',
    'flow_std',
    'face_jump_rate',
    'faces_per_frame',
)

# Какую схему ждёт задеплоенный .joblib. После переобучения переключить на V2.
PREDICT_FEATURES = FEATURE_ORDER_V1


def _get_model():
    global _model
    if _model is not None:
        return _model
    import joblib
    if not os.path.exists(MODEL_PATH):
        logger.warning('Dopamine model not found at %s', MODEL_PATH)
        return None
    _model = joblib.load(MODEL_PATH)
    logger.info('Loaded dopamine model from %s', MODEL_PATH)
    return _model


def _ffmpeg_bin():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return 'ffmpeg'


def _get_duration(path):
    try:
        r = subprocess.run([_ffmpeg_bin(), '-i', path], capture_output=True, text=True, timeout=15)
        m = re.search(r'Duration:\s*(\d+):(\d+):(\d+)\.(\d+)', r.stderr)
        if m:
            h, mi, s, ms = m.groups()
            return int(h) * 3600 + int(mi) * 60 + int(s) + int(ms) / 100
    except Exception:
        pass
    try:
        cap = cv2.VideoCapture(path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        frames = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        cap.release()
        if fps > 0 and frames > 0:
            return frames / fps
    except Exception:
        pass
    return 0


# Детектор лиц - ленивый singleton Haar cascade

_face_cascade = None


def _get_face_cascade():
    """
    Лениво грузим встроенный в OpenCV Haar frontal face classifier. Быстрый
    (~5 мс на 320×180), без лишних зависимостей и достаточный для сигнала
    "где главный объект". Профильные лица пропускает - это не страшно, нам
    нужно только относительное сравнение между видео.
    """
    global _face_cascade
    if _face_cascade is not None:
        return _face_cascade
    cascade_path = os.path.join(
        cv2.data.haarcascades, 'haarcascade_frontalface_default.xml'
    )
    if not os.path.exists(cascade_path):
        logger.warning('Haar cascade not found at %s: face features disabled', cascade_path)
        return None
    _face_cascade = cv2.CascadeClassifier(cascade_path)
    if _face_cascade.empty():
        logger.warning('Haar cascade loaded but empty')
        _face_cascade = None
    return _face_cascade


def _detect_faces(gray_det):
    """
    Возвращает список (cx_norm, cy_norm, size_norm) для каждого лица,
    найденного в grayscale-кадре. Координаты в [0, 1], размер - max(w, h)/H.
    """
    cascade = _get_face_cascade()
    if cascade is None:
        return []
    h, w = gray_det.shape[:2]
    try:
        rects = cascade.detectMultiScale(
            gray_det,
            scaleFactor=1.2,
            minNeighbors=4,
            minSize=(24, 24),
        )
    except cv2.error:
        return []
    out = []
    for (x, y, fw, fh) in rects:
        cx = (x + fw / 2.0) / w
        cy = (y + fh / 2.0) / h
        size = max(fw, fh) / h
        out.append((cx, cy, size))
    return out


# Хелперы для фич

def _color_entropy(hsv):
    """
    Энтропия Шеннона по 2D гистограмме Hue×Saturation. Однородная палитра -
    низкая энтропия; пикселизованное, контрастное, разноцветное TikTok-style -
    высокая. От величины насыщенности НЕ зависит (это не дубликат avg_saturation).
    """
    # 16 бинов по H (0-180), 8 по S (0-256): гистограмма из 128 ячеек.
    hist = cv2.calcHist([hsv], [0, 1], None, [16, 8], [0, 180, 0, 256])
    flat = hist.flatten()
    total = flat.sum()
    if total <= 0:
        return 0.0
    p = flat / total
    p = p[p > 0]  # защита от log(0)
    return float(-np.sum(p * np.log2(p)))


def _optical_flow_stats(prev_gray, cur_gray):
    """
    Плотный Farneback flow: возвращает (pan_magnitude, zoom_signal, flow_std).

    pan_magnitude - длина среднего (dx, dy). Травеллинги камеры.
    zoom_signal   - средняя радиальная компонента (>0 zoom-in, <0 zoom-out).
                    TikTok-эффект "punch zoom" даёт высокий показатель.
    flow_std      - суммарное std по dx, dy. Низкое = когерентное движение
                    камеры; высокое = независимое движение объектов (live,
                    толпа, спорт).
    """
    # Farneback ждёт uint8; наши сэмплы - float (для diff), приводим.
    p = prev_gray.astype(np.uint8)
    c = cur_gray.astype(np.uint8)
    try:
        flow = cv2.calcOpticalFlowFarneback(
            p, c, None,
            0.5,  # pyr_scale
            3,    # levels
            15,   # winsize
            3,    # iterations
            5,    # poly_n
            1.2,  # poly_sigma
            0,    # flags
        )
    except cv2.error:
        return 0.0, 0.0, 0.0

    dx = flow[..., 0]
    dy = flow[..., 1]

    mean_dx = float(dx.mean())
    mean_dy = float(dy.mean())
    pan_mag = float(np.sqrt(mean_dx * mean_dx + mean_dy * mean_dy))

    H, W = dx.shape
    cy, cx = H / 2.0, W / 2.0
    y_idx, x_idx = np.indices((H, W), dtype=np.float32)
    # Радиальная компонента: положительная, если вектор смотрит наружу из центра.
    radial = (x_idx - cx) * dx + (y_idx - cy) * dy
    # Нормализуем по размеру кадра, чтобы zoom_signal был scale-invariant.
    zoom_signal = float(radial.mean() / max(H * W, 1))

    flow_std = float(np.sqrt(dx.var() + dy.var()))
    return pan_mag, zoom_signal, flow_std


# План сэмплинга (как и раньше - не трогать без переобучения)

def _sampling_plan(duration_s: float) -> tuple[int, float]:
    """
    Подбирает плотность сэмплинга по длительности видео. Возвращает
    (target_frame_count, seconds_between_samples).
    """
    if duration_s <= 30:
        return 60, 0.5
    if duration_s < 180:
        return 90, 1.0
    if duration_s < 900:
        return 100, 1.0
    if duration_s < 3600:
        return 80, 1.0
    return 60, 1.0


def _prepare_frame(frame_bgr):
    """
    Из одного BGR-кадра делаем три нужных представления:
      small_hsv (160×90) - яркость / насыщенность / colour entropy
      small_gray (160×90, float) - катсы / движение / optical flow
      det_gray (320×180) - детекция лиц (нужно чуть больше разрешения,
                            чтобы ловить лица меньше 15% высоты кадра)
    """
    small = cv2.resize(frame_bgr, (160, 90))
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    gray_small = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).astype(float)
    det = cv2.resize(frame_bgr, (320, 180))
    gray_det = cv2.cvtColor(det, cv2.COLOR_BGR2GRAY)
    return hsv, gray_small, gray_det


def _sample_frames(cap, duration_s: float, fps: float):
    """
    Yield (hsv, gray_small, gray_det, t_seconds, is_adjacent_to_prev).

    `t_seconds` - приблизительная метка времени сэмпла внутри видео.
                  face_jump_rate использует её, чтобы превратить разницу
                  позиций в физически осмысленную скорость (пикс/сек).
    """
    target, spacing = _sampling_plan(duration_s)
    fps = fps if fps > 0 else 25

    # Ветка для короткого формата
    if duration_s <= 30:
        step = max(1, int(round(fps * spacing)))
        idx = 0
        produced = 0
        first_in_burst = True
        while produced < target:
            ret, frame = cap.read()
            if not ret:
                return
            if idx % step == 0:
                hsv, gray_small, gray_det = _prepare_frame(frame)
                t = idx / fps
                yield hsv, gray_small, gray_det, t, not first_in_burst
                first_in_burst = False
                produced += 1
            idx += 1
        return

    # Ветка для длинного формата: сегментированные seek, пара anchor + ещё один кадр через секунду
    pairs = max(1, target // 2)
    skip_frames = max(1, int(round(fps * spacing)))
    for s in range(pairs):
        t_ms = duration_s * 1000.0 * (s + 0.5) / pairs
        cap.set(cv2.CAP_PROP_POS_MSEC, t_ms)
        ret, frame = cap.read()
        if not ret:
            continue
        hsv1, gs1, gd1 = _prepare_frame(frame)
        yield hsv1, gs1, gd1, t_ms / 1000.0, False  # якорь
        for _ in range(skip_frames - 1):
            if cap.grab() is False:
                break
        ret, frame = cap.read()
        if not ret:
            continue
        hsv2, gs2, gd2 = _prepare_frame(frame)
        yield hsv2, gs2, gd2, t_ms / 1000.0 + spacing, True


# Основной экстрактор фич - возвращает dict из 12 значений

def _extract_all_features(path):
    """
    Достаёт все 12 фич в виде dict. None при сбое.
    Старые 6 ключей лежат в FEATURE_ORDER_V1, новые 6 - в FEATURE_ORDER_V2.
    """
    dur = _get_duration(path)

    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        return None
    fps = cap.get(cv2.CAP_PROP_FPS) or 25

    # Аккумуляторы для legacy-фич
    bri, sat, diffs = [], [], []

    # Аккумуляторы для новых фич
    entropies = []
    flow_pans, flow_zooms, flow_stds = [], [], []
    face_counts = []
    # Для jump-rate: (x, y, t) крупнейшего лица в каждом сэмпле, где оно есть.
    # Jump'ы считаются между соседними сэмплами, в которых лицо было в обоих.
    face_positions = []  # list of (cx, cy, t)

    prev_gray_small = None
    for hsv, gray_small, gray_det, t, adjacent in _sample_frames(cap, dur, fps):
        # Legacy
        bri.append(float(hsv[:, :, 2].mean()))
        sat.append(float(hsv[:, :, 1].mean()))
        if adjacent and prev_gray_small is not None:
            diffs.append(float(np.abs(gray_small - prev_gray_small).mean()))

        # Новое: colour entropy
        entropies.append(_color_entropy(hsv))

        # Новое: optical flow (только между соседними парами)
        if adjacent and prev_gray_small is not None:
            pan, zoom, fstd = _optical_flow_stats(prev_gray_small, gray_small)
            flow_pans.append(pan)
            flow_zooms.append(zoom)
            flow_stds.append(fstd)

        # Новое: детекция лиц
        faces = _detect_faces(gray_det)
        face_counts.append(len(faces))
        if faces:
            # Самое крупное лицо = основной объект
            cx, cy, _sz = max(faces, key=lambda f: f[2])
            face_positions.append((cx, cy, t))

        prev_gray_small = gray_small
    cap.release()

    # Агрегации: legacy
    avg_bri = float(np.mean(bri)) if bri else 128.0
    avg_sat = float(np.mean(sat)) if sat else 128.0
    avg_motion = float(np.mean(diffs)) if diffs else 0.0

    cpm = 0.0
    if diffs:
        thresh = np.mean(diffs) + 2 * np.std(diffs)
        cuts = int(sum(1 for d in diffs if d > thresh))
        spacing_s = 0.5 if dur <= 30 else 1.0
        analysed_min = max(len(diffs) * spacing_s / 60.0, 0.1)
        cpm = cuts / analysed_min

    # Агрегации: новые
    color_entropy = float(np.mean(entropies)) if entropies else 0.0
    flow_pan_magnitude = float(np.mean(flow_pans)) if flow_pans else 0.0
    flow_zoom_signal = float(np.mean(np.abs(flow_zooms))) if flow_zooms else 0.0
    flow_std = float(np.mean(flow_stds)) if flow_stds else 0.0

    faces_per_frame = float(np.mean(face_counts)) if face_counts else 0.0

    # face_jump_rate - доля соседних пар "с лицом", у которых скорость
    # позиции превышает порог, физически невозможный для плавного движения
    # объекта внутри одного шота. 0.15 нормированных единиц/сек ≈ 15% высоты
    # кадра за секунду: ходящий лектор столько не пройдёт, а jump-cut между
    # камерами - легко.
    face_jump_rate = 0.0
    if len(face_positions) >= 2:
        jumps = 0
        pairs = 0
        for (x1, y1, t1), (x2, y2, t2) in zip(face_positions, face_positions[1:]):
            dt = t2 - t1
            if dt <= 0:
                continue
            speed = float(np.hypot(x2 - x1, y2 - y1)) / dt  # единиц в секунду
            if speed > 0.15:
                jumps += 1
            pairs += 1
        if pairs > 0:
            face_jump_rate = jumps / pairs

    # RMS loudness (аудио, legacy)
    rms = 0.0
    tmp_wav = tempfile.mktemp(suffix='.wav')
    try:
        subprocess.run(
            [_ffmpeg_bin(), '-i', path, '-vn', '-ac', '1', '-ar', '22050', '-y', tmp_wav],
            capture_output=True, timeout=30,
        )
        if os.path.exists(tmp_wav) and os.path.getsize(tmp_wav) > 100:
            import librosa
            y, sr = librosa.load(tmp_wav, sr=22050, duration=60)
            rms = float(np.mean(librosa.feature.rms(y=y)[0]))
    except Exception:
        pass
    finally:
        try:
            os.unlink(tmp_wav)
        except OSError:
            pass

    return {
        # V1 (используется текущей прод-моделью)
        'duration': float(dur),
        'cuts_per_min': float(cpm),
        'avg_brightness': avg_bri,
        'avg_saturation': avg_sat,
        'avg_motion': avg_motion,
        'rms_loudness': rms,
        # Добавки V2 (считаются и логируются, моделью пока не используются)
        'color_entropy': color_entropy,
        'flow_pan_magnitude': flow_pan_magnitude,
        'flow_zoom_signal': flow_zoom_signal,
        'flow_std': flow_std,
        'face_jump_rate': face_jump_rate,
        'faces_per_frame': faces_per_frame,
    }


def _duration_multiplier(seconds: float) -> float:
    """
    Короткие видео аддиктивнее, длинные - меньше.
      <30с    -> 1.3x  (shorts, reels - максимум дофамина)
      30с-3м  -> 1.15x (TikTok-формат)
      3-10м   -> 1.0x  (база)
      10-30м  -> 0.85x
      30-60м  -> 0.7x
      1-2ч    -> 0.5x
      >2ч     -> 0.3x  (подкасты, лекции - минимальная аддиктивность)
    """
    if seconds < 30:
        return 1.3
    if seconds < 180:
        return 1.15
    if seconds < 600:
        return 1.0
    if seconds < 1800:
        return 0.85
    if seconds < 3600:
        return 0.7
    if seconds < 7200:
        return 0.5
    return 0.3


def predict_dopamine(video_path: str) -> int:
    """Предсказывает dopamine index (1-100) для видеофайла. 0 при сбое."""
    model = _get_model()
    if model is None:
        return 0
    try:
        feats = _extract_all_features(video_path)
        if feats is None:
            return 0

        # Логируем все 12 фич - пригодится для будущего переобучения
        # и постфактумного разбора предсказаний.
        logger.info(
            'dopamine.features path=%s duration=%.1f cpm=%.1f bri=%.1f sat=%.1f '
            'motion=%.2f rms=%.3f entropy=%.2f pan=%.3f zoom=%.3e flow_std=%.2f '
            'face_jump=%.2f faces=%.2f',
            os.path.basename(video_path),
            feats['duration'], feats['cuts_per_min'], feats['avg_brightness'],
            feats['avg_saturation'], feats['avg_motion'], feats['rms_loudness'],
            feats['color_entropy'], feats['flow_pan_magnitude'],
            feats['flow_zoom_signal'], feats['flow_std'],
            feats['face_jump_rate'], feats['faces_per_frame'],
        )

        # Скармливаем только ту схему, которую ждёт текущая модель.
        vector = [feats[k] for k in PREDICT_FEATURES]
        pred = model.predict([vector])[0]
        adjusted = pred * _duration_multiplier(feats['duration'])
        return max(1, min(100, int(round(adjusted))))
    except Exception as e:
        logger.error('Dopamine prediction failed: %s', e)
        return 0
