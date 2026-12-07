import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { NextResponse } from 'next/server';

type Platform = 'android' | 'ios' | 'desktop';

function detectPlatform(userAgent: string, override?: string | null): Platform {
  if (override === 'android' || override === 'ios' || override === 'desktop') {
    return override;
  }
  const ua = userAgent.toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (/iphone|ipad|ipod/.test(ua) || (/macintosh/.test(ua) && /mobile/.test(ua))) {
    return 'ios';
  }
  return 'desktop';
}

function getClientRoot(): string {
  const cwd = process.cwd();
  return cwd.endsWith('client') ? cwd : path.resolve(cwd, 'client');
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildIosMobileConfig(appUrl: string, iconBase64: string | null): string {
  const rootUuid = crypto.randomUUID().toUpperCase();
  const clipUuid = crypto.randomUUID().toUpperCase();
  const iconBlock = iconBase64
    ? `\n      <key>Icon</key>\n      <data>${iconBase64}</data>`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>GeoChat</string>
      <key>PayloadDescription</key>
      <string>Installs GeoChat on your iPhone or iPad Home Screen</string>
      <key>PayloadDisplayName</key>
      <string>GeoChat WebClip</string>
      <key>PayloadIdentifier</key>
      <string>app.geochat.messenger.webclip.${clipUuid}</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>${clipUuid}</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>${escapeXml(appUrl)}</string>${iconBlock}
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>Install GeoChat as a full-screen encrypted messaging &amp; video calling app on iOS.</string>
  <key>PayloadDisplayName</key>
  <string>GeoChat</string>
  <key>PayloadIdentifier</key>
  <string>app.geochat.messenger.profile</string>
  <key>PayloadOrganization</key>
  <string>GeoChat</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${rootUuid}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const ua = req.headers.get('user-agent') || '';
  const platform = detectPlatform(ua, url.searchParams.get('platform'));
  const action = url.searchParams.get('action');

  const clientRoot = getClientRoot();
  const nativeApkPath = path.join(clientRoot, 'releases', 'geochat-native-android.apk');
  const webviewApkPath = path.join(clientRoot, 'releases', 'geochat-android.apk');
  const ipaPath = path.join(clientRoot, 'releases', 'geochat-ios.ipa');
  const variant = url.searchParams.get('variant') || 'native';

  const [nativeApkAvailable, webviewApkAvailable, ipaAvailable] = await Promise.all([
    fileExists(nativeApkPath),
    fileExists(webviewApkPath),
    fileExists(ipaPath),
  ]);

  if (action === 'status') {
    return NextResponse.json({
      detectedPlatform: platform,
      nativeApkAvailable,
      apkAvailable: webviewApkAvailable,
      ipaAvailable,
      iosWebClipAvailable: true,
      origin: url.origin,
    });
  }

  if (platform === 'android') {
    const useNative = variant === 'native' ? nativeApkAvailable : false;
    const chosenPath = useNative ? nativeApkPath : webviewApkAvailable ? webviewApkPath : null;
    const filename = useNative ? 'GeoChat-Native-Android.apk' : 'GeoChat-WebView-Android.apk';

    if (!chosenPath) {
      return NextResponse.json(
        {
          error:
            'Prebuilt Android APK not yet compiled on this server. Build the Native Kotlin app (android-native/) or Capacitor WebView wrapper (mobile/), or install GeoChat as a PWA.',
          nativeApkAvailable,
          apkAvailable: webviewApkAvailable,
          nativeBuildCommand: 'cd android-native && gradle assembleDebug',
          webviewBuildCommand: 'cd mobile && npm run build:apk',
        },
        { status: 404 }
      );
    }

    const apkBuffer = await fs.readFile(chosenPath);
    return new NextResponse(apkBuffer, {
      headers: {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (platform === 'ios') {
    if (ipaAvailable && url.searchParams.get('format') === 'ipa') {
      const ipaBuffer = await fs.readFile(ipaPath);
      return new NextResponse(ipaBuffer, {
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="GeoChat-iOS.ipa"',
          'Cache-Control': 'no-store',
        },
      });
    }

    const iconPath = path.join(clientRoot, 'public', 'icons', 'apple-touch-icon.png');
    let iconBase64: string | null = null;
    try {
      const iconBuf = await fs.readFile(iconPath);
      iconBase64 = iconBuf.toString('base64');
    } catch {
      iconBase64 = null;
    }

    const xml = buildIosMobileConfig(url.origin, iconBase64);
    return new NextResponse(xml, {
      headers: {
        'Content-Type': 'application/x-apple-aspen-config; charset=utf-8',
        'Content-Disposition': 'attachment; filename="GeoChat-iOS.mobileconfig"',
        'Cache-Control': 'no-store',
      },
    });
  }

  return NextResponse.json({
    detectedPlatform: 'desktop',
    nativeApkAvailable,
    apkAvailable: webviewApkAvailable,
    ipaAvailable,
    iosWebClipAvailable: true,
    nativeAndroidUrl: '/api/download?platform=android&variant=native',
    androidUrl: '/api/download?platform=android&variant=webview',
    iosUrl: '/api/download?platform=ios',
  });
}
