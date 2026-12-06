# syntax=docker/dockerfile:1
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /srv

# OCR: tesseract (pytesseract drives it) and poppler's pdftoppm (pdf2image renders scanned PDF pages).
RUN apt-get update \
    && apt-get install -y --no-install-recommends tesseract-ocr poppler-utils \
    && rm -rf /var/lib/apt/lists/*

# Fully pinned dependency set (direct + transitive) first, for layer caching.
COPY requirements.lock requirements-build.lock ./
RUN pip install -r requirements.lock \
    && pip install -r requirements-build.lock

COPY pyproject.toml README.md LICENSE alembic.ini ./
COPY app ./app
# The default candidate CV (privacy-gated portfolio export), loaded at startup.
COPY data/candidate ./data/candidate
# No build isolation: the pinned hatchling above is used, nothing unpinned is fetched.
RUN pip install --no-deps --no-build-isolation . \
    && useradd --system --uid 10001 --home-dir /srv fit \
    && mkdir -p /srv/data/storage /srv/data/models \
    && chown -R fit /srv

USER fit
EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
    CMD ["python", "-c", "import urllib.request,sys; sys.exit(urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).status != 200)"]

CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --no-access-log --proxy-headers"]
