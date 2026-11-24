import * as FileSystemLegacy from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { File as FileIcon } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable } from 'react-native';
import { Text, XStack, YStack } from 'tamagui';

import { useAttachmentContext } from '@/src/contexts/attachment-context';
import { COLORS } from '@/src/lib/constants';

type FileAttachmentProps = {
  attachmentId: string;
  fileName: string;
  contentType: string;
};

export function FileAttachment({ attachmentId, fileName, contentType }: FileAttachmentProps) {
  const { downloadAttachment } = useAttachmentContext();
  const pending = useRef(false);
  const [opening, setOpening] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleOpen() {
    if (pending.current) return;
    pending.current = true;
    setOpening(true);
    setFailed(false);
    try {
      const localUri = await downloadAttachment(attachmentId, fileName);
      if (Platform.OS === 'android') {
        const contentUri = await FileSystemLegacy.getContentUriAsync(localUri);
        await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
          data: contentUri,
          type: contentType,
          flags: 1,
        });
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(localUri, { mimeType: contentType, dialogTitle: fileName });
      } else {
        Alert.alert('No se pudo abrir el archivo', 'No hay una aplicación compatible para abrir este archivo.');
      }
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setOpening(false);
    }
  }

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={failed ? `Reintentar ${fileName}` : `Abrir ${fileName}`}
      disabled={opening}
      onPress={(event) => {
        event.stopPropagation();
        void handleOpen();
      }}
    >
      <XStack width={240} bg='$bgApp' px='$3' py='$3' items='center' gap='$3' rounded={8}>
        {opening ? (
          <ActivityIndicator color={COLORS.accent} accessibilityLabel='Abriendo archivo' />
        ) : (
          <FileIcon size={30} color={COLORS.accent} />
        )}
        <YStack flex={1} minW={0}>
          <Text fontSize='$3' color='$textPrimary' numberOfLines={2}>
            {fileName}
          </Text>
          <Text fontSize='$2' color='$textSecondary'>
            {failed ? 'Reintentar' : 'Toca para abrir'}
          </Text>
        </YStack>
      </XStack>
    </Pressable>
  );
}
