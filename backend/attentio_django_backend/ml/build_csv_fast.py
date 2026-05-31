#!/usr/bin/env python3
"""
Быстрая версия извлечения признаков: без медленного scene detection и optical flow.
Только duration, brightness, saturation, frame_diff (быстрый proxy для motion), rms_loudness.
"""
import csv, os, sys, random, subprocess, json, tempfile
import numpy as np
import cv2

sys.path.insert(0, os.path.dirname(__file__))
from extract_features import FFMPEG, _find_ffprobe
import re

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
VIDEO_DIR = os.path.join(SCRIPT_DIR, "videos")
CSV_PATH = os.path.join(SCRIPT_DIR, "dataset.csv")
RANGES = {"high": (65, 100), "medium": (30, 65), "low": (1, 30)}

def get_duration(path):
    try:
        r = subprocess.run([FFMPEG, "-i", path], capture_output=True, text=True, timeout=15)
        m = re.search(r"Duration:\s*(\d+):(\d+):(\d+)\.(\d+)", r.stderr)
        if m:
            h, mi, s, ms = m.groups()
            return int(h)*3600 + int(mi)*60 + int(s) + int(ms)/100
    except: pass
    try:
        cap = cv2.VideoCapture(path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        frames = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        cap.release()
        if fps > 0 and frames > 0: return frames / fps
    except: pass
    return 0

def get_visual_fast(path):
    """Сэмпл 1 fps, считаем brightness, saturation, frame_diff (proxy для motion)."""
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        return 128, 128, 0, 0
    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    skip = max(1, int(fps))
    bri, sat, diffs = [], [], []
    prev = None
    idx = 0
    while len(bri) < 200:
        ret, frame = cap.read()
        if not ret: break
        if idx % skip == 0:
            small = cv2.resize(frame, (160, 90))
            hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
            bri.append(float(hsv[:,:,2].mean()))
            sat.append(float(hsv[:,:,1].mean()))
            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).astype(float)
            if prev is not None:
                diffs.append(float(np.abs(gray - prev).mean()))
            prev = gray
        idx += 1
    cap.release()
    avg_bri = np.mean(bri) if bri else 128
    avg_sat = np.mean(sat) if sat else 128
    avg_diff = np.mean(diffs) if diffs else 0
    # оцениваем cuts_per_min по frame diffs (резкие скачки > threshold)
    if diffs:
        thresh = np.mean(diffs) + 2 * np.std(diffs)
        cuts = sum(1 for d in diffs if d > thresh)
        dur = get_duration(path)
        cpm = cuts / max(dur/60, 0.1) if dur > 0 else 0
    else:
        cpm = 0
    return float(avg_bri), float(avg_sat), float(avg_diff), float(cpm)

def get_rms(path):
    tmp = tempfile.mktemp(suffix=".wav")
    try:
        subprocess.run([FFMPEG, "-i", path, "-vn", "-ac", "1", "-ar", "22050", "-y", tmp],
                       capture_output=True, timeout=30)
        if not os.path.exists(tmp) or os.path.getsize(tmp) < 100:
            return 0
        import librosa
        y, sr = librosa.load(tmp, sr=22050, duration=60)
        return float(np.mean(librosa.feature.rms(y=y)[0]))
    except:
        return 0
    finally:
        try: os.unlink(tmp)
        except: pass

def label(feat, cat):
    lo, hi = RANGES[cat]
    raw = (max(0, 1 - feat["duration"]/600) * 0.15
         + min(1, feat["cuts_per_min"]/30) * 0.30
         + feat["avg_brightness"]/255 * 0.10
         + feat["avg_saturation"]/255 * 0.10
         + min(1, feat["avg_motion"]/20) * 0.20
         + min(1, feat["rms_loudness"]/0.1) * 0.15)
    return max(1, min(100, int(round(lo + raw*(hi-lo) + random.uniform(-5,5)))))

rows = []
for cat in ("high", "medium", "low"):
    d = os.path.join(VIDEO_DIR, cat)
    if not os.path.isdir(d): continue
    files = sorted(f for f in os.listdir(d) if f.endswith((".mp4",".webm",".mkv",".mov")))
    total = len(files)
    print(f"\n=== {cat}: {total} files ===", flush=True)
    for i, f in enumerate(files):
        path = os.path.join(d, f)
        print(f"[{i+1}/{total}] {f}", end="", flush=True)
        try:
            dur = get_duration(path)
            if dur < 3:
                print(" SKIP", flush=True)
                continue
            bri, sat, motion, cpm = get_visual_fast(path)
            rms = get_rms(path)
            feat = {"duration": round(dur,2), "cuts_per_min": round(cpm,2),
                    "avg_brightness": round(bri,2), "avg_saturation": round(sat,2),
                    "avg_motion": round(motion,4), "rms_loudness": round(rms,6)}
            feat["category"] = cat
            feat["dopamine_index"] = label(feat, cat)
            feat["filename"] = f
            rows.append(feat)
            print(f" => DI={feat['dopamine_index']}", flush=True)
        except Exception as e:
            print(f" ERR: {e}", flush=True)

if rows:
    cols = ["filename","category","duration","cuts_per_min","avg_brightness",
            "avg_saturation","avg_motion","rms_loudness","dopamine_index"]
    with open(CSV_PATH, "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols); w.writeheader(); w.writerows(rows)
    print(f"\nDone! {len(rows)} samples => {CSV_PATH}", flush=True)
else:
    print("No data!", flush=True)
