# GeoChat Mobile Native Builds (Android APK & iOS IPA)

GeoChat ships with three mobile delivery paths:

1. **Instant PWA Install (Android & iOS Safari)** — Works directly from `https://<your-domain>/download` with zero store review.
2. **iOS WebClip Profile (`.mobileconfig`)** — Served dynamically by `GET /api/download?platform=ios` so iOS users can install GeoChat to their Home Screen via iOS Settings.
3. **Native Capacitor Wrappers (`mobile/`)** — Compiles a full Android `.apk` and iOS `.ipa`.

## Build Android APK

Requires **JDK 17+** and **Android SDK** (`ANDROID_HOME`):

```bash
export GEOCHAT_WEB_URL="https://your-geochat-domain.com"
cd mobile
npm run build:apk
```

The resulting binary is placed at `client/releases/geochat-android.apk` and automatically served by `/api/download` to Android visitors.

## Build iOS IPA

Requires **macOS + Xcode + Apple Developer Team**:

```bash
export GEOCHAT_WEB_URL="https://your-geochat-domain.com"
cd mobile
npm install
npx cap add ios
npx cap sync ios
npx cap open ios
```

Archive and export the signed `.ipa` in Xcode to `client/releases/geochat-ios.ipa`.
