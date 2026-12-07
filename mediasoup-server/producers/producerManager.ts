import type { types as mediasoupTypes } from 'mediasoup';

export interface ManagedProducer {
  producer: mediasoupTypes.Producer;
  userId: string;
  source: 'mic' | 'camera' | 'screen';
}

export async function createPeerProducer(params: {
  transport: mediasoupTypes.WebRtcTransport;
  kind: mediasoupTypes.MediaKind;
  rtpParameters: mediasoupTypes.RtpParameters;
  userId: string;
  source: 'mic' | 'camera' | 'screen';
  audioLevelObserver?: mediasoupTypes.AudioLevelObserver;
}): Promise<mediasoupTypes.Producer> {
  const producer = await params.transport.produce({
    kind: params.kind,
    rtpParameters: params.rtpParameters,
    appData: {
      userId: params.userId,
      source: params.source,
    },
  });

  if (params.kind === 'audio' && params.audioLevelObserver) {
    await params.audioLevelObserver.addProducer({ producerId: producer.id }).catch(() => {});
  }

  return producer;
}
