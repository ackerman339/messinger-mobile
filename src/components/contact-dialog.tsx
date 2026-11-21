import { useState } from 'react';
import { X } from 'lucide-react-native';
import { Button, Dialog, Input, Text, XStack, YStack } from 'tamagui';
import { useContactsContext } from '@/src/contexts/contacts-context';
import { COLORS } from '@/src/lib/constants';
import { contactErrorMessage } from '@/src/services/contacts';
import type { Contact } from '@/src/types/contact';

type ContactDialogProps = {
  contact?: Contact;
  conversationId?: string;
  onClose: () => void;
};

export function ContactDialog({ contact, conversationId, onClose }: ContactDialogProps) {
  const { add, rename, remove } = useContactsContext();
  const [code, setCode] = useState('');
  const [name, setName] = useState(contact?.name ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const needsCode = !contact && !conversationId;
  const title = contact
    ? 'Editar contacto'
    : conversationId
      ? 'Agregar como contacto'
      : 'Nuevo contacto';

  async function submit() {
    if (busy || (needsCode && !code.trim())) return;
    setBusy(true);
    setError('');

    try {
      if (contact) {
        if (confirmDelete) await remove(contact);
        else await rename(contact, name.trim() || null);
      } else {
        const customName = name.trim() || undefined;
        await add(
          conversationId
            ? { conversationId, name: customName }
            : { userCode: code.trim(), name: customName }
        );
      }
      onClose();
    } catch (error) {
      setError(contactErrorMessage(error, 'No se pudo guardar el cambio. Inténtalo de nuevo.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      modal
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay bg='black' opacity={0.4} />
        <Dialog.Content
          bordered
          elevate
          width='90%'
          maxW={420}
          p='$4'
          bg='$bgApp'
          self='center'
          my='auto'
        >
          <YStack gap='$3'>
            <XStack items='center' justify='space-between' gap='$2'>
              <Dialog.Title flex={1} color='$textPrimary' fontWeight='600'>
                {title}
              </Dialog.Title>
              <Dialog.Close asChild>
                <Button
                  circular
                  size='$3'
                  cursor={busy ? 'auto' : 'pointer'}
                  disabled={busy}
                  accessibilityLabel='Cerrar'
                >
                  <X size={20} color={COLORS['text-secondary']} />
                </Button>
              </Dialog.Close>
            </XStack>
            {confirmDelete ? (
              <Text color='$textPrimary'>¿Quieres eliminar este contacto de tu lista?</Text>
            ) : (
              <>
                {needsCode && (
                  <YStack gap='$1'>
                    <Text color='$textPrimary'>Código de usuario</Text>
                    <Input
                      accessibilityLabel='Código de usuario'
                      autoCapitalize='characters'
                      autoCorrect={false}
                      value={code}
                      onChangeText={setCode}
                      maxLength={10}
                      disabled={busy}
                    />
                  </YStack>
                )}
                <YStack gap='$1'>
                  <Text color='$textPrimary'>Nombre del contacto (opcional)</Text>
                  <Input
                    accessibilityLabel='Nombre del contacto (opcional)'
                    value={name}
                    onChangeText={setName}
                    placeholder={contact?.username ?? undefined}
                    maxLength={100}
                    disabled={busy}
                    onSubmitEditing={() => void submit()}
                  />
                </YStack>
              </>
            )}
            {error && (
              <Text accessibilityRole='alert' color='$red10'>
                {error}
              </Text>
            )}
            <XStack justify='space-between' items='center' gap='$2'>
              {contact && (
                <Button
                  chromeless
                  cursor={busy ? 'auto' : 'pointer'}
                  disabled={busy}
                  onPress={() => {
                    setError('');
                    setConfirmDelete(!confirmDelete);
                  }}
                >
                  {confirmDelete ? 'Cancelar' : 'Eliminar contacto'}
                </Button>
              )}
              <Button
                ml='auto'
                bg={confirmDelete ? '$red10' : '$accent'}
                color='white'
                cursor={busy || (needsCode && !code.trim()) ? 'auto' : 'pointer'}
                disabled={busy || (needsCode && !code.trim())}
                opacity={busy || (needsCode && !code.trim()) ? 0.4 : 1}
                onPress={() => void submit()}
              >
                {busy ? 'Guardando…' : confirmDelete ? 'Eliminar' : 'Guardar'}
              </Button>
            </XStack>
          </YStack>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}
