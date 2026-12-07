$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)

if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
  Write-Error "Java JDK 17+ is required to compile Android APKs. Install JDK and Android SDK, or trigger .github/workflows/build-mobile.yml."
}

npm install
if (-not (Test-Path "android")) {
  npx cap add android
}

$manifestPath = "android\app\src\main\AndroidManifest.xml"
if (Test-Path $manifestPath) {
  $manifest = Get-Content $manifestPath -Raw
  if ($manifest -notmatch "android.permission.CAMERA") {
    $perms = @"
<uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
"@
    $manifest = $manifest.Replace('<uses-permission android:name="android.permission.INTERNET" />', $perms)
    Set-Content -Path $manifestPath -Value $manifest
  }
}

npx cap sync android
Push-Location android
.\gradlew.bat assembleDebug
Pop-Location

New-Item -ItemType Directory -Force -Path "..\client\releases" | Out-Null
Copy-Item "android\app\build\outputs\apk\debug\app-debug.apk" "..\client\releases\geochat-android.apk" -Force
Write-Host "Built APK -> client\releases\geochat-android.apk"
