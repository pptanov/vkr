#!/usr/bin/env python3
"""
Сбор датасета для дофаминового индекса.

Качает ~200 видео с YouTube (shorts + подкасты + влоги),
извлекает признаки, присваивает proxy-метки дофамина, пишет в CSV.

Видео лежат в ./videos/ (всего ~2-5 ГБ).

Использование:
    pip install yt-dlp opencv-python-headless scenedetect librosa scikit-learn joblib
    python collect_dataset.py
"""

import csv
import os
import sys
import subprocess
import random

# Добавляем родительскую директорию в path, чтобы импортнуть extract_features
sys.path.insert(0, os.path.dirname(__file__))
from extract_features import extract_all_features

# Конфигурация

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "videos")
DATASET_CSV = os.path.join(SCRIPT_DIR, "dataset.csv")

os.makedirs(VIDEO_DIR, exist_ok=True)

# Источники видео: (search_query, max_results, category)
# Через поисковые запросы YouTube получаем разные уровни дофамина.
SOURCES = [
    # HIGH дофамин (70-100): быстрые склейки, яркое, громкое
    ("TikTok compilation 2024 best", 7, "high"),
    ("satisfying video compilation", 7, "high"),
    ("funny fails compilation short", 7, "high"),
    ("extreme sports highlights", 5, "high"),

    # MEDIUM дофамин (30-70): смешанный темп
    ("vlog day in my life 2024", 7, "medium"),
    ("cooking recipe easy tutorial", 7, "medium"),
    ("travel vlog 2024", 7, "medium"),
    ("product review tech 2024", 5, "medium"),

    # LOW дофамин (1-30): медленное, спокойное
    ("podcast full episode interview", 7, "low"),
    ("meditation guided relaxation", 7, "low"),
    ("university lecture computer science", 5, "low"),
    ("ASMR whisper relaxing", 7, "low"),
]

# Диапазон дофамина по категории
DOPAMINE_RANGES = {
    "high": (65, 100),
    "medium": (30, 65),
    "low": (1, 30),
}


def download_videos(query: str, max_results: int, category: str) -> list:
    """Качаем видео по поисковому запросу. Возвращает список (filepath, category)."""
    print(f"\n{'='*60}")
    print(f"Downloading: '{query}' (category={category}, max={max_results})")
    print(f"{'='*60}")

    cat_dir = os.path.join(VIDEO_DIR, category)
    os.makedirs(cat_dir, exist_ok=True)

    # через yt-dlp ищем и скачиваем
    cmd = [
        "yt-dlp",
        f"ytsearch{max_results}:{query}",
        "-f", "worst[ext=mp4]/worst",  # минимальное качество - экономим место
        "--max-filesize", "100M",
        "--max-downloads", str(max_results),
        "--no-playlist",
        "--restrict-filenames",
        "--output", os.path.join(cat_dir, "%(id)s.%(ext)s"),
        "--no-overwrites",
        "--socket-timeout", "30",
        "--retries", "2",
        "--quiet",
        "--no-warnings",
        "--progress",
    ]

    try:
        subprocess.run(cmd, timeout=600, capture_output=False)
    except subprocess.TimeoutExpired:
        print(f"  Timeout for query: {query}")
    except Exception as e:
        print(f"  Error: {e}")

    # Список скачанных файлов
    results = []
    if os.path.isdir(cat_dir):
        for f in os.listdir(cat_dir):
            fpath = os.path.join(cat_dir, f)
            if os.path.isfile(fpath) and f.endswith((".mp4", ".webm", ".mkv")):
                results.append((fpath, category))

    return results


def assign_dopamine_label(features: dict, category: str) -> int:
    """
    Присваиваем индекс дофамина на основе признаков и категории.
    Эвристика: признаки плюс категориальный prior.
    """
    lo, hi = DOPAMINE_RANGES[category]

    # Скор по признакам (0-1)
    dur_score = max(0, 1 - features["duration"] / 600)  # короче - выше
    cuts_score = min(1, features["cuts_per_min"] / 30)   # больше склеек - выше
    bright_score = features["avg_brightness"] / 255
    sat_score = features["avg_saturation"] / 255
    motion_score = min(1, features["avg_motion"] / 5)
    loud_score = min(1, features["rms_loudness"] / 0.1)

    raw = (
        dur_score * 0.15 +
        cuts_score * 0.30 +
        bright_score * 0.10 +
        sat_score * 0.10 +
        motion_score * 0.20 +
        loud_score * 0.15
    )

    # Мапим в диапазон категории с небольшим шумом
    label = lo + raw * (hi - lo) + random.uniform(-5, 5)
    return max(1, min(100, int(round(label))))


def main():
    print("=" * 60)
    print("  DOPAMINE INDEX DATASET COLLECTOR")
    print("=" * 60)

    # Собираем все видео
    all_videos = []
    for query, max_results, category in SOURCES:
        vids = download_videos(query, max_results, category)
        all_videos.extend(vids)

    # Дедупликация по имени файла
    seen = set()
    unique = []
    for path, cat in all_videos:
        name = os.path.basename(path)
        if name not in seen:
            seen.add(name)
            unique.append((path, cat))
    all_videos = unique

    print(f"\n{'='*60}")
    print(f"Total videos collected: {len(all_videos)}")
    print(f"{'='*60}")

    # Извлекаем признаки и собираем dataset
    rows = []
    for i, (video_path, category) in enumerate(all_videos):
        print(f"\n[{i+1}/{len(all_videos)}] {os.path.basename(video_path)} ({category})")
        try:
            features = extract_all_features(video_path)
            if features["duration"] < 3:  # битые/слишком короткие - пропускаем
                print("  SKIPPED (too short)")
                continue
            label = assign_dopamine_label(features, category)
            features["category"] = category
            features["dopamine_index"] = label
            features["filename"] = os.path.basename(video_path)
            rows.append(features)
            print(f"  => dopamine_index: {label}")
        except Exception as e:
            print(f"  ERROR: {e}")
            continue

    # Сохраняем CSV
    if rows:
        fieldnames = [
            "filename", "category", "duration", "cuts_per_min",
            "avg_brightness", "avg_saturation", "avg_motion",
            "rms_loudness", "dopamine_index",
        ]
        with open(DATASET_CSV, "w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(rows)
        print(f"\n{'='*60}")
        print(f"Dataset saved: {DATASET_CSV}")
        print(f"Total samples: {len(rows)}")
        print(f"{'='*60}")
    else:
        print("\nNo data collected!")


if __name__ == "__main__":
    main()
