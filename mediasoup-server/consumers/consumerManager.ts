import type { types as mediasoupTypes } from 'mediasoup';

export async function createPeerConsumer(params: {
  router: mediasoupTypes.Router;
  transport: mediasoupTypes.WebRtcTransport;
  producer: mediasoupTypes.Producer;
  rtpCapabilities: mediasoupTypes.RtpCapabilities;
  consumerUserId: string;
}): Promise<mediasoupTypes.Consumer> {
  const { router, transport, producer, rtpCapabilities, consumerUserId } = params;

  if (!router.canConsume({ producerId: producer.id, rtpCapabilities })) {
    throw new Error('Client RTP capabilities cannot consume this producer');
  }

  const consumer = await transport.consume({
    producerId: producer.id,
    rtpCapabilities,
    paused: true,
    appData: {
      consumerUserId,
      producerUserId: producer.appData?.userId,
      source: producer.appData?.source,
    },
  });

  return consumer;
}
