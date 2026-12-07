import os from 'os';
import path from 'path';
import dotenv from 'dotenv';
import * as mediasoup from 'mediasoup';
import type { types as mediasoupTypes } from 'mediasoup';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });

export const mediaConfig = {
  port: Number(process.env.MEDIASOUP_PORT || 4001),
  appUrl: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/cadence',
  redisUrl: process.env.REDIS_URL || '',
  jwtSecret: process.env.JWT_SECRET || '',
  listenIp: process.env.MEDIASOUP_LISTEN_IP || '0.0.0.0',
  announcedIp: process.env.MEDIASOUP_ANNOUNCED_IP || '127.0.0.1',
  rtcMinPort: Number(process.env.MEDIASOUP_MIN_PORT || 40000),
  rtcMaxPort: Number(process.env.MEDIASOUP_MAX_PORT || 40100),
  maxParticipants: Number(process.env.MEDIASOUP_MAX_PARTICIPANTS || 12),
  numWorkers: Number(process.env.MEDIASOUP_WORKERS || Math.min(os.cpus().length, 2)),
  mediaCodecs: [
    {
      kind: 'audio',
      mimeType: 'audio/opus',
      clockRate: 48000,
      channels: 2,
    },
    {
      kind: 'video',
      mimeType: 'video/VP8',
      clockRate: 90000,
      parameters: {
        'x-google-start-bitrate': 1000,
      },
    },
    {
      kind: 'video',
      mimeType: 'video/H264',
      clockRate: 90000,
      parameters: {
        'packetization-mode': 1,
        'profile-level-id': '42e01f',
        'level-asymmetry-allowed': 1,
      },
    },
  ] as mediasoupTypes.RtpCodecCapability[],
};

class WorkerManager {
  private workers: mediasoupTypes.Worker[] = [];
  private nextIndex = 0;

  async init(): Promise<void> {
    if (this.workers.length > 0) return;
    const count = Math.max(1, mediaConfig.numWorkers);
    for (let i = 0; i < count; i++) {
      const worker = await this.spawnWorker(i);
      this.workers.push(worker);
    }
    console.log(`[Mediasoup] Spawned ${this.workers.length} worker(s)`);
  }

  private async spawnWorker(index: number): Promise<mediasoupTypes.Worker> {
    const worker = await mediasoup.createWorker({
      logLevel: 'warn',
      rtcMinPort: mediaConfig.rtcMinPort,
      rtcMaxPort: mediaConfig.rtcMaxPort,
    });

    worker.on('died', (error) => {
      console.error(`[Mediasoup] Worker ${index} (pid ${worker.pid}) died:`, error);
      // Replace dead worker after brief delay
      setTimeout(async () => {
        try {
          const replacement = await this.spawnWorker(index);
          this.workers[index] = replacement;
        } catch (err) {
          console.error('[Mediasoup] Failed to respawn worker:', err);
        }
      }, 2000);
    });

    return worker;
  }

  getNextWorker(): mediasoupTypes.Worker {
    if (this.workers.length === 0) {
      throw new Error('Mediasoup workers not initialized');
    }
    const worker = this.workers[this.nextIndex % this.workers.length];
    this.nextIndex = (this.nextIndex + 1) % this.workers.length;
    return worker;
  }

  getWorkerCount(): number {
    return this.workers.length;
  }
}

export const workerManager = new WorkerManager();
