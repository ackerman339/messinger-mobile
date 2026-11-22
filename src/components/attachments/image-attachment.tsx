import { Image } from 'expo-image';
import { ImageIcon, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, useWindowDimensions } from 'react-native';
import { Text, YStack } from 'tamagui';

import { useAttachmentContext } from '@/src/contexts/attachment-context';
import { COLORS } from '@/src/lib/constants';

type ImageAttachmentProps = {
  attachmentId: string;
  fileName: string;
  visible?: boolean;
};

export function ImageAttachment({ attachmentId, fileName, visible = true }: ImageAttachmentProps) {
  const { getDownloadUrl, getLocalUri } = useAttachmentContext();
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const canLoad = visible || viewerVisible;

  useEffect(() => {
    if (!canLoad) return;
    const localUri = getLocalUri(attachmentId, fileName);
    if (localUri) {
      setPreviewUri(localUri);
      return;
    }

    let cancelled = false;
    void getDownloadUrl(attachmentId).then(
      (url) => {
        if (!cancelled) {
          setPreviewUri(url);
          setLoadFailed(false);
        }
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attachmentId, canLoad, fileName, getDownloadUrl, getLocalUri]);

  return (
    <>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={`Abrir foto ${fileName}`}
        disabled={!visible || !previewUri || loadFailed}
        onPress={(event) => {
          event.stopPropagation();
          setViewerVisible(true);
        }}
      >
        {visible && previewUri && !loadFailed ? (
          <Image
            source={previewUri}
            style={{ width: 240, height: 180, borderRadius: 8 }}
            contentFit='cover'
            cachePolicy='disk'
            allowDownscaling
            autoplay={false}
            onError={() => setLoadFailed(true)}
          />
        ) : (
          <YStack width={240} height={180} rounded={8} bg='$bgApp' items='center' justify='center'>
            {visible && !loadFailed ? (
              <ActivityIndicator accessibilityLabel='Cargando foto' />
            ) : (
              <ImageIcon size={24} color={COLORS['text-secondary']} />
            )}
          </YStack>
        )}
      </Pressable>
      {viewerVisible && previewUri && (
        <ImageViewer uri={previewUri} fileName={fileName} close={() => setViewerVisible(false)} />
      )}
    </>
  );
}

function ImageViewer({
  uri,
  fileName,
  close,
}: {
  uri: string;
  fileName: string;
  close: () => void;
}) {
  const { width, height } = useWindowDimensions();
  return (
    <Modal visible transparent animationType='fade' onRequestClose={close}>
      <YStack flex={1} bg='black' items='center' justify='center'>
        <Image
          source={uri}
          style={{ width, height: height * 0.8 }}
          contentFit='contain'
          cachePolicy='disk'
          allowDownscaling
        />
        <Text color='white' numberOfLines={1} maxW='80%'>
          {fileName}
        </Text>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel='Cerrar foto'
          onPress={close}
          style={{ position: 'absolute', top: 50, right: 20, padding: 8 }}
        >
          <X size={28} color='white' />
        </Pressable>
      </YStack>
    </Modal>
  );
}
