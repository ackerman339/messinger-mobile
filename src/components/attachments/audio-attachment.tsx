import { useAudioPlayer, type AudioStatus } from 'expo-audio';
import { Pause, Play } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text, XStack } from 'tamagui';

import { useAttachmentContext } from '@/src/contexts/attachment-context';

type AudioAttachmentProps = {
  attachmentId: string;
  fileName: string;
  isVoiceNote: boolean;
  prefetch?: boolean;
};

const accent = '#54a9eb';
const playerWidth = 288;
const thumbRadius = 6;
const emptyTimeline = { currentTime: 0, duration: 0, playing: false };

function finiteTime(value: number) {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function formatTime(value: number) {
  const seconds = Math.floor(value);
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
}

function AudioNotice({ error, retry }: { error: string; retry: () => void }) {
  return (
    <XStack width={playerWidth} maxW='100%' minH={48} rounded={8} bg='#f1f5f9'
      px={8} py={4} items='center' justify='center' flexWrap='wrap' gap={8}>
      {error ? (
        <>
          <Text fontSize='$3' color='$textSecondary' accessibilityLiveRegion='polite'>{error}</Text>
          <Pressable
            accessibilityRole='button'
            onPress={(event) => {
              event.stopPropagation();
              retry();
            }}
          >
            <Text fontSize='$3' fontWeight='600' color='#28638e'>Reintentar</Text>
          </Pressable>
        </>
      ) : (
        <ActivityIndicator color={accent} accessibilityLabel='Cargando audio' />
      )}
    </XStack>
  );
}

function PrefetchAudio({ attachmentId, fileName }: AudioAttachmentProps) {
  const { downloadAttachment } = useAttachmentContext();
  useEffect(() => {
    void downloadAttachment(attachmentId, fileName, { audioFallback: 'on-error' }).catch(() => {});
  }, [attachmentId, downloadAttachment, fileName]);
  return null;
}

export function AudioAttachment(props: AudioAttachmentProps) {
  const [activated, setActivated] = useState(false);

  if (activated) return <ActivatedAudioAttachment {...props} />;

  return (
    <XStack
      width={playerWidth}
      maxW='100%'
      height={48}
      rounded={8}
      bg='#f1f5f9'
      px={8}
      items='center'
      gap={8}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel='Reproducir audio'
        style={styles.playButton}
        onPress={(event) => {
          event.stopPropagation();
          setActivated(true);
        }}
      >
        <Play size={17} color='#fff' fill='#fff' />
      </Pressable>
      <Text fontSize='$2' color='$textSecondary' numberOfLines={1} flex={1}>
        {props.isVoiceNote ? 'Nota de voz' : props.fileName}
      </Text>
      {props.prefetch && <PrefetchAudio {...props} />}
    </XStack>
  );
}

function ActivatedAudioAttachment({ attachmentId, fileName }: AudioAttachmentProps) {
  const { downloadAttachment, getLocalUri } = useAttachmentContext();
  const [audioUri, setAudioUri] = useState(() => getLocalUri(attachmentId, fileName));
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);

  const recoverSource = useCallback(
    () =>
      downloadAttachment(attachmentId, fileName, {
        audioFallback: 'always',
      }),
    [attachmentId, downloadAttachment, fileName],
  );

  useEffect(() => {
    const localUri = getLocalUri(attachmentId, fileName);
    setAudioUri(localUri);
    if (localUri) return;

    let cancelled = false;
    void downloadAttachment(attachmentId, fileName, {
      audioFallback: 'on-error',
    }).then(
      (uri) => {
        if (!cancelled) setAudioUri(uri);
      },
      () => {
        if (!cancelled) setLoadError('No se pudo cargar el audio');
      },
    );

    return () => {
      cancelled = true;
    };
  }, [attachmentId, attempt, downloadAttachment, fileName, getLocalUri]);

  if (!audioUri) {
    return (
      <AudioNotice
        error={loadError}
        retry={() => {
          setLoadError('');
          setAttempt((previous) => previous + 1);
        }}
      />
    );
  }

  return <DownloadedAudio key={audioUri} uri={audioUri} recoverSource={recoverSource} autoPlay />;
}

