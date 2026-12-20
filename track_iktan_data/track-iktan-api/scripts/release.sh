#!/usr/bin/env bash
# Construye y publica en Docker Hub las imágenes de la API y de migraciones (amd64 + arm64).
# Uso: DOCKERHUB_USER=<usuario> scripts/release.sh [tag]   (tag por defecto: SHA corto del commit)
set -euo pipefail

cd "$(dirname "$0")/.."

: "${DOCKERHUB_USER:?Define DOCKERHUB_USER con tu usuario de Docker Hub}"
TAG="${1:-$(git rev-parse --short HEAD)}"
PLATFORMS="${PLATFORMS:-linux/amd64,linux/arm64}"
BUILDER=iktan-builder

# El driver "docker" por defecto no puede publicar imágenes multi-plataforma.
if ! docker buildx inspect "$BUILDER" >/dev/null 2>&1; then
  docker buildx create --name "$BUILDER" --driver docker-container >/dev/null
fi

build() {
  local name=$1 context=$2
  local repo="$DOCKERHUB_USER/$name"
  echo "==> $repo:$TAG ($PLATFORMS)"
  docker buildx build --builder "$BUILDER" --platform "$PLATFORMS" \
    -t "$repo:$TAG" -t "$repo:latest" --push "$context"
}

build track-iktan-api .
build track-iktan-migrations db

echo "Listo: $TAG publicado. En el VPS: docker compose pull && docker compose up -d --wait"
