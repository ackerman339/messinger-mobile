import { hasGroupCall } from '../group-calls/occupancy';
import { createCallSession } from '../state/call-session';
import { isTerminal } from '../types/call';
import { wsClient } from '@/src/clients/websocket-client';

import type { CallServerPayloads } from '../types/call';
import type { CallLifecycle } from '../services/call-lifecycle';
import type { CallNegotiation } from '../services/call-negotiation';
import type { CallStore } from '../state/call-store';

export function createCallEventHandlers(
  store: CallStore,
  lifecycle: CallLifecycle,
  negotiation: CallNegotiation,
) {
  function handleCreated(data: CallServerPayloads['CALL_CREATED']) {
    const session = store.getSession();

    if (
      store.terminalIds.has(data.callId) ||
      !session ||
      session.closed ||
      session.view.incoming ||
      session.view.callId ||
      data.calleeId !== session.view.participantId ||
      (data.requestId && data.requestId !== session.requestId)
    ) {
      return;
    }
    session.view.callId = data.callId;
    if (session.cancelled) {
      wsClient.emit('CALL_END', { callId: data.callId });
      lifecycle.finish(session);
      return;
    }
    if (isTerminal(data.status)) {
      lifecycle.finish(session, data.status);
      return;
    }
    store.publish(session, { callId: data.callId, status: data.status, expiresAt: data.expiresAt });
  }

  function handleIncoming(data: CallServerPayloads['CALL_INCOMING']) {
    if (hasGroupCall()) return;
    if (store.terminalIds.has(data.callId)) {
      return;
    }
    const current = store.getSession();
    if (current && !current.closed) {
      // Push may have created this session before the socket delivered caller metadata.
      if (current.view.callId === data.callId && current.view.incoming && data.callerName?.trim())
        store.publish(current, { participantName: data.callerName.trim().slice(0, 100) });
      return;
    }
    const session = createCallSession({
      callId: data.callId,
      participantId: data.callerId,
      participantName: data.callerName?.trim().slice(0, 100) || undefined,
      incoming: true,
      media: data.media,
      status: 'ringing',
      selected: false,
      expiresAt: data.expiresAt,
      muted: false,
      cameraOff: false,
    });
    store.setSession(session);
    store.publish(session);
  }

  async function handleAccept(data: CallServerPayloads['CALL_ACCEPT']) {
    const session = store.match(data.callId);
    if (!session) {
      return;
    }
    if (session.cancelled) {
      wsClient.emit('CALL_END', { callId: data.callId });
      return;
    }
    store.publish(session, {
      status: data.status,
      selected: data.isSelectedConnection,
      expiresAt: data.connectionExpiresAt,
      notice: data.isSelectedConnection ? undefined : 'Llamada atendida en otro dispositivo',
    });
    session.notificationAction = undefined;
    store.publish(session, { answering: false });
    session.deadline = data.connectionExpiresAt;
    if (!data.isSelectedConnection) {
      lifecycle.finish(session, 'ended', 'Llamada atendida en otro dispositivo');
      return;
    }
    if (data.shouldInitiateNegotiation && !session.negotiationRequest && !session.negotiation) {
      negotiation.requestNegotiation(session, 'INITIAL');
    }
  }

  function handleReject(data: CallServerPayloads['CALL_REJECT']) {
    const session = store.match(data.callId);
    if (session) {
      store.publish(session, { remoteEnded: true });
      lifecycle.finish(session, data.status);
    }
  }

  function handleEnd(data: CallServerPayloads['CALL_END']) {
    const session = store.match(data.callId);
    if (session) {
      if (session.view.incoming && data.callerName?.trim())
        store.publish(session, { participantName: data.callerName.trim().slice(0, 100) });
      store.publish(session, { remoteEnded: true });
      lifecycle.finish(
        session,
        data.status ?? (data.reason === 'NO_ANSWER' ? 'missed' : 'ended'),
        data.reason,
      );
    }
  }

  function handleConnected(data: CallServerPayloads['CALL_CONNECTED']) {
    const session = store.match(data.callId);
    if (!session) {
      return;
    }
    session.deadline = data.connectionExpiresAt;
    store.publish(session, {
      status: data.status,
      connectedAt: data.connectedAt,
      expiresAt: data.connectionExpiresAt,
    });
  }

  function handleState(data: CallServerPayloads['CALL_STATE']) {
    const session = store.getSession();
    if (
      !session ||
      session.closed ||
      session.syncId !== data.syncId ||
      (session.view.callId
        ? session.view.callId !== data.call.callId
        : session.requestId !== data.call.requestId)
    ) {
      return;
    }
    const call = data.call;
    session.view.callId = call.callId;
    session.signalingLostAt = undefined;
    session.peerAvailable = call.peerAvailable;
    if (call.isSelectedConnection && wsClient.connectionId) {
      session.connectionIds = [wsClient.connectionId];
    }
    const notificationAction = session.notificationAction;
    const wasInspecting =
      session.view.incoming && session.view.status === 'requesting' && !notificationAction;
    // Metadata, not the notification payload, determines role, participant and initial media.
    store.publish(session, {
      participantId: call.role === 'CALLEE' ? call.callerId : call.calleeId,
      incoming: call.role === 'CALLEE',
      media: call.media,
    });
    if (call.isTerminal || isTerminal(call.status)) {
      store.publish(session, { remoteEnded: true });
      lifecycle.finish(session, call.status);
      return;
    }
    if (session.cancelled) {
      wsClient.emit('CALL_END', { callId: call.callId });
      return;
    }
    session.deadline = call.recoveryExpiresAt ?? call.connectionExpiresAt;
    store.publish(session, {
      status: call.status,
      notice: wasInspecting ? undefined : session.view.notice,
      answering: call.status === 'ringing' && session.view.answering,
      selected: call.isSelectedConnection,
      connectedAt: call.connectedAt,
      expiresAt: call.expiresAt ?? session.deadline,
    });
    lifecycle.updateConnectionNotice(session);
    if (!call.isSelectedConnection) {
      lifecycle.cleanup(session);
      if (call.status === 'accepted' || call.status === 'connected') {
        lifecycle.finish(session, 'ended', 'Llamada atendida en otro dispositivo');
        return;
      }
    }
    if (notificationAction) {
      session.notificationAction = undefined;
      const stillRinging = call.status === 'ringing' && call.role === 'CALLEE';
      const expired = !!call.expiresAt && Date.parse(call.expiresAt) <= Date.now();
      if (stillRinging && !expired && !session.notificationResponseSent) {
        session.notificationResponseSent = true;
        if (notificationAction === 'reject') {
          lifecycle.end(true);
        } else {
          store.publish(session, { notice: 'Atendiendo llamada…' });
          void lifecycle.accept();
        }
      } else {
        if (stillRinging && expired) {
          lifecycle.finish(session, 'missed', 'La llamada ya expiró.');
          return;
        }
        store.publish(session, {
          answering: false,
          notice: 'Esta llamada ya no está disponible para atender.',
        });
      }
    }
    if (data.negotiation && call.isSelectedConnection) {
      if (session.negotiation?.negotiationId !== data.negotiation.negotiationId) {
        const current = data.negotiation;
        negotiation.setNegotiation(session, current);
        if (current.isOfferer && current.status === 'PENDING') {
          negotiation.createOffer(session, current);
        }
      } else {
        session.negotiation.status = data.negotiation.status;
      }
      if (data.negotiation.status === 'COMPLETED') {
        session.delivery.clear();
      }
      const offer = session.pendingOffer;
      session.pendingOffer = undefined;
      if (offer?.negotiationId === call.currentNegotiationId) {
        negotiation.receive(session, 'CALL_OFFER', offer);
      }
    }
    if (call.isSelectedConnection) negotiation.syncMedia(session, data);
  }
  return {
    handleCreated,
    handleIncoming,
    handleAccept,
    handleReject,
    handleEnd,
    handleConnected,
    handleState,
  };
}
