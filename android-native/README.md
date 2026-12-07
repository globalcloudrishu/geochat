# GeoChat Native Android App (Kotlin + Jetpack Compose + WebRTC)

A true native Android application written in **Kotlin** with **Jetpack Compose (Material 3)**, **Socket.IO**, **native Android WebRTC (`stream-webrtc-android`)**, and **WebCrypto-compatible ECDH P-256 + AES-256-GCM end-to-end encryption**.

## Architecture
- **Auth (`AuthScreen.kt`)**: Phone + country code OTP verification and profile registration using Bearer token authentication (`x-client-platform: android-native`).
- **Chats & Thread (`ChatsAndThreadScreens.kt`)**: Real-time Socket.IO messaging, single/double/blue read ticks, typing indicators, E2EE lock verification dialog (`SafetyCodeDialog`), and instant voice/video calling.
- **E2EE Interoperability (`crypto/E2EECrypto.kt`)**: Generates P-256 ECDH keys in `secp256r1` and derives raw 256-bit AES-GCM keys matching `client/src/lib/e2ee.ts`, so Android Native and Web users exchange end-to-end encrypted messages seamlessly.
- **Native WebRTC Calls (`rtc/WebRtcCallManager.kt`)**: `PeerConnectionFactory`, `Camera2Enumerator`, `SurfaceViewRenderer` remote/local PiP video, speakerphone routing, mute/camera/switch-camera controls.
- **Status (`StatusContactsCallsScreens.kt`)**: 24-hour text status color composer, status viewer with progress bars and viewer counts, plus status privacy controls.
- **Notifications (`notifications/NotificationHelper.kt`)**: Dedicated Android notification channels for encrypted messages and high-priority incoming calls.

## Build APK
Open `android-native/` in **Android Studio** (JDK 17 + Android SDK 35) and click **Build → Build APK(s)**, or run with Gradle:

```bash
cd android-native
gradle assembleDebug
mkdir -p ../client/releases
cp app/build/outputs/apk/debug/app-debug.apk ../client/releases/geochat-native-android.apk
```

On an Android Emulator, the default `http://10.0.2.2:3000` & `http://10.0.2.2:4000` endpoints connect directly to your local host servers. On a physical phone, tap the **Settings** icon on the login screen (or **Settings → Alerts & App**) to enter your machine's LAN IP or HTTPS URL.
