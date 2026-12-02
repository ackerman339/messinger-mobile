import type { MediaStream, RTCPeerConnection } from 'react-native-webrtc';
import { getWebRTC } from './native-webrtc';
import { getVideoStreamKey } from './video-stream';
import { stopCallSoundBeforeMedia } from '../services/call-sound-service';
import { getIceServers } from '../services/ice-api';
import { requestCallPermissions } from '../services/call-permissions';
import type { CallIceCandidate, CallMedia } from '../types/call';
import { startCallMedia, stopCallMedia } from '../services/native-call-media';

interface PeerCallbacks {
  callId: string;
  isActive: () => boolean;
  onCandidate: (
    candidate: CallIceCandidate | null,
    localSdp?: string,
  ) => void;
  onStreams: (local: MediaStream, remote?: MediaStream) => void;
  onConnectionState: (state: string) => void;
  onDeviceEnded: (kind: string) => void;
}

function release(stream?: MediaStream) {
  if (!stream) return;
  const ownedTracks = stream.getTracks().filter((track) => !track.remote);
  ownedTracks.forEach((track) => {
    track.onended = null;
    track.stop();
  });
  // WebRTC detaches each track from the stream by id before disposing the stream.
  stream.release(false);
  ownedTracks.forEach((track) => track.release());
}

/** Android media resources, independent of signaling and React components. */
export function createPeerSession() {
  let peer: RTCPeerConnection | undefined;
  let local: MediaStream | undefined;
  let remote: MediaStream | undefined;
  let streamless: MediaStream | undefined;
  let streamlessRevision = 0;
  let preparing: Promise<RTCPeerConnection> | undefined;
  let generation = 0;
  let frontCamera = true;
  let mediaCallId: string | undefined;

  function prepare(media: CallMedia, callbacks: PeerCallbacks) {
    if (peer) return Promise.resolve(peer);
    if (preparing) return preparing;
    const version = generation;
    const active = () => version === generation && callbacks.isActive();
    preparing = open(media, callbacks, active).finally(() => {
      if (version === generation) preparing = undefined;
    });
    return preparing;
  }

  async function open(media: CallMedia, callbacks: PeerCallbacks, active: () => boolean) {
    const rtc = getWebRTC();
    await stopCallSoundBeforeMedia();
    if (!active()) throw new Error('Sesión finalizada');
    await requestCallPermissions(media);
    const iceServers = await getIceServers();
    if (!active()) throw new Error('Sesión finalizada');
    mediaCallId = callbacks.callId;
    await startCallMedia(callbacks.callId, media);
    if (!active()) {
      stopCallMedia(callbacks.callId);
      throw new Error('Sesión finalizada');
    }
    let captured: MediaStream;
    try {
      captured = await rtc.mediaDevices.getUserMedia({
        audio: true,
        video:
          media === 'video'
            ? { facingMode: 'user', width: 640, height: 480, frameRate: 30 }
            : false,
      });
    } catch (error) {
      stopCallMedia(callbacks.callId);
      throw error;
    }
    if (!active()) {
      release(captured);
      throw new Error('Sesión finalizada');
    }
    local = captured;
    frontCamera = true;
    try {
      const connection = new rtc.RTCPeerConnection({ iceServers });
      peer = connection;
      connection.addEventListener('icecandidate', (event) => {
        if (active()) {
          callbacks.onCandidate(event.candidate?.toJSON() ?? null, connection.localDescription?.sdp);
        }
      });
      connection.addEventListener('track', (event) => {
        if (!active() || !event.track) return;
        const track = event.track;
        const nativeStreams = event.streams ?? [];
        const native =
          nativeStreams.find((stream) => getVideoStreamKey(stream)) ?? nativeStreams[0];
        if (native) {
          // Native event streams already contain their tracks. Avoid rebuilding them through the bridge.
          if (getVideoStreamKey(native) || !getVideoStreamKey(remote)) remote = native;
          callbacks.onStreams(captured, remote);
          return;
        }
        // Valid streamless tracks need a synthetic stream; never publish it while native addTrack is pending.
        const received = (streamless ??= new rtc.MediaStream());
        if (!received.getTracks().some((item) => item.id === track.id)) received.addTrack(track);
        const revision = ++streamlessRevision;
        // This native promise runs after stream creation/addTrack on the WebRTC executor.
        void connection
          .getStats()
          .then(() => {
            if (!active() || revision !== streamlessRevision) return;
            if (!getVideoStreamKey(remote) || remote === received) remote = received;
            callbacks.onStreams(captured, remote);
          })
          .catch(() => {
            if (active()) console.warn('[calls] remote-stream-binding-failed');
          });
      });
      function publishConnectionState() {
        if (!active()) return;
        const ice = connection.iceConnectionState;
        callbacks.onConnectionState(
          ice === 'disconnected' || ice === 'failed' ? ice : connection.connectionState,
        );
      }
      connection.addEventListener('connectionstatechange', publishConnectionState);
      connection.addEventListener('iceconnectionstatechange', publishConnectionState);
      captured.getTracks().forEach((track) => {
        connection.addTrack(track, captured);
        track.onended = () => {
          if (active()) callbacks.onDeviceEnded(track.kind);
        };
      });
      // Publish local capture only; an empty remote stream would mount RTCView too early.
      callbacks.onStreams(captured);
      return connection;
    } catch (error) {
      close();
      throw error;
    }
  }

  function toggle(kind: 'audio' | 'video') {
    const tracks =
      local?.getTracks().filter((track) => track.kind === kind && track.readyState === 'live') ??
      [];
    if (!tracks.length) return;
    const enabled = !tracks[0].enabled;
    tracks.forEach((track) => {
      track.enabled = enabled;
    });
    return enabled;
  }

  async function switchCamera() {
    const camera = local?.getVideoTracks()[0];
    const version = generation;
    if (!camera || camera.readyState !== 'live') throw new Error('La cámara no está disponible.');
    const next = !frontCamera;
    await camera.applyConstraints({
      facingMode: next ? 'user' : 'environment',
      width: 640,
      height: 480,
      frameRate: 30,
    });
    if (version === generation) frontCamera = next;
    return frontCamera;
  }

  function close() {
    generation++;
    // The synthetic stream still needs its remote tracks to exist while it detaches them.
    release(streamless);
    peer?.close();
    peer = undefined;
    release(local);
    if (mediaCallId) stopCallMedia(mediaCallId);
    mediaCallId = undefined;
    streamless = undefined;
    streamlessRevision++;
    local = undefined;
    remote = undefined;
    preparing = undefined;
  }

  async function refreshIceServers(connection: RTCPeerConnection) {
    try {
      const iceServers = await getIceServers(4000);
      if (peer === connection) connection.setConfiguration({ iceServers });
    } catch {
      // The peer can still retry with its existing ICE servers.
    }
  }

  return {
    prepare,
    refreshIceServers,
    toggle,
    switchCamera,
    close,
    get peer() {
      return peer;
    },
    get local() {
      return local;
    },
    get remote() {
      return remote;
    },
  };
}
