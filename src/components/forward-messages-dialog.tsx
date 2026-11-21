import { FlatList } from 'react-native';
import { Button, Input, Text } from 'tamagui';
import { useForwardMessages } from '@/src/hooks/use-forward-messages';
import type { Message } from '@/src/types/conversation';
import { GroupDialog } from './group-dialog';
import { GroupMemberOption } from './group-member-option';

export function ForwardMessagesDialog({
  messages,
  onClose,
  onDone,
}: {
  messages: Message[];
  onClose: () => void;
  onDone: () => void;
}) {
  const forward = useForwardMessages(messages, onDone);
  return (
    <GroupDialog
      open
      title='Reenviar mensajes'
      description='Elige la conversación de destino.'
      busy={forward.busy}
      onClose={onClose}
    >
      <Input
        accessibilityLabel='Buscar destino'
        placeholder='Buscar destino'
        value={forward.query}
        onChangeText={forward.setQuery}
      />
      <FlatList
        data={forward.results}
        keyExtractor={(item) => item.id}
        style={{ maxHeight: 280, flexGrow: 0 }}
        keyboardShouldPersistTaps='handled'
        ListEmptyComponent={<Text color='$textSecondary'>No hay conversaciones disponibles.</Text>}
        renderItem={({ item }) => (
          <GroupMemberOption
            single
            name={forward.title(item)}
            checked={item.id === forward.targetId}
            disabled={forward.busy || forward.sent > 0}
            onPress={() => forward.setTargetId(item.id)}
          />
        )}
      />
      {forward.error && (
        <Text accessibilityRole='alert' color='$red10'>
          {forward.error}
        </Text>
      )}
      <Button onPress={() => void forward.send()} disabled={forward.busy || !forward.canSend}>
        {forward.busy ? 'Reenviando…' : `Reenviar (${forward.pending})`}
      </Button>
    </GroupDialog>
  );
}
