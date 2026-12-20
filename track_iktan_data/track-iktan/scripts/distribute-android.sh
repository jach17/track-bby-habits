#!/usr/bin/env bash
# Compila el APK de release firmado y lo sube a Firebase App Distribution.
# Uso: scripts/distribute-android.sh "Notas de la versión" [grupo]
#   versionCode = número de commits (siempre crece); versionName = "version" de package.json.
#   Requiere: android/keystore.properties, android/app/google-services.json y `npx firebase login` (una vez).
set -euo pipefail

cd "$(dirname "$0")/.."

NOTES="${1:?Pasa las notas de la versión como primer argumento}"
TESTER_GROUPS="${2:-preprod}"
FIREBASE_APP_ID="1:598097812045:android:9d25ac83f9bdb236391a04"

# Gradle necesita Java 21: usa el JDK de Android Studio si no hay otro configurado.
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"

[[ -f android/keystore.properties ]] || { echo "Falta android/keystore.properties"; exit 1; }
[[ -f android/app/google-services.json ]] || { echo "Falta android/app/google-services.json"; exit 1; }

VERSION_CODE=$(git rev-list --count HEAD)
VERSION_NAME=$(node -p "require('./package.json').version")
echo "==> Track Iktan $VERSION_NAME ($VERSION_CODE) -> grupo '$TESTER_GROUPS'"

npx ng build
npx cap sync android
(cd android && ./gradlew assembleRelease -PversionCode="$VERSION_CODE" -PversionName="$VERSION_NAME")

npx firebase appdistribution:distribute android/app/build/outputs/apk/release/app-release.apk \
  --app "$FIREBASE_APP_ID" \
  --groups "$TESTER_GROUPS" \
  --release-notes "$NOTES"
