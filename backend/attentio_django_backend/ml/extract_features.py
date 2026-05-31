"""
Извлечение признаков для оценки дофамина из видеофайла.

Признаки:
  1. duration        - длительность видео в секундах
  2. cuts_per_min    - склейки сцен в минуту (PySceneDetect)
  3. avg_brightness  - средний канал V (value) в HSV (0-255)
  4. avg_saturation  - средний канал S (saturation) в HSV (0-255)
  5. avg_motion      - средняя величина optical flow между кадрами
  6. rms_loudness    - RMS-громкость аудио
"""

import os
import subprocess
import json
import tempfile
import numpy as np

# Если системных ffmpeg/ffprobe нет, берём из imageio_ffmpeg
def _find_ffmpeg():
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return "ffmpeg"

def _find_ffprobe():
    ff = _find_ffmpeg()
    probe = ff.replace("ffmpeg", "ffprobe")
    if os.path.exists(probe):
        return probe
    return "ffprobe"

FFMPEG = _find_ffmpeg()
FFPROBE = _find_ffprobe()


def get_duration(video_path: str) -> float:
    """Длительность видео в секундах."""
    # Сначала пробуем ffprobe
    for probe in [FFPROBE, "ffprobe"]:
        try:
            result = subprocess.run(
                [probe, "-v", "quiet", "-print_format", "json", "-show_format", video_path],
                capture_output=True, text=True, timeout=30,
            )
            info = json.loads(result.stdout)
            return float(info["format"]["duration"])
        except Exception:
            pass
    # Fallback: ffmpeg -i и парсим stderr
    try:
        result = subprocess.run(
            [FFMPEG, "-i", video_path], capture_output=True, text=True, timeout=30,
        )
        import re
        match = re.search(r"Duration:\s*(\d+):(\d+):(\d+)\.(\d+)", result.stderr)
        if match:
            h, m, s, ms = match.groups()
            return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 100
    except Exception:
        pass
    # Fallback: OpenCV
    try:
        import cv2
        cap = cv2.VideoCapture(video_path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        frames = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        cap.release()
        if fps > 0 and frames > 0:
            return frames / fps
    except Exception:
        pass
    return 0.0


def get_cuts_per_min(video_path: str) -> float:
    """Считаем склейки сцен в минуту через PySceneDetect."""
    try:
        from scenedetect import open_video, SceneManager
        from scenedetect.detectors import ContentDetector

        video = open_video(video_path)
        sm = SceneManager()
        sm.add_detector(ContentDetector(threshold=27.0))
        sm.detect_scenes(video, show_progress=False)
        scenes = sm.get_scene_list()
        duration = get_duration(video_path)
        if duration <= 0:
            return 0.0
        cuts = max(0, len(scenes) - 1)
        return cuts / (duration / 60.0)
    except Exception as e:
        print(f"  [warn] cuts_per_min failed: {e}")
        return 0.0


def get_visual_features(video_path: str, sample_fps: float = 1.0):
    """
    Сэмплируем кадры с частотой `sample_fps` и считаем:
      - avg_brightness (средний V в HSV)
      - avg_saturation (средний S в HSV)
      - avg_motion (средняя величина optical flow)
    """
    import cv2

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return 128.0, 128.0, 0.0

    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    frame_interval = max(1, int(fps / sample_fps))

    brightness_vals = []
    saturation_vals = []
    motion_vals = []
    prev_gray = None
    frame_idx = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        if frame_idx % frame_interval == 0:
            # Уменьшаем для скорости
            small = cv2.resize(frame, (320, 180))
            hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
            brightness_vals.append(hsv[:, :, 2].mean())
            saturation_vals.append(hsv[:, :, 1].mean())

            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
            if prev_gray is not None:
                flow = cv2.calcOpticalFlowFarneback(
                    prev_gray, gray, None,
                    pyr_scale=0.5, levels=1, winsize=15,
                    iterations=2, poly_n=5, poly_sigma=1.1, flags=0,
                )
                mag, _ = cv2.cartToPolar(flow[..., 0], flow[..., 1])
                motion_vals.append(mag.mean())
            prev_gray = gray

        frame_idx += 1
        # Не больше 300 сэмплированных кадров
        if len(brightness_vals) >= 300:
            break

    cap.release()

    avg_b = float(np.mean(brightness_vals)) if brightness_vals else 128.0
    avg_s = float(np.mean(saturation_vals)) if saturation_vals else 128.0
    avg_m = float(np.mean(motion_vals)) if motion_vals else 0.0

    return avg_b, avg_s, avg_m


def get_rms_loudness(video_path: str) -> float:
    """Считаем RMS-громкость аудиодорожки."""
    tmp_wav = None
    try:
        import librosa

        # Достаём аудио во временный wav
        tmp_wav = tempfile.mktemp(suffix=".wav")
        subprocess.run(
            [
                FFMPEG, "-i", video_path,
                "-vn", "-ac", "1", "-ar", "22050", "-y", tmp_wav,
            ],
            capture_output=True, timeout=60,
        )

        if not os.path.exists(tmp_wav) or os.path.getsize(tmp_wav) < 100:
            return 0.0

        y, sr = librosa.load(tmp_wav, sr=22050, duration=120)  # максимум 2 минуты
        rms = librosa.feature.rms(y=y)[0]
        return float(np.mean(rms))
    except Exception as e:
        print(f"  [warn] rms_loudness failed: {e}")
        return 0.0
    finally:
        if tmp_wav and os.path.exists(tmp_wav):
            try:
                os.unlink(tmp_wav)
            except OSError:
                pass


def extract_all_features(video_path: str) -> dict:
    """
    Извлекаем все признаки из видеофайла.
    Возвращает dict с ключами: duration, cuts_per_min, avg_brightness,
                              avg_saturation, avg_motion, rms_loudness
    """
    print(f"  Extracting features from {os.path.basename(video_path)}...")

    duration = get_duration(video_path)
    print(f"    duration: {duration:.1f}s")

    cuts = get_cuts_per_min(video_path)
    print(f"    cuts_per_min: {cuts:.1f}")

    brightness, saturation, motion = get_visual_features(video_path)
    print(f"    brightness: {brightness:.1f}, saturation: {saturation:.1f}, motion: {motion:.2f}")

    rms = get_rms_loudness(video_path)
    print(f"    rms_loudness: {rms:.4f}")

    return {
        "duration": round(duration, 2),
        "cuts_per_min": round(cuts, 2),
        "avg_brightness": round(brightness, 2),
        "avg_saturation": round(saturation, 2),
        "avg_motion": round(motion, 4),
        "rms_loudness": round(rms, 6),
    }
