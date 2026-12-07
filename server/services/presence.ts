import Redis from 'ioredis';
import { env } from '../lib/env';

class PresenceStore {
  private localSockets = new Map<string, Set<string>>();
  private redis: Redis | null = null;

  constructor() {
    const redisUrl = process.env.REDIS_URL || env.REDIS_URL;
    if (redisUrl) {
      this.redis = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
      this.redis.on('error', (err) => {
        console.error('[Presence Redis Error]', err.message);
      });
    }
  }

  async addSocket(userId: string, socketId: string): Promise<boolean> {
    let set = this.localSockets.get(userId);
    const wasOffline = !set || set.size === 0;
    if (!set) {
      set = new Set();
      this.localSockets.set(userId, set);
    }
    set.add(socketId);

    if (this.redis) {
      try {
        if (this.redis.status === 'wait') await this.redis.connect();
        await this.redis.sadd(`presence:sockets:${userId}`, socketId);
        await this.redis.sadd('presence:online_users', userId);
      } catch {
        // Fallback to localSockets already updated
      }
    }
    return wasOffline;
  }

  async removeSocket(userId: string, socketId: string): Promise<boolean> {
    const set = this.localSockets.get(userId);
    if (set) {
      set.delete(socketId);
      if (set.size === 0) {
        this.localSockets.delete(userId);
      }
    }
    let isNowOffline = !set || set.size === 0;

    if (this.redis) {
      try {
        if (this.redis.status === 'wait') await this.redis.connect();
        await this.redis.srem(`presence:sockets:${userId}`, socketId);
        const remaining = await this.redis.scard(`presence:sockets:${userId}`);
        if (remaining === 0) {
          await this.redis.srem('presence:online_users', userId);
          isNowOffline = true;
        } else {
          isNowOffline = false;
        }
      } catch {
        // Use local calculation
      }
    }

    return isNowOffline;
  }

  async isOnline(userId: string): Promise<boolean> {
    if (this.redis) {
      try {
        if (this.redis.status === 'wait') await this.redis.connect();
        const member = await this.redis.sismember('presence:online_users', userId);
        return member === 1;
      } catch {
        // Fallback
      }
    }
    const set = this.localSockets.get(userId);
    return Boolean(set && set.size > 0);
  }

  async getOnlineUserIds(userIds: string[]): Promise<Set<string>> {
    const result = new Set<string>();
    if (userIds.length === 0) return result;

    if (this.redis) {
      try {
        if (this.redis.status === 'wait') await this.redis.connect();
        const all = await this.redis.smembers('presence:online_users');
        const allSet = new Set(all);
        for (const id of userIds) {
          if (allSet.has(id)) result.add(id);
        }
        return result;
      } catch {
        // Fallback
      }
    }

    for (const id of userIds) {
      const set = this.localSockets.get(id);
      if (set && set.size > 0) result.add(id);
    }
    return result;
  }
}

export const presenceStore = new PresenceStore();
