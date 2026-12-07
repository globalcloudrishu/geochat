import { io, type Socket } from 'socket.io-client';
import { apiFetch } from './api';

const SIGNALING_URL =
  process.env.NEXT_PUBLIC_SIGNALING_URL || 'http://localhost:4000';
const MEDIASOUP_URL =
  process.env.NEXT_PUBLIC_MEDIASOUP_URL || 'http://localhost:4001';

let signalingSocket: Socket | null = null;
let mediasoupSocket: Socket | null = null;

async function fetchSocketToken(): Promise<string> {
  const res = await apiFetch<{ socketToken: string }>('/api/auth/me', {
    method: 'POST',
  });
  return res.socketToken;
}

export async function connectSignalingSocket(): Promise<Socket> {
  if (signalingSocket && signalingSocket.connected) {
    return signalingSocket;
  }
  if (signalingSocket) {
    signalingSocket.disconnect();
    signalingSocket = null;
  }

  const token = await fetchSocketToken();
  const socket = io(SIGNALING_URL, {
    withCredentials: true,
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 1000,
  });

  signalingSocket = socket;
  return socket;
}

export function getSignalingSocket(): Socket | null {
  return signalingSocket;
}

export async function connectMediasoupSocket(): Promise<Socket> {
  if (mediasoupSocket && mediasoupSocket.connected) {
    return mediasoupSocket;
  }
  if (mediasoupSocket) {
    mediasoupSocket.disconnect();
    mediasoupSocket = null;
  }

  const token = await fetchSocketToken();
  const socket = io(MEDIASOUP_URL, {
    withCredentials: true,
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 5,
  });

  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Media server connection timeout')), 10000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  mediasoupSocket = socket;
  return socket;
}

export function disconnectAllSockets(): void {
  if (signalingSocket) {
    signalingSocket.disconnect();
    signalingSocket = null;
  }
  if (mediasoupSocket) {
    mediasoupSocket.disconnect();
    mediasoupSocket = null;
  }
}