function startPlayback(player: ReturnType<typeof useAudioPlayer>, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const subscription = player.addListener('playbackStatusUpdate', (status) => {
      if (status.playing || (status.didJustFinish && status.currentTime > 0)) finish();
      else if (status.playbackState === 'failed') finish(new Error('Audio player failed'));
    });
    // Some native decoder failures do not emit an error in Expo SDK 54.
    const timeout = setTimeout(() => finish(new Error('Audio player did not start')), 8000);
    signal.addEventListener('abort', cancel, { once: true });

    function finish(error?: unknown) {
      if (settled) return;
      settled = true;
      subscription.remove();
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      if (error) reject(error);
      else resolve();
    }

    function cancel() {
      finish(new Error('Audio playback cancelled'));
    }

    try {
      player.play();
      if (player.playing) finish();
      else if (player.currentStatus.playbackState === 'failed') {
        finish(new Error('Audio player failed'));
      }
    } catch (error) {
      finish(error);
    }
  });
}

type PlaybackSession = {
  controller: AbortController;
  finished: boolean;
  starting: boolean;
  seeking: boolean;
  recovered: boolean;
  autoStarted: boolean;
};

function DownloadedAudio({
  uri,
  recoverSource,
  autoPlay = false,
}: {
  uri: string;
  recoverSource: () => Promise<string>;
  autoPlay?: boolean;
}) {
  const player = useAudioPlayer(uri, { updateInterval: 200 });
  const playback = useRef<PlaybackSession | null>(null);
  const [timeline, setTimeline] = useState(emptyTimeline);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const session = {
      controller: new AbortController(),
      finished: false,
      starting: false,
      seeking: false,
      recovered: false,
      autoStarted: false,
    };
    playback.current = session;
    player.loop = false;

    function update(status: AudioStatus) {
      if (session.seeking) return;
      if (status.didJustFinish || status.playing) session.finished = status.didJustFinish;
      const finished = session.finished;
      const position = finiteTime(status.currentTime);
      const metadata = finiteTime(status.duration) || finiteTime(player.duration);
      setTimeline((previous) => {
        const duration = metadata || previous.duration || (finished ? position : 0);
        return {
          duration,
          currentTime:
            finished && duration ? duration : duration ? Math.min(position, duration) : position,
          playing: status.playing && !finished,
        };
      });
    }

    const subscription = player.addListener('playbackStatusUpdate', update);
    update(player.currentStatus);
    return () => {
      playback.current = null;
      session.controller.abort();
      subscription.remove();
    };
  }, [player]);

  const seek = useCallback(
    async (session: PlaybackSession, time: number) => {
      session.seeking = true;
      try {
        await player.seekTo(time, 0, 0);
        if (session.controller.signal.aborted) return;
        session.finished = false;
        setTimeline((previous) => ({ ...previous, currentTime: time }));
      } finally {
        session.seeking = false;
      }
    },
    [player],
  );

  const togglePlayback = useCallback(async () => {
    const session = playback.current;
    if (!session || session.starting || session.seeking) return;

    const { signal } = session.controller;
    const duration = finiteTime(player.duration);
    const atEnd = session.finished || (duration > 0 && player.currentTime >= duration);
    if (player.playing && !atEnd) {
      player.pause();
      return;
    }

    session.starting = true;
    setStarting(true);
    try {
      try {
        if (atEnd) await seek(session, 0);
        if (signal.aborted) return;
        await startPlayback(player, signal);
      } catch (cause) {
        if (signal.aborted) return;
        if (session.recovered) throw cause;
        session.recovered = true;
        player.pause();
        const recovered = await recoverSource();
        if (signal.aborted) return;
        session.finished = false;
        setTimeline((previous) => ({ ...previous, playing: false, currentTime: 0 }));
        player.replace(recovered);
        await startPlayback(player, signal);
      }
    } catch {
      if (!signal.aborted) {
        player.pause();
        setError('No se pudo reproducir el audio');
      }
    } finally {
      session.starting = false;
      if (!signal.aborted) setStarting(false);
    }
  }, [player, recoverSource, seek]);

  useEffect(() => {
    const session = playback.current;
    if (!autoPlay || !session || session.autoStarted) return;
    session.autoStarted = true;
    if (!player.playing) void togglePlayback();
  }, [autoPlay, player, togglePlayback]);

  async function seekFromControl(time: number) {
    const session = playback.current;
    if (!session || session.starting || session.seeking) return;
    try {
      await seek(session, time);
    } catch {
      if (!session.controller.signal.aborted) setError('No se pudo reproducir el audio');
    }
  }

  if (error) {
    return (
      <AudioNotice
        error={error}
        retry={() => {
          if (playback.current) playback.current.recovered = false;
          setError('');
          void togglePlayback();
        }}
      />
    );
  }

  const busy = starting && !timeline.playing;
  return (
    <XStack
      width={playerWidth}
      maxW='100%'
      height={48}
      rounded={8}
      bg='#f1f5f9'
      px={8}
      items='center'
      gap={8}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={timeline.playing ? 'Pausar audio' : 'Reproducir audio'}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        style={[styles.playButton, busy && { opacity: 0.7 }]}
        onPress={(event) => {
          event.stopPropagation();
          return togglePlayback();
        }}
      >
        {busy ? (
          <ActivityIndicator size='small' color='#fff' />
        ) : timeline.playing ? (
          <Pause size={17} color='#fff' fill='#fff' />
        ) : (
          <Play size={17} color='#fff' fill='#fff' />
        )}
      </Pressable>
      <Text
        minW={32}
        shrink={0}
        fontSize='$1'
        numberOfLines={1}
        fontVariant={['tabular-nums']}
        color='$textSecondary'
      >
        {formatTime(timeline.currentTime)}
      </Text>
      <AudioProgress
        currentTime={timeline.currentTime}
        duration={timeline.duration}
        disabled={busy}
        onSeek={seekFromControl}
      />
      <Text
        minW={32}
        shrink={0}
        fontSize='$1'
        numberOfLines={1}
        fontVariant={['tabular-nums']}
        color='$textSecondary'
      >
        {timeline.duration ? formatTime(timeline.duration) : '–:–'}
      </Text>
    </XStack>
  );
}

