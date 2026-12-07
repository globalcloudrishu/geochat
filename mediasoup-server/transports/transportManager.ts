import type { types as mediasoupTypes } from 'mediasoup';
import { mediaConfig } from '../workers/workerManager';

export async function createWebRtcTransport(
  router: mediasoupTypes.Router,
  userId: string,
  direction: 'send' | 'recv'
): Promise<mediasoupTypes.WebRtcTransport> {
  const transport = await router.createWebRtcTransport({
    listenInfos: [
      {
        protocol: 'udp',
        ip: mediaConfig.listenIp,
        announcedAddress: mediaConfig.announcedIp,
      },
      {
        protocol: 'tcp',
        ip: mediaConfig.listenIp,
        announcedAddress: mediaConfig.announcedIp,
      },
    ],
    enableUdp: true,
    enableTcp: true,
    preferUdp: true,
    initialAvailableOutgoingBitrate: 1_000_000,
    appData: { userId, direction },
  });

  await transport.setMaxIncomingBitrate(1_500_000).catch(() => {
    // Some platforms ignore max incoming bitrate; safe to ignore
  });

  return transport;
}
