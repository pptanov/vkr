FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /app

# Системные зависимости + ffmpeg
RUN sed -i 's/bookworm-updates//' /etc/apt/sources.list.d/debian.sources 2>/dev/null || true; \
    apt-get -o Acquire::Check-Valid-Until=false -o Acquire::Check-Date=false update 2>/dev/null; \
    apt-get install -y --no-install-recommends \
    libpq-dev gcc dos2unix ffmpeg; \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# добавлено
RUN apt-get update && \
    apt-get install -y dos2unix && \
    rm -rf /var/lib/apt/lists/*
RUN dos2unix /app/docker-entrypoint.sh && \
    chmod +x /app/docker-entrypoint.sh
#RUN dos2unix /app/docker-entrypoint.sh && chmod +x /app/docker-entrypoint.sh

# Запуск под непривилегированным пользователем (security hardening)
# Создаём отдельного 'app' с UID 1000 и владением /app.
# Если контейнер скомпрометируют (например через pipeline обработки видео),
# атакующий НЕ получит root на host'овских mount-точках.
RUN groupadd -r app --gid 1000 && \
    useradd -r -g app --uid 1000 --home-dir /app --shell /sbin/nologin app && \
    mkdir -p /app/media /app/staticfiles && \
    chown -R app:app /app

USER app

EXPOSE 8000

ENTRYPOINT ["/app/docker-entrypoint.sh"]
