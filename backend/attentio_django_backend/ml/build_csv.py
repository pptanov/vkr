#!/usr/bin/env python3
"""Быстрый скрипт: извлекаем признаки из уже скачанных видео в dataset.csv"""
import csv, os, sys, random
sys.path.insert(0, os.path.dirname(__file__))
from extract_features import extract_all_features

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "videos")
CSV_PATH = os.path.join(SCRIPT_DIR, "dataset.csv")

RANGES = {"high": (65, 100), "medium": (30, 65), "low": (1, 30)}

def label(features, cat):
    lo, hi = RANGES[cat]
    dur = max(0, 1 - features["duration"] / 600) * 0.15
    cuts = min(1, features["cuts_per_min"] / 30) * 0.30
    bri = features["avg_brightness"] / 255 * 0.10
    sat = features["avg_saturation"] / 255 * 0.10
    mot = min(1, features["avg_motion"] / 5) * 0.20
    loud = min(1, features["rms_loudness"] / 0.1) * 0.15
    raw = dur + cuts + bri + sat + mot + loud
    return max(1, min(100, int(round(lo + raw * (hi - lo) + random.uniform(-5, 5)))))

rows = []
for cat in ("high", "medium", "low"):
    d = os.path.join(VIDEO_DIR, cat)
    if not os.path.isdir(d):
        continue
    files = sorted(f for f in os.listdir(d) if f.endswith((".mp4",".webm",".mkv",".mov")))
    print(f"\n=== {cat}: {len(files)} files ===")
    for i, f in enumerate(files):
        path = os.path.join(d, f)
        print(f"[{i+1}/{len(files)}] {f}")
        try:
            feat = extract_all_features(path)
            if feat["duration"] < 3:
                print("  SKIP (too short)")
                continue
            feat["category"] = cat
            feat["dopamine_index"] = label(feat, cat)
            feat["filename"] = f
            rows.append(feat)
            print(f"  => dopamine_index: {feat['dopamine_index']}")
        except Exception as e:
            print(f"  ERROR: {e}")

if rows:
    cols = ["filename","category","duration","cuts_per_min","avg_brightness","avg_saturation","avg_motion","rms_loudness","dopamine_index"]
    with open(CSV_PATH, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
    print(f"\nDone! {len(rows)} samples → {CSV_PATH}")
else:
    print("No data!")
