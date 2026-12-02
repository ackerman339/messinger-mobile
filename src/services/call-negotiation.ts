import type { RTCPeerConnection } from 'react-native-webrtc';
import { sdpHash } from '../signaling/sdp-hash';
import { matchesIceCandidate } from '../signaling/ice-candidate-delivery';
import type { Negotiation, SignalAck, CallServerPayloads } from '../types/call';
import type { CallLifecycle } from './call-lifecycle';
import type { CallStore } from '../state/call-store';
import type { CallSession as Session } from '../state/call-session';
import { wsClient } from '@/src/clients/websocket-client';
import { randomUUID } from 'expo-crypto';

const MEDIA_DISCONNECT_GRACE_MS = 3000;

export function createCallNegotiation(store: CallStore, lifecycle: CallLifecycle) {
  function setNegotiation(session: Session, negotiation: Negotiation) {
    if (session.negotiation) {
      session.retired.add(session.negotiation.negotiationId);
    }
    session.negotiation = negotiation;
    session.delivery.clear();
    session.iceDelivery.reset(negotiation.negotiationId);
    session.negotiationRequest = undefined;
  }

  function enqueue(session: Session, task: () => Promise<void>) {
    session.queue = session.queue
      .then(async () => {
        if (store.live(session)) {
          await task();
        }
      })
      .catch((error) => {
        if (store.live(session)) {
          lifecycle.fail(session, error);
        }
      });
  }

  function prepare(session: Session): Promise<RTCPeerConnection> {
    return session.rtc.prepare(session.view.media, {
      callId: session.view.callId!,
      isActive: () => store.live(session),
      onCandidate: (candidate, localSdp) => {
        if (session.negotiation) {
          session.iceDelivery.queueLocal(session.negotiation.negotiationId, candidate, localSdp);
        }
      },
      onStreams: (local, remote) => store.publish(session, { local, remote }),
      onConnectionState: (state) => handlePeerState(session, state),
      onDeviceEnded: (kind) =>
        store.publish(session, {
          error: `El dispositivo de ${kind === 'audio' ? 'audio' : 'video'} dejó de estar disponible.`,
        }),
    });
  }

  function handlePeerState(session: Session, state: string) {
    if (state === 'connected') {
      session.mediaDisconnectedAt = undefined;
      if (!session.connectedReported) {
        session.connectedReported = true;
        wsClient.emit('CALL_CONNECTED', { callId: session.view.callId! });
      }
      reportRecovered(session);
    } else if (
      (state === 'failed' || state === 'disconnected') &&
      session.mediaDisconnectedAt === undefined
    ) {
      session.mediaDisconnectedAt = Date.now();
      wsClient.probeConnection();
      lifecycle.sync(session);
    }
    lifecycle.updateConnectionNotice(session);
  }

  function reportRecovered(session: Session) {
    const current = session.negotiation;
    const peer = session.rtc.peer;
    if (
      current?.type !== 'ICE_RESTART' ||
      current.status !== 'COMPLETED' ||
      session.remoteNegotiationId !== current.negotiationId ||
      peer?.connectionState !== 'connected' ||
      (peer.iceConnectionState !== 'connected' && peer.iceConnectionState !== 'completed')
    ) return;
    wsClient.emit('CALL_RECOVERED', {
      callId: session.view.callId!,
      negotiationId: current.negotiationId,
    });
  }

  function createOffer(session: Session, current: Negotiation) {
    enqueue(session, async () => {
      const isCurrent = () =>
        store.live(session) && session.negotiation?.negotiationId === current.negotiationId;
      if (!isCurrent()) return;
      const peer = await prepare(session);
      if (!isCurrent()) return;
      const restarting = current.type === 'ICE_RESTART';
      if (restarting) await session.rtc.refreshIceServers(peer);
      if (!isCurrent()) return;
      const offer = await peer.createOffer(restarting ? { iceRestart: true } : undefined);
      if (!isCurrent()) return;
      session.iceDelivery.beginLocal(current.negotiationId, offer.sdp ?? '');
      await peer.setLocalDescription(offer);
      if (!isCurrent()) return;
      await deliver(session, 'CALL_OFFER', peer.localDescription!.sdp);
    });
  }

  function syncMedia(session: Session, state: CallServerPayloads['CALL_STATE']) {
    const { call, negotiation } = state;
    const connectionId = wsClient.connectionId;
    if (negotiation && ['CANCELLED', 'EXPIRED', 'FAILED'].includes(negotiation.status)) {
      session.retired.add(negotiation.negotiationId);
      session.iceDelivery.reset();
    }
    const canSendIce =
      connectionId &&
      call.peerAvailable === true &&
      negotiation &&
      call.currentNegotiationId === negotiation.negotiationId &&
      !session.retired.has(negotiation.negotiationId);
    session.iceDelivery.confirm(
      canSendIce
        ? { callId: call.callId, negotiationId: negotiation.negotiationId, connectionId }
        : undefined,
    );
    const peer = session.rtc.peer;
    if (call.status === 'accepted' && peer?.connectionState === 'connected') {
      wsClient.emit('CALL_CONNECTED', { callId: call.callId });
    }
    if (call.peerAvailable !== true) return;

    if (call.status === 'accepted' && !session.view.incoming && !negotiation) {
      requestNegotiation(session, 'INITIAL');
    } else if (
      call.status === 'connected' &&
      !call.recoveryExpiresAt &&
      peer &&
      peer.signalingState === 'stable' &&
      (peer.connectionState === 'failed' ||
        peer.iceConnectionState === 'failed' ||
        (session.mediaDisconnectedAt !== undefined &&
          Date.now() - session.mediaDisconnectedAt >= MEDIA_DISCONNECT_GRACE_MS))
    ) {
      requestNegotiation(session, 'ICE_RESTART');
    }

    const recoveredAt = session.view.incoming
      ? negotiation?.calleeRecoveredAt
      : negotiation?.callerRecoveredAt;
    if (call.recoveryExpiresAt && Date.parse(call.recoveryExpiresAt) > Date.now() && !recoveredAt)
      reportRecovered(session);
  }

  function requestNegotiation(session: Session, type: 'INITIAL' | 'ICE_RESTART') {
    session.negotiationRequest ??= randomUUID();
    wsClient.emit('CALL_NEGOTIATION_INIT', {
      callId: session.view.callId!,
      requestId: session.negotiationRequest,
      type,
    });
  }

  async function deliver(session: Session, type: 'CALL_OFFER' | 'CALL_ANSWER', sdp: string) {
    const negotiationId = session.negotiation!.negotiationId;
    const signalId = await sdpHash(sdp);
    if (!store.live(session) || session.negotiation?.negotiationId !== negotiationId) {
      return;
    }
    session.delivery.send(session.view.callId!, negotiationId, type, signalId, sdp);
  }

  function receive(
    session: Session,
    type: 'CALL_OFFER' | 'CALL_ANSWER',
    data: CallServerPayloads['CALL_ANSWER'],
  ) {
    enqueue(session, async () => {
      if (
        session.negotiation?.negotiationId !== data.negotiationId ||
        session.retired.has(data.negotiationId)
      ) {
        return;
      }
      if ((await sdpHash(data.sdp)) !== data.signalId) {
        throw new Error('La firma de la señal SDP no coincide.');
      }
      if (!store.live(session) || session.negotiation?.negotiationId !== data.negotiationId) {
        return;
      }
      const key = `${type}:${data.signalId}`;
      const ack: SignalAck = {
        callId: data.callId,
        negotiationId: data.negotiationId,
        signalType: type,
        signalId: data.signalId,
      };
      if (session.applied.has(key)) {
        wsClient.emit('CALL_SIGNAL_ACK', ack);
        return;
      }
      const peer = await prepare(session);
      if (!store.live(session) || session.negotiation?.negotiationId !== data.negotiationId) {
        return;
      }
      if (type === 'CALL_OFFER' && session.negotiation.type === 'ICE_RESTART') {
        await session.rtc.refreshIceServers(peer);
        if (!store.live(session) || session.negotiation?.negotiationId !== data.negotiationId) {
          return;
        }
      }
      await peer.setRemoteDescription({
        type: type === 'CALL_OFFER' ? 'offer' : 'answer',
        sdp: data.sdp,
      });
      if (!store.live(session)) {
        return;
      }
      if (session.negotiation?.negotiationId !== data.negotiationId) {
        return;
      }
      session.remoteNegotiationId = data.negotiationId;
      session.applied.add(key);
      session.iceDelivery.setPeerSupport(data.supportsIceCandidateAck === true);
      wsClient.emit('CALL_SIGNAL_ACK', ack);
      await flushCandidates(session, data.negotiationId);
      if (!store.live(session)) {
        return;
      }
      if (type === 'CALL_OFFER') {
        const answer = await peer.createAnswer();
        if (!store.live(session) || session.negotiation?.negotiationId !== data.negotiationId) {
          return;
        }
        session.iceDelivery.beginLocal(data.negotiationId, answer.sdp ?? '');
        await peer.setLocalDescription(answer);
        if (!store.live(session) || session.negotiation?.negotiationId !== data.negotiationId) {
          return;
        }
        await deliver(session, 'CALL_ANSWER', peer.localDescription!.sdp);
      }
    });
  }

  async function flushCandidates(session: Session, negotiationId: string) {
    if (
      session.negotiation?.negotiationId !== negotiationId ||
      session.retired.has(negotiationId) ||
      session.remoteNegotiationId !== negotiationId ||
      !session.rtc.peer?.remoteDescription
    ) {
      return;
    }
    const peer = session.rtc.peer;
    await session.iceDelivery.applyRemote(
      negotiationId,
      () =>
        store.live(session) &&
        session.negotiation?.negotiationId === negotiationId &&
        !session.retired.has(negotiationId),
      async (candidate) => {
        if (matchesIceCandidate(candidate, peer.remoteDescription!.sdp)) {
          await peer.addIceCandidate(candidate ?? undefined);
        }
      },
    );
  }
  return { setNegotiation, enqueue, receive, flushCandidates, createOffer, syncMedia, reportRecovered, requestNegotiation };
}
export type CallNegotiation = ReturnType<typeof createCallNegotiation>;
