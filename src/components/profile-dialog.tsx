import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTextSize } from '@/src/contexts/text-size-context';
import { TEXT_SIZES } from '@/src/lib/text-size';
import { isAxiosError } from 'axios';
import { File } from 'expo-file-system';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { ImagePlus, Save, Trash2, X } from 'lucide-react-native';
import { Avatar, Button, Dialog, Input, Text, XStack, YStack } from 'tamagui';
import { useUserContext } from '@/src/contexts/user-context';
import { COLORS } from '@/src/lib/constants';
import { AVATAR_TYPES, MAX_AVATAR_BYTES, userService } from '@/src/services/user';

export function ProfileDialog({ onClose }: { onClose: () => void }) {
  const { user, updateProfile } = useUserContext();
  const [username, setUsername] = useState(user?.username ?? '');
  const [busy, setBusy] = useState(false);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [error, setError] = useState('');

  if (!user) return null;

  async function saveUsername() {
    if (busy || !username.trim()) return;
    setBusy(true);
    setError('');
    try {
      const profile = await userService.updateUsername(username.trim());
      updateProfile(profile);
      onClose();
    } catch (error) {
      setError(
        isAxiosError(error) && error.response?.status === 409
          ? 'Ese nombre de usuario ya está en uso.'
          : 'No se pudo cambiar el nombre de usuario.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeAvatar() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.6,
      });
      if (result.canceled) return;

      const asset = result.assets[0];
      const file = asset.file ?? new File(asset.uri);
      const contentType = file.type || asset.mimeType || '';
      if (!AVATAR_TYPES.includes(contentType) || file.size > MAX_AVATAR_BYTES) {
        setError('Elige una imagen JPG, PNG o WebP de hasta 2 MB.');
        return;
      }
      updateProfile(await userService.updateAvatar(await file.arrayBuffer(), contentType));
    } catch {
      setError('No se pudo cambiar el avatar.');
    } finally {
      setBusy(false);
    }
  }

  async function removeAvatar() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      updateProfile(await userService.removeAvatar());
      setConfirmRemoval(false);
    } catch {
      setError('No se pudo eliminar el avatar.');
    } finally {
      setBusy(false);
    }
  }

  const canSaveName = !busy && !!username.trim() && username.trim() !== user.username;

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
          maxH='90%'
          p='$4'
          bg='$bgApp'
          self='center'
          my='auto'
        >
          <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={{ gap: 12 }}>
            <XStack items='center' justify='space-between' gap='$2'>
              <Dialog.Title flex={1} color='$textPrimary' fontWeight='600'>
                Ajustes de perfil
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
            <TextSizeOptions />
            <YStack items='center' gap='$3'>
              <Avatar circular size='$8' accessibilityLabel='Avatar actual'>
                {user.avatarUrl && (
                  <Avatar.Image source={{ uri: user.avatarUrl }} accessibilityIgnoresInvertColors />
                )}
                <Avatar.Fallback bg='$accent' items='center' justify='center'>
                  <Text color='white' fontSize='$6' fontWeight='600'>
                    {(user.username ?? '').slice(0, 2).toUpperCase()}
                  </Text>
                </Avatar.Fallback>
              </Avatar>
              <XStack maxW='100%' justify='center' flexWrap='wrap' gap='$2'>
                <Button
                  size='$3'
                  minH={44}
                  bg='$bgApp'
                  borderWidth={1}
                  borderColor='$border'
                  pressStyle={{ bg: '$backgroundHover' }}
                  icon={<ImagePlus size={16} color={COLORS.accent} />}
                  cursor={busy || confirmRemoval ? 'auto' : 'pointer'}
                  onPress={() => void changeAvatar()}
                  disabled={busy || confirmRemoval}
                >
                  Cambiar avatar
                </Button>
                {user.avatarUrl && !confirmRemoval && (
                  <Button
                    size='$3'
                    minH={44}
                    bg='$bgApp'
                    borderWidth={1}
                    borderColor='$border'
                    pressStyle={{ bg: '$backgroundHover' }}
                    color='$red10'
                    icon={<Trash2 size={16} color={COLORS.danger} />}
                    cursor={busy ? 'auto' : 'pointer'}
                    disabled={busy}
                    onPress={() => {
                      setError('');
                      setConfirmRemoval(true);
                    }}
                  >
                    Eliminar avatar
                  </Button>
                )}
              </XStack>
            </YStack>
            {confirmRemoval && (
              <YStack gap='$1'>
                <Text color='$textPrimary' text='center'>
                  ¿Eliminar tu avatar?
                </Text>
                <XStack flexWrap='wrap' gap='$2' justify='center'>
                  <Button
                    chromeless
                    icon={<X size={16} color={COLORS['text-secondary']} />}
                    cursor={busy ? 'auto' : 'pointer'}
                    disabled={busy}
                    onPress={() => {
                      setError('');
                      setConfirmRemoval(false);
                    }}
                  >
                    Cancelar
                  </Button>
                  <Button
                    bg='$red10'
                    color='white'
                    icon={<Trash2 size={16} color='white' />}
                    cursor={busy ? 'auto' : 'pointer'}
                    disabled={busy}
                    onPress={() => void removeAvatar()}
                  >
                    Eliminar avatar
                  </Button>
                </XStack>
              </YStack>
            )}
            <YStack gap='$1'>
              <Text color='$textPrimary'>Nombre de usuario</Text>
              <Input
                accessibilityLabel='Nombre de usuario'
                value={username}
                autoCorrect={false}
                maxLength={100}
                disabled={busy}
                onChangeText={setUsername}
                onSubmitEditing={() => {
                  if (canSaveName) void saveUsername();
                }}
              />
            </YStack>
            {error && (
              <Text accessibilityRole='alert' color='$red10'>
                {error}
              </Text>
            )}
            {busy && (
              <Text accessibilityLiveRegion='polite' color='$textSecondary'>
                Guardando…
              </Text>
            )}
            <Button
              self='flex-end'
              bg='$accent'
              color='white'
              opacity={canSaveName ? 1 : 0.4}
              icon={<Save size={16} color='white' />}
              cursor={canSaveName ? 'pointer' : 'auto'}
              disabled={!canSaveName}
              onPress={() => void saveUsername()}
            >
              Guardar nombre
            </Button>
          </ScrollView>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}

function TextSizeOptions() {
  const { size, selectSize } = useTextSize();

  return (
    <YStack borderBottomWidth={1} borderBottomColor='$border' pb='$3' gap='$1'>
      <Text fontWeight='600' color='$textPrimary'>
        Tamaño de texto
      </Text>
      <XStack
        accessibilityRole='radiogroup'
        accessibilityLabel='Tamaño de texto'
        flexWrap='wrap'
        gap='$2'
      >
        {TEXT_SIZES.map((option) => {
          const checked = size.value === option.value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole='radio'
              accessibilityLabel={option.label}
              accessibilityState={{ checked }}
              onPress={() => selectSize(option)}
            >
              <XStack items='center' minH={44} px='$2' gap='$2'>
                <View
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    borderWidth: 2,
                    borderColor: checked ? COLORS.accent : COLORS['text-secondary'],
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {checked && (
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: COLORS.accent,
                      }}
                    />
                  )}
                </View>
                <Text color='$textPrimary' fontSize='$3'>
                  {option.label}
                </Text>
              </XStack>
            </Pressable>
          );
        })}
      </XStack>
    </YStack>
  );
}
