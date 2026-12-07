import http from 'http';
import { Server } from 'socket.io';
import { connectDB } from '../../server/lib/db';
import { SESSION_COOKIE_NAME, verifySessionToken } from '../../server/auth/jwt';
import { parseCookies } from '../../server/middleware/auth';
import { UserModel } from '../../server/models/User';
import { mediaConfig, workerManager } from '../workers/workerManager';
import { roomManager } from '../rooms/roomManager';
import { registerMediasoupSocket } from '../signaling/socketHandler';

async function startMediasoupServer() {
  await connectDB();
  console.log('[Mediasoup] Connected to MongoDB');

  await workerManager.init();

  const httpServer = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          service: 'cadence-mediasoup-sfu',
          workers: workerManager.getWorkerCount(),
          activeRooms: roomManager.getRoomCount(),
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const io = new Server(httpServer, {
    cors: {
      origin: mediaConfig.appUrl,
      credentials: true,
    },
    pingTimeout: 25000,
    pingInterval: 10000,
  });

  io.use(async (socket, next) => {
    try {
      let token = socket.handshake.auth?.token as string | undefined;
      if (!token) {
        const cookies = parseCookies(socket.handshake.headers.cookie);
        token = cookies[SESSION_COOKIE_NAME];
      }
      if (!token) {
        return next(new Error('Authentication required'));
      }

      const payload = await verifySessionToken(token);
      if (!payload) {
        return next(new Error('Invalid or expired session token'));
      }

      const user = await UserModel.findById(payload.userId);
      if (!user || !user.isVerified) {
        return next(new Error('Account not found or unverified'));
      }

      socket.data.userId = user._id.toString();
      socket.data.fullName = user.fullName;
      socket.data.username = user.username;
      socket.data.profilePicture = user.profilePicture;
      next();
    } catch {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    registerMediasoupSocket(io, socket);
  });

  httpServer.listen(mediaConfig.port, () => {
    console.log(`[Mediasoup] SFU signaling server listening on http://localhost:${mediaConfig.port}`);
  });
}

startMediasoupServer().catch((err) => {
  console.error('[Mediasoup Fatal Error]', err);
  process.exit(1);
});
