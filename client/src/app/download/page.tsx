'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Globe,
  Lock,
  Share,
  Smartphone,
  Terminal,
} from 'lucide-react';
import { GeoChatLogo } from '@/components/GeoChatLogo';

type Platform = 'android' | 'ios' | 'desktop';

interface DownloadStatus {
  detectedPlatform: Platform;
  nativeApkAvailable?: boolean;
  apkAvailable: boolean;
  ipaAvailable: boolean;
  iosWebClipAvailable: boolean;
  origin: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function DownloadPage() {
  const [status, setStatus] = useState<DownloadStatus | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>('android');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedMsg, setInstalledMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/download?action=status')
      .then((r) => r.json())
      .then((data: DownloadStatus) => {
        setStatus(data);
        setSelectedPlatform(data.detectedPlatform === 'desktop' ? 'android' : data.detectedPlatform);
      })
      .catch(() => {});

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      setInstalledMsg('GeoChat has been added to your device!');
      setInstallPrompt(null);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--text-primary)] py-8 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to GeoChat
          </Link>
          {status && (
            <span className="px-3 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold capitalize">
              Detected device: {status.detectedPlatform}
            </span>
          )}
        </div>

        {/* Hero Card */}
        <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-start gap-4">
            <GeoChatLogo size={56} />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Get GeoChat on Mobile</h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-md">
                Install GeoChat natively on Android or iPhone — encrypted messaging, WebRTC video calls, and 24-hour status updates.
              </p>
              <div className="mt-3 inline-flex items-center gap-1.5 text-xs text-[var(--accent)] font-medium">
                <Lock className="h-3.5 w-3.5" />
                End-to-end encrypted across web, Android & iOS
              </div>
            </div>
          </div>

          {installPrompt && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="h-11 px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer shadow-sm"
            >
              <Download className="h-4 w-4" />
              Install App Now
            </button>
          )}
        </div>

        {installedMsg && (
          <div className="px-4 py-3 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 text-sm text-[var(--accent)] font-medium flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {installedMsg}
          </div>
        )}

        {/* Platform Switcher */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => setSelectedPlatform('android')}
            className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              selectedPlatform === 'android'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Smartphone className="h-4 w-4" />
            Android (.apk & App)
          </button>
          <button
            type="button"
            onClick={() => setSelectedPlatform('ios')}
            className={`h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              selectedPlatform === 'ios'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Globe className="h-4 w-4" />
            iOS / iPhone (.mobileconfig & IPA)
          </button>
        </div>

        {/* Android Panel */}
        {selectedPlatform === 'android' && (
          <div className="space-y-4">
            {/* True Native Kotlin + Jetpack Compose + WebRTC Card */}
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-semibold mb-1.5">
                    True Native Android (Kotlin + Jetpack Compose + WebRTC)
                  </div>
                  <h2 className="text-base font-semibold">GeoChat Native Android App</h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    {status?.nativeApkAvailable
                      ? 'Compiled native Kotlin APK ready to install directly on Android.'
                      : 'Full Kotlin + Material 3 + native WebRTC + ECDH E2EE source project located in android-native/. Compile with Android Studio or Gradle.'}
                  </p>
                </div>
                {status?.nativeApkAvailable ? (
                  <a
                    href="/api/download?platform=android&variant=native"
                    className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0"
                  >
                    <Download className="h-4 w-4" />
                    Download Native APK
                  </a>
                ) : (
                  <span className="text-[11px] font-medium px-3 py-1.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border-hairline)] text-[var(--text-muted)] shrink-0">
                    Compile via Gradle / Android Studio
                  </span>
                )}
              </div>

              <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-hairline)] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Terminal className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Build Native Kotlin APK (JDK 17 + Android SDK)
                </div>
                <pre className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-mono-code overflow-x-auto">
{`cd android-native && gradle assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk ../client/releases/geochat-native-android.apk`}
                </pre>
              </div>
            </div>

            {/* Capacitor WebView Wrapper Card */}
            <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--bg-app)] border border-[var(--border-hairline)] text-[var(--text-secondary)] text-[11px] font-semibold mb-1.5">
                    WebView Hybrid (Capacitor) &amp; Chrome PWA
                  </div>
                  <h2 className="text-base font-semibold">GeoChat WebView APK / Instant Install</h2>
                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                    {status?.apkAvailable
                      ? 'Capacitor WebView APK package is compiled and ready for download.'
                      : 'Shares 100% of the live Next.js UI inside a native Capacitor Android container (mobile/).'}
                  </p>
                </div>
                {status?.apkAvailable ? (
                  <a
                    href="/api/download?platform=android&variant=webview"
                    className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0"
                  >
                    <Download className="h-4 w-4" />
                    Download WebView APK
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={handleInstallPwa}
                    disabled={!installPrompt}
                    className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    {installPrompt ? 'Install Android PWA' : 'Open in Chrome → Install App'}
                  </button>
                )}
              </div>

              <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-hairline)] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <Terminal className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Build Capacitor WebView APK
                </div>
                <pre className="p-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-mono-code overflow-x-auto">
{`export GEOCHAT_WEB_URL="${status?.origin || 'https://your-geochat-domain.com'}"
cd mobile && npm run build:apk`}
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* iOS Panel */}
        {selectedPlatform === 'ios' && (
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">GeoChat for iPhone &amp; iPad</h2>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Download the iOS App Configuration Profile (<code>.mobileconfig</code>) or add GeoChat directly from Safari.
                </p>
              </div>
              <a
                href="/api/download?platform=ios"
                className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0"
              >
                <Download className="h-4 w-4" />
                Download iOS Profile (.mobileconfig)
              </a>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-hairline)] p-4 space-y-2">
                <div className="text-xs font-semibold">Option 1: Safari Home Screen App</div>
                <ol className="text-xs text-[var(--text-secondary)] space-y-1.5 list-decimal list-inside">
                  <li>Open this page in <strong>Safari</strong> on iOS.</li>
                  <li>
                    Tap the <Share className="inline h-3.5 w-3.5 mx-0.5 text-[var(--accent)]" /> <strong>Share</strong> button.
                  </li>
                  <li>Select <strong>Add to Home Screen</strong> → <strong>Add</strong>.</li>
                </ol>
              </div>

              <div className="rounded-xl bg-[var(--bg-app)] border border-[var(--border-hairline)] p-4 space-y-2">
                <div className="text-xs font-semibold">Option 2: iOS Profile / Xcode IPA</div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  After downloading <code>GeoChat-iOS.mobileconfig</code>, open <strong>Settings → Profile Downloaded → Install</strong>. For App Store <code>.ipa</code> distribution, build <code>mobile/</code> on macOS Xcode.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
