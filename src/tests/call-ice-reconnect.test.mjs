import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  createNotificationLoader,
  flush,
} from './notification-test-loader.mjs';

const events = new Map();
const sent = [];
const peers = [];
const ws = {
  authenticated: true,
  connectionId: 'first-socket',
  emit(type, data) {
    sent.push({ type, data });
    return true;
  },
  on(type, handler) {
    events.set(type, handler);
    return () => events.delete(type);
  },
};

const sdp = (fragment) => `v=0\r\na=ice-ufrag:${fragment}\r\n`;
const hash = (value) => createHash('sha256').update(value).digest('hex');

class NativePeer {
  stateEvents = new Map();
  received = [];
  answers = 0;

  constructor() {
    peers.push(this);
  }

  addEventListener(type, handler) {
    this.stateEvents.set(type, handler);
  }
  async setRemoteDescription(description) {
    this.remoteDescription = description;
  }
  async createAnswer() {
    return { type: 'answer', sdp: sdp(`local-${++this.answers}`) };
  }
  async setLocalDescription(description) {
    this.localDescription = description;
  }
  async addIceCandidate(candidate) {
    this.received.push(candidate);
  }
  async setConfiguration() {}
  close() {}

  candidate(value, description = this.localDescription) {
    const current = this.localDescription;
    // The bridge exposes the native event's description before dispatching icecandidate.
    this.localDescription = description;
    this.stateEvents.get('icecandidate')({
      candidate:
        value === null ? null : { toJSON: () => ({ candidate: value }) },
    });
    this.localDescription = current;
  }
}

globalThis.__notificationTest = {
  ws,
  hash,
  native: { AppState: { addEventListener: () => ({ remove() {} }) } },
  rtc: {
    RTCPeerConnection: NativePeer,
    mediaDevices: {
      getUserMedia: async () => ({ getTracks: () => [], release() {} }),
    },
  },
};
const load = createNotificationLoader({
  '/clients/websocket-client.ts':
    'export const wsClient = globalThis.__notificationTest.ws;',
  '/signaling/sdp-hash.ts':
    'export const sdpHash = globalThis.__notificationTest.hash;',
  '/rtc/native-webrtc.ts':
    'export const getWebRTC = () => globalThis.__notificationTest.rtc;',
  '/services/ice-api.ts': 'export const getIceServers = async () => [];',
  '/services/call-permissions.ts':
    'export const requestCallPermissions = async () => {};',
  '/services/call-sound-service.ts':
    'export const stopCallSoundBeforeMedia = async () => {};',
  '/services/call-audio-ownership.ts':
    'export const releaseChatRecorderForCall = async () => {};',
  '/services/native-call-media.ts':
    'export const startCallMedia = async () => {}; export const stopCallMedia = () => {};',
});
const { createCallClient } = await load('clients/call-client');
const call = {
  callId: 'call',
  callerId: 'peer',
  role: 'CALLEE',
  media: 'audio',
};

async function sync(negotiationId, type = 'INITIAL') {
  const request = sent.findLast((message) => message.type === 'CALL_SYNC');
  await events.get('CALL_STATE')({
    syncId: request.data.syncId,
    call: {
      ...call,
      status: 'accepted',
      isSelectedConnection: true,
      peerAvailable: true,
      currentNegotiationId: negotiationId,
    },
    negotiation: { negotiationId, status: 'OFFERED', type },
  });
  await flush();
}

async function offer(negotiationId, type) {
  const description = sdp(negotiationId);
  await events.get('CALL_OFFER')({
    callId: call.callId,
    negotiationId,
    negotiationType: type,
    sdp: description,
    signalId: hash(description),
    supportsIceCandidateAck: true,
  });
  await sync(negotiationId, type);
}

test('Android resumes unacknowledged ICE and rejects late candidates from a retired generation', async (t) => {
  const client = createCallClient();
  t.after(client.mount());
  await events.get('CALL_INCOMING')(call);
  await events.get('CALL_ACCEPT')({
    callId: call.callId,
    status: 'accepted',
    isSelectedConnection: true,
  });
  await offer('initial', 'INITIAL');
  const peer = peers[0];
  const previousDescription = peer.localDescription;
  const candidates = () =>
    sent
      .filter(({ type }) => type === 'CALL_ICE_CANDIDATE')
      .map(({ data }) => data);
  const sequence = (negotiationId, number, candidate) => ({
    callId: call.callId,
    negotiationId,
    sequence: number,
    candidate,
  });
  peer.candidate('first');
  await events.get('CALL_ICE_CANDIDATE_ACK')({
    callId: call.callId,
    negotiationId: 'initial',
    sequence: 1,
  });
  peer.candidate('retry');
  ws.authenticated = false;
  ws.connectionId = undefined;
  peer.candidate('offline');
  ws.authenticated = true;
  ws.connectionId = 'replacement-socket';
  events.get('WS_AUTHENTICATED')();
  assert.equal(candidates().length, 2);
  await sync('initial');
  assert.deepEqual(candidates().slice(2), [
    sequence('initial', 2, { candidate: 'retry' }),
    sequence('initial', 3, { candidate: 'offline' }),
  ]);

  await offer('restart', 'ICE_RESTART');
  peer.candidate('late Android callback', previousDescription);
  peer.candidate(null, previousDescription);
  peer.candidate('new');
  await events.get('CALL_ICE_CANDIDATE_ACK')({
    callId: call.callId,
    negotiationId: 'initial',
    sequence: 3,
  });
  assert.deepEqual(candidates().slice(4), [
    sequence('restart', 1, { candidate: 'new' }),
  ]);
  assert.equal(peers.length, 1);
});
