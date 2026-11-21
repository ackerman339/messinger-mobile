import { X } from 'lucide-react-native';
import { Button, Text, XStack, YStack } from 'tamagui';
import { useChatContext } from '@/src/contexts/chat-context';
import { useContactsContext } from '@/src/contexts/contacts-context';
import { useUserContext } from '@/src/contexts/user-context';
import { COLORS } from '@/src/lib/constants';
import { replyAuthor } from '@/src/services/message-actions';
import type { MessageReply } from '@/src/types/conversation';

export function MessageQuote({ reply, onClear }: { reply: MessageReply; onClear?: () => void }) {
  const { activeConversation } = useChatContext();
  const { user } = useUserContext();
  const { contacts } = useContactsContext();
  return (
    <XStack
      items='center'
      bg='$bgChat'
      borderLeftWidth={3}
      borderLeftColor='$accent'
      rounded='$2'
      px='$2'
      py='$1.5'
      gap='$2'
      mb='$1'
    >
      <YStack flex={1} minW={0}>
        <Text fontSize='$2' fontWeight='700' color='$textPrimary' numberOfLines={1}>
          {replyAuthor(reply, activeConversation, user?.id, contacts)}
        </Text>
        <Text fontSize='$2' color='$textSecondary' numberOfLines={2}>
          {reply.excerpt}
        </Text>
      </YStack>
      {onClear && (
        <Button
          chromeless
          circular
          size='$3'
          onPress={onClear}
          accessibilityLabel='Cancelar respuesta'
        >
          <X size={18} color={COLORS['text-secondary']} />
        </Button>
      )}
    </XStack>
  );
}
