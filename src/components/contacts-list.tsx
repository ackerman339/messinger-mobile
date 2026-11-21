import { useState } from 'react';
import { FlatList } from 'react-native';
import { Pencil, UserPlus } from 'lucide-react-native';
import { Avatar, Button, Text, XStack, YStack } from 'tamagui';
import { useChatContext } from '@/src/contexts/chat-context';
import { useContactsContext } from '@/src/contexts/contacts-context';
import { COLORS } from '@/src/lib/constants';
import { contactDisplayName, type Contact } from '@/src/types/contact';
import { ContactDialog } from './contact-dialog';
import { NewMessageDialog } from './new-message-dialog';

export function ContactsList() {
  const { contacts, status, retry } = useContactsContext();
  const { conversations, handleCurrentConversation, handleReceiverId, unSetCurrentConversation } =
    useChatContext();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Contact>();
  const [recipient, setRecipient] = useState<string>();
  const entries = [...contacts.values()].sort((a, b) =>
    contactDisplayName(a).localeCompare(contactDisplayName(b), 'es')
  );

  function openContact(contact: Contact) {
    const conversation = [...conversations.values()].find(
      (item) =>
        item.type === 'PRIVATE' && item.members.some((member) => member.userId === contact.userId)
    );

    if (conversation) {
      handleCurrentConversation(conversation.id);
      return;
    }

    unSetCurrentConversation();
    handleReceiverId(contact.userId);
    setRecipient(contactDisplayName(contact));
  }

  return (
    <YStack flex={1}>
      <XStack px='$3' py='$2' borderBottomWidth={1} borderBottomColor='$border'>
        <Button
          chromeless
          cursor='pointer'
          onPress={() => setCreating(true)}
          icon={<UserPlus size={18} color={COLORS.accent} />}
        >
          <Text color='$accent' fontWeight='600'>
            Nuevo contacto
          </Text>
        </Button>
      </XStack>
      {status === 'loading' && (
        <Text accessibilityLiveRegion='polite' p='$4' color='$textSecondary'>
          Cargando contactos…
        </Text>
      )}
      {status === 'error' && (
        <YStack p='$4' gap='$2' items='flex-start'>
          <Text accessibilityRole='alert' color='$textPrimary'>
            No se pudieron cargar los contactos.
          </Text>
          <Button chromeless cursor='pointer' onPress={retry}>
            Reintentar
          </Button>
        </YStack>
      )}
      {status === 'ready' && (
        <FlatList
          data={entries}
          keyExtractor={(contact) => contact.id}
          ListEmptyComponent={
            <Text p='$4' color='$textSecondary'>
              Aún no tienes contactos.
            </Text>
          }
          renderItem={({ item: contact }) => {
            const name = contactDisplayName(contact);
            return (
              <XStack px='$2' py='$1' items='center' gap='$1'>
                <Button
                  unstyled
                  flex={1}
                  minW={0}
                  flexDirection='row'
                  items='center'
                  gap='$3'
                  p='$2'
                  cursor='pointer'
                  onPress={() => openContact(contact)}
                  accessibilityRole='button'
                >
                  <Avatar circular size='$4'>
                    {contact.avatarUrl && (
                      <Avatar.Image
                        source={{ uri: contact.avatarUrl }}
                        accessibilityIgnoresInvertColors
                      />
                    )}
                    <Avatar.Fallback bg='$accent' items='center' justify='center'>
                      <Text color='white' fontWeight='600'>
                        {name.slice(0, 2).toUpperCase()}
                      </Text>
                    </Avatar.Fallback>
                  </Avatar>
                  <Text flex={1} numberOfLines={1} fontWeight='600' color='$textPrimary'>
                    {name}
                  </Text>
                </Button>
                <Button
                  chromeless
                  circular
                  size='$3'
                  cursor='pointer'
                  onPress={() => setEditing(contact)}
                  accessibilityLabel={`Editar a ${name}`}
                >
                  <Pencil size={16} color={COLORS['text-secondary']} />
                </Button>
              </XStack>
            );
          }}
        />
      )}
      {creating && <ContactDialog onClose={() => setCreating(false)} />}
      {editing && <ContactDialog contact={editing} onClose={() => setEditing(undefined)} />}
      {recipient && (
        <NewMessageDialog
          open
          recipientName={recipient}
          onOpenChange={() => setRecipient(undefined)}
        />
      )}
    </YStack>
  );
}
