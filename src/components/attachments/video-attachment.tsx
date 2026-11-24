import { useVideoPlayer, VideoView, type VideoPlayerStatus } from 'expo-video';
import { Play, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, YStack } from 'tamagui';

import { useAttachmentContext } from '@/src/contexts/attachment-context';

type VideoAttachmentProps = {
  attachmentId: string;
  fileName: string;
};

export function VideoAttachment({ attachmentId, fileName }: VideoAttachmentProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={`Reproducir video ${fileName}`}
        onPress={(event) => {
          event.stopPropagation();
          setOpen(true);
        }}
      >
        <YStack
          width={240}
          height={160}
          rounded={8}
          bg='#172136'
          gap='$2'
          px='$2'
          items='center'
          justify='center'
        >
          <Play size={28} color='white' fill='white' />
          <Text fontSize='$2' color='white' numberOfLines={1}>
            {fileName}
          </Text>
        </YStack>
      </Pressable>
      {open && (
        <VideoViewer
          attachmentId={attachmentId}
          fileName={fileName}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function VideoViewer({
  attachmentId,
  fileName,
  onClose,
}: VideoAttachmentProps & { onClose: () => void }) {
  const { downloadAttachment, getLocalUri } = useAttachmentContext();
  const [source, setSource] = useState(() => getLocalUri(attachmentId, fileName));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const showPlaybackError = useCallback(() => setFailed(true), []);

  useEffect(() => {
    if (source) return;
    let cancelled = false;
    void downloadAttachment(attachmentId, fileName).then(
      (uri) => {
        if (!cancelled) setSource(uri);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attachmentId, attempt, downloadAttachment, fileName, source]);

  return (
    <Modal visible animationType='fade' onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: 'black' }}>
        <YStack flex={1} justify='center'>
          {failed ? (
            <Pressable
              accessibilityRole='button'
              onPress={() => {
                setSource(undefined);
                setFailed(false);
                setAttempt((previous) => previous + 1);
              }}
            >
              <Text text='center' color='white'>Reintentar video</Text>
            </Pressable>
          ) : source ? (
            <VideoPlayback uri={source} onError={showPlaybackError} />
          ) : (
            <ActivityIndicator accessibilityLabel='Cargando video' color='white' />
          )}
        </YStack>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel='Cerrar video'
          onPress={onClose}
          style={{ alignSelf: 'flex-end', padding: 14 }}
        >
          <X size={28} color='white' />
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
}

function VideoPlayback({ uri, onError }: { uri: string; onError: () => void }) {
  const player = useVideoPlayer({ uri, contentType: 'progressive' });

  useEffect(() => {
    let started = false;
    function handleStatus(status: VideoPlayerStatus) {
      if (status === 'error') onError();
      if (!started && status === 'readyToPlay') {
        started = true;
        player.play();
      }
    }
    const listener = player.addListener('statusChange', ({ status }) => handleStatus(status));
    handleStatus(player.status);
    return () => listener.remove();
  }, [onError, player]);

  return <VideoView player={player} nativeControls contentFit='contain' style={{ flex: 1 }} />;
}
