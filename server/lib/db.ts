import mongoose from 'mongoose';
import { env } from './env';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

const globalForMongoose = globalThis as unknown as {
  __cadenceMongooseCache?: MongooseCache;
};

const cached: MongooseCache = globalForMongoose.__cadenceMongooseCache ?? {
  conn: null,
  promise: null,
};

globalForMongoose.__cadenceMongooseCache = cached;

export async function connectDB(): Promise<typeof mongoose> {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (!cached.promise) {
    const uri = process.env.MONGODB_URI || env.MONGODB_URI;
    mongoose.connection.on('error', (err) => {
      console.warn('[MongoDB Connection Warning]', err.message);
    });
    cached.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        maxPoolSize: 20,
        serverSelectionTimeoutMS: 20000,
        connectTimeoutMS: 20000,
        socketTimeoutMS: 45000,
        heartbeatFrequencyMS: 30000,
      })
      .then((m) => m);
  }

  try {
    cached.conn = await cached.promise;
  } catch (err) {
    cached.promise = null;
    throw err;
  }

  return cached.conn;
}
