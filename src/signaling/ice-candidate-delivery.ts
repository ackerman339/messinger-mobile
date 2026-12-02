import { wsClient } from '@/src/clients/websocket-client';
import type { Candidate } from '../types/call';

const RETRY_MS = 2000;
const SEND_WINDOW = 16;
const MAX_PENDING = 256;
const MAX_NEGOTIATIONS = 4;

type IceCandidate = Candidate['candidate'];
type LocalCandidate = {
  candidate: IceCandidate;
  sequence: number;
  nextAttemptAt: number;
};
type ConfirmedRoute = {
  callId: string;
  negotiationId: string;
  connectionId: string;
};
type IncomingCandidates = {
  legacy: IceCandidate[];
  sequenced: Map<number, IceCandidate>;
  nextSequence: number;
  needsAck: boolean;
};

function iceFragments(sdp?: string) {
  return new Set(
    Array.from(
      sdp?.matchAll(/^a=ice-ufrag:([^\r\n]+)$/gm) ?? [],
      (match) => match[1],
    ),
  );
}

export function matchesIceCandidate(candidate: IceCandidate, sdp: string) {
  const fragment =
    candidate?.usernameFragment ??
    candidate?.candidate?.match(/\sufrag\s+(\S+)/)?.[1];
  return !fragment || iceFragments(sdp).has(fragment);
}

export function createIceCandidateDelivery() {
  const pending: LocalCandidate[] = [];
  const incoming = new Map<string, IncomingCandidates>();
  let route: ConfirmedRoute | undefined;
  let supportsAck: boolean | undefined;
  let local:
    { negotiationId: string; sdp: string; fragments: Set<string> } | undefined;
  let nextSequence = 1;
  let sentThrough = 0;

  function reset(keepNegotiationId?: string) {
    for (const id of incoming.keys()) {
      if (id !== keepNegotiationId) incoming.delete(id);
    }
    pending.length = 0;
    route = undefined;
    supportsAck = undefined;
    local = undefined;
    nextSequence = 1;
    sentThrough = 0;
  }

  function confirm(next?: ConfirmedRoute) {
    if (next && next.connectionId !== route?.connectionId) {
      for (const item of pending) item.nextAttemptAt = 0;
    }
    route = next;
    flush();
  }

  function beginLocal(negotiationId: string, sdp: string) {
    local = { negotiationId, sdp, fragments: iceFragments(sdp) };
  }

  function queueLocal(
    negotiationId: string,
    candidate: IceCandidate,
    eventSdp?: string,
  ) {
    if (local?.negotiationId !== negotiationId || pending.length >= MAX_PENDING)
      return;

    // The Android bridge updates localDescription from the candidate event, even when it omits
    // usernameFragment. This also keeps a late end-of-candidates event in its own generation.
    const { fragments, sdp } = local;
    const eventFragments = iceFragments(eventSdp);
    if (
      (fragments.size &&
        [...eventFragments].some((fragment) => !fragments.has(fragment))) ||
      !matchesIceCandidate(candidate, sdp)
    )
      return;

    pending.push({ candidate, sequence: nextSequence++, nextAttemptAt: 0 });
    flush();
  }

  function setPeerSupport(value: boolean) {
    supportsAck = value;
    flush();
  }

  function flush(now = Date.now()) {
    if (
      !route ||
      wsClient.authenticated !== true ||
      wsClient.connectionId !== route.connectionId
    )
      return;

    const { callId, negotiationId } = route;
    const queue = incoming.get(negotiationId);
    if (queue?.needsAck) {
      if (
        !wsClient.emit('CALL_ICE_CANDIDATE_ACK', {
          callId,
          negotiationId,
          sequence: queue.nextSequence - 1,
        })
      )
        return;
      queue.needsAck = false;
    }

    if (supportsAck === undefined) return;
    if (!supportsAck) {
      while (pending.length) {
        if (
          !wsClient.emit('CALL_ICE_CANDIDATE', {
            callId,
            negotiationId,
            candidate: pending[0].candidate,
          })
        )
          return;
        pending.shift();
      }
      return;
    }

    for (const item of pending.slice(0, SEND_WINDOW)) {
      if (item.nextAttemptAt > now) continue;
      const { sequence, candidate } = item;
      if (
        !wsClient.emit('CALL_ICE_CANDIDATE', {
          callId,
          negotiationId,
          candidate,
          sequence,
        })
      )
        return;
      item.nextAttemptAt = now + RETRY_MS;
      sentThrough = Math.max(sentThrough, sequence);
    }
  }

  function acknowledge(sequence: number) {
    if (
      !Number.isSafeInteger(sequence) ||
      sequence < 1 ||
      sequence > sentThrough
    )
      return;
    while (pending.length && pending[0].sequence <= sequence) pending.shift();
    flush();
  }

  function queueRemote({ negotiationId, candidate, sequence }: Candidate) {
    if (
      sequence !== undefined &&
      (!Number.isSafeInteger(sequence) || sequence < 1)
    )
      return false;
    let queue = incoming.get(negotiationId);
    if (!queue) {
      if (incoming.size >= MAX_NEGOTIATIONS) return false;
      queue = {
        legacy: [],
        sequenced: new Map(),
        nextSequence: 1,
        needsAck: false,
      };
      incoming.set(negotiationId, queue);
    }
    if (sequence === undefined) {
      if (queue.legacy.length >= MAX_PENDING) return false;
      queue.legacy.push(candidate);
    } else if (sequence < queue.nextSequence) {
      queue.needsAck = true;
    } else {
      if (
        sequence >= queue.nextSequence + MAX_PENDING ||
        queue.sequenced.has(sequence)
      )
        return false;
      queue.sequenced.set(sequence, candidate);
    }
    return true;
  }

  async function applyRemote(
    negotiationId: string,
    isCurrent: () => boolean,
    apply: (candidate: IceCandidate) => Promise<void>,
  ) {
    const queue = incoming.get(negotiationId);
    if (!queue) return;

    while (queue.legacy.length && isCurrent())
      await apply(queue.legacy.shift()!);
    while (queue.sequenced.has(queue.nextSequence) && isCurrent()) {
      const sequence = queue.nextSequence;
      await apply(queue.sequenced.get(sequence)!);
      queue.sequenced.delete(sequence);
      queue.nextSequence++;
      queue.needsAck = true;
    }
    if (queue.needsAck && isCurrent()) flush();
  }

  return {
    reset,
    confirm,
    beginLocal,
    queueLocal,
    setPeerSupport,
    flush,
    acknowledge,
    queueRemote,
    applyRemote,
  };
}
