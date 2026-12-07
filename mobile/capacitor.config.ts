import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.GEOCHAT_WEB_URL || 'http://10.0.2.2:3000';

const config: CapacitorConfig = {
  appId: 'app.geochat.messenger',
  appName: 'GeoChat',
  webDir: 'www',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'automatic',
    allowsLinkPreview: false,
  },
};

export default config;
