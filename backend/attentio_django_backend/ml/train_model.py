#!/usr/bin/env python3
"""
Тренировка модели предсказания индекса дофамина.

Input:  dataset.csv (из collect_dataset.py)
Output: dopamine_model.joblib

Использование:
    python train_model.py
"""

import os
import sys
import pandas as pd
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.model_selection import cross_val_score
from sklearn.metrics import mean_absolute_error, r2_score
import joblib

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DATASET_CSV = os.path.join(SCRIPT_DIR, "dataset.csv")
MODEL_PATH = os.path.join(SCRIPT_DIR, "dopamine_model.joblib")

FEATURE_COLS = [
    "duration",
    "cuts_per_min",
    "avg_brightness",
    "avg_saturation",
    "avg_motion",
    "rms_loudness",
]


def main():
    print("=" * 60)
    print("  ТРЕНИРОВКА МОДЕЛИ ДОФАМИНОВОГО ИНДЕКСА")
    print("=" * 60)

    # Грузим датасет
    if not os.path.exists(DATASET_CSV):
        print(f"ERROR: {DATASET_CSV} not found. Run collect_dataset.py first.")
        sys.exit(1)

    df = pd.read_csv(DATASET_CSV)
    print(f"\nDataset: {len(df)} samples")
    print(f"Категории: {df['category'].value_counts().to_dict()}")
    print(f"\nСтатистика признаков:")
    print(df[FEATURE_COLS + ["dopamine_index"]].describe().round(2))

    X = df[FEATURE_COLS].values
    y = df["dopamine_index"].values

    # Тренируем модель
    print(f"\nTraining GradientBoostingRegressor...")
    model = GradientBoostingRegressor(
        n_estimators=200,
        max_depth=4,
        learning_rate=0.1,
        min_samples_leaf=5,
        subsample=0.8,
        random_state=42,
    )

    # Cross-validation
    cv_scores = cross_val_score(model, X, y, cv=min(5, len(df)), 
                                scoring="neg_mean_absolute_error")
    print(f"\nMAE Кросс-Валидации: {-cv_scores.mean():.2f} (+/- {cv_scores.std():.2f})")

    # Тренируем на полном датасете
    model.fit(X, y)

    # Метрики на трейне
    y_pred = model.predict(X)
    y_pred = np.clip(y_pred, 1, 100)

    mae = mean_absolute_error(y, y_pred)
    r2 = r2_score(y, y_pred)

    print(f"\nМетрики полного датасета:")
    print(f"  MAE:  {mae:.2f}")
    print(f"  R2:   {r2:.4f}")

    # Важность признаков
    print(f"\nВажность признаков:")
    for name, imp in sorted(zip(FEATURE_COLS, model.feature_importances_), key=lambda x: -x[1]):
        bar = "#" * int(imp * 50)
        print(f"  {name:20s} {imp:.3f} {bar}")

    # Сохраняем модель
    joblib.dump(model, MODEL_PATH)
    print(f"\nМодель сохранена в: {MODEL_PATH}")
    print(f"Размер модели: {os.path.getsize(MODEL_PATH) / 1024:.1f} KB")

    # Тестовые предсказания
    print(f"\nПредсказания по сэмплу:")
    indices = np.random.choice(len(df), size=min(10, len(df)), replace=False)
    for idx in indices:
        row = df.iloc[idx]
        pred = int(np.clip(model.predict([X[idx]])[0], 1, 100))
        actual = int(row["dopamine_index"])
        print(f"  {row['filename'][:40]:40s} actual={actual:3d}  pred={pred:3d}  ({row['category']})")

    print(f"\n{'='*60}")
    print(f"  DONE")
    print(f"{'='*60}")


if __name__ == "__main__":
    main()
