/**
 * GeoChat Notification System:
 * - Web Audio synthesized WhatsApp-style chimes & call ringtone (no external file failures)
 * - Browser / Service Worker OS Notifications
 * - User-configurable notification preferences persisted locally
 */

export interface NotificationPrefs {
  messageNotifications: boolean;
  callNotifications: boolean;
  soundEnabled: boolean;
  showPreview: boolean;
}

const PREFS_KEY = 'geochat:notifications:v1';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  messageNotifications: true,
  callNotifications: true,
  soundEnabled: true,
  showPreview: true,
};

export function loadNotificationPrefs(): NotificationPrefs {
  if (typeof window === 'undefined') return DEFAULT_NOTIFICATION_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    return { ...DEFAULT_NOTIFICATION_PREFS, ...(JSON.parse(raw) as Partial<NotificationPrefs>) };
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export async function registerGeoChatServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

let audioCtx: AudioContext | null = null;
function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playMessageTone(): void {
  const prefs = loadNotificationPrefs();
  if (!prefs.soundEnabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.08);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  } catch {
    // Autoplay blocked before user gesture
  }
}

export function startRingtoneLoop(): () => void {
  const prefs = loadNotificationPrefs();
  if (!prefs.soundEnabled) return () => {};

  const playBurst = () => {
    const ctx = getAudioCtx();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [0, 0.24].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now + offset);
        osc.frequency.setValueAtTime(659.25, now + offset + 0.09);

        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.11, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.2);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.21);
      });
    } catch {
      // Ignore autoplay blocks
    }
  };

  playBurst();
  const interval = setInterval(playBurst, 2200);
  return () => clearInterval(interval);
}

export async function showSystemNotification(options: {
  title: string;
  body: string;
  tag?: string;
  conversationId?: string | null;
}): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const icon = '/icons/icon-192.png';
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(options.title, {
        body: options.body,
        icon,
        badge: icon,
        tag: options.tag,
        data: {
          url: '/',
          conversationId: options.conversationId || null,
        },
      });
      return;
    }
    const n = new Notification(options.title, {
      body: options.body,
      icon,
      tag: options.tag,
    });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // Notification blocked by platform
  }
}