function AudioProgress({ currentTime, duration, disabled, onSeek }: {
  currentTime: number;
  duration: number;
  disabled: boolean;
  onSeek: (time: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const trackWidth = Math.max(0, width - thumbRadius * 2);
  const value = scrubTime ?? Math.min(currentTime, duration);
  const filled = duration ? trackWidth * value / duration : 0;
  const enabled = !disabled && duration > 0 && trackWidth > 0;

  function timeAt(x: number) {
    return duration * Math.max(0, Math.min(1, (x - thumbRadius) / trackWidth));
  }

  return (
    <View
      accessible
      accessibilityRole='adjustable'
      accessibilityLabel='Progreso del audio'
      accessibilityState={{ disabled: !enabled }}
      accessibilityValue={{ min: 0, max: 100, now: duration ? Math.round(value / duration * 100) : 0,
        text: `${formatTime(value)} de ${duration ? formatTime(duration) : '–:–'}` }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (!enabled) return;
        const offset = nativeEvent.actionName === 'increment' ? 5 : -5;
        onSeek(Math.max(0, Math.min(duration, value + offset)));
      }}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      onStartShouldSetResponder={() => enabled}
      onResponderGrant={({ nativeEvent }) => setScrubTime(timeAt(nativeEvent.locationX))}
      onResponderMove={({ nativeEvent }) => setScrubTime(timeAt(nativeEvent.locationX))}
      onResponderRelease={(event) => {
        event.stopPropagation();
        setScrubTime(null);
        if (enabled) onSeek(timeAt(event.nativeEvent.locationX));
      }}
      onResponderTerminationRequest={() => true}
      onResponderTerminate={() => setScrubTime(null)}
      style={styles.progress}
    >
      <View pointerEvents='none' style={styles.track}>
        <View style={[styles.fill, { width: filled }]} />
      </View>
      <View pointerEvents='none' style={[styles.thumb, { left: filled }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  playButton: {
    width: 36, height: 36, borderRadius: 18, flexShrink: 0,
    alignItems: 'center', justifyContent: 'center', backgroundColor: accent,
  },
  progress: { flex: 1, minWidth: thumbRadius * 2, height: 40, justifyContent: 'center' },
  track: { height: 4, marginHorizontal: thumbRadius, borderRadius: 2, backgroundColor: '#cbd5e1' },
  fill: { height: 4, borderRadius: 2, backgroundColor: accent },
  thumb: {
    position: 'absolute', top: 14, width: thumbRadius * 2, height: thumbRadius * 2,
    borderRadius: thumbRadius, backgroundColor: accent,
  },
});
