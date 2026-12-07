#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
npm install

if [ ! -d "android" ]; then
  npx cap add android
fi

# Ensure WebRTC, Camera, Microphone & Notifications permissions in AndroidManifest.xml
MANIFEST="android/app/src/main/AndroidManifest.xml"
if [ -f "$MANIFEST" ] && ! grep -q "android.permission.CAMERA" "$MANIFEST"; then
  sed -i 's|<uses-permission android:name="android.permission.INTERNET" />|<uses-permission android:name="android.permission.INTERNET" />\n    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-permission android:name="android.permission.RECORD_AUDIO" />\n    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />\n    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />|' "$MANIFEST"
fi

npx cap sync android
cd android
./gradlew assembleDebug

mkdir -p ../../client/releases
cp app/build/outputs/apk/debug/app-debug.apk ../../client/releases/geochat-android.apk
echo "Built APK -> client/releases/geochat-android.apk"
