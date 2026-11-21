import * as Clipboard from 'expo-clipboard';
import {
  Bell,
  Copy,
  LogOut,
  Menu,
  MessageCircle,
  Settings,
  Users,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { explainFullScreenCallPermission } from '@/src/services/call-fullscreen-permission';
import { Button, Popover, Separator, Text, YStack } from 'tamagui';

import { useUserContext } from '@/src/contexts/user-context';
import { COLORS } from '@/src/lib/constants';
import { ProfileDialog } from './profile-dialog';
import { NewMessageDialog } from './new-message-dialog';
import { CreateGroupDialog } from './create-group-dialog';

export function ChatMenu() {
  const { user, logout } = useUserContext();
  const [showProfile, setShowProfile] = useState(false);
  const [newMessageOpen, setNewMessageOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);

  async function handleCopyUserCode() {
    if (!user?.userCode) return;

    await Clipboard.setStringAsync(user.userCode);
    setMenuOpen(false);
  }

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
  }

  function handleNewMessage() {
    setMenuOpen(false);
    setNewMessageOpen(true);
  }

  return (
    <>
      <Popover
        open={menuOpen}
        onOpenChange={setMenuOpen}
        placement='bottom-start'
      >
        <Popover.Trigger asChild>
          <Button
            circular
            size='$4'
            unstyled
            items='center'
            justify='center'
            bg='transparent'
            pressStyle={{
              bg: '$backgroundHover',
            }}
            accessibilityRole='button'
            accessibilityLabel='Abrir menú'
            accessibilityHint='Abre las opciones de conversación'
          >
            <Menu size={22} color={COLORS['text-secondary']} />
          </Button>
        </Popover.Trigger>

        <Popover.Content
          width={208}
          p='$1'
          borderWidth={1}
          borderColor='$border'
          bg='$bgApp'
          elevation='$4'
        >
          <YStack>
            <MenuItem
              icon={
                <MessageCircle size={18} color={COLORS['text-primary']} />
              }
              label='Nuevo mensaje'
              onPress={handleNewMessage}
            />

            <MenuItem
              icon={<Users size={18} color={COLORS['text-primary']} />}
              label='Crear nuevo grupo'
              onPress={() => {
                setMenuOpen(false);
                setNewGroupOpen(true);
              }}
            />

            <MenuItem
              icon={<Copy size={18} color={COLORS['text-primary']} />}
              label='Copiar tu código de usuario'
              onPress={handleCopyUserCode}
            />

            {Platform.OS === 'android' && (
              <MenuItem
                icon={<Bell size={18} color={COLORS['text-primary']} />}
                label='Permisos de llamadas'
                onPress={() => {
                  setMenuOpen(false);
                  void explainFullScreenCallPermission(true).catch(
                    () => {},
                  );
                }}
              />
            )}

            <MenuItem
              icon={<Settings size={18} color={COLORS['text-primary']} />}
              label='Ajustes'
              onPress={() => {
                setMenuOpen(false);
                setShowProfile(true);
              }}
            />

            <Separator my='$1' bg='$border' />

            <MenuItem
              icon={<LogOut size={18} color='red' />}
              label='Cerrar sesión'
              color='$red10'
              onPress={handleLogout}
            />
          </YStack>
        </Popover.Content>
      </Popover>

      {showProfile && <ProfileDialog onClose={() => setShowProfile(false)} />}
      <CreateGroupDialog
        open={newGroupOpen}
        onOpenChange={setNewGroupOpen}
      />
      <NewMessageDialog
        open={newMessageOpen}
        onOpenChange={setNewMessageOpen}
      />
    </>
  );
}

type MenuItemProps = {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  color?: '$textPrimary' | '$red10';
};

function MenuItem({
  icon,
  label,
  onPress,
  color = '$textPrimary',
}: MenuItemProps) {
  return (
    <Button
      unstyled
      width='100%'
      minH={40}
      flexDirection='row'
      items='center'
      gap='$3'
      px='$3'
      py='$2'
      bg='transparent'
      pressStyle={{
        bg: '$backgroundHover',
      }}
      cursor='pointer'
      onPress={onPress}
      accessibilityRole='button'
      accessibilityLabel={label}
    >
      {icon}

      <Text flex={1} fontSize='$3' color={color}>
        {label}
      </Text>
    </Button>
  );
}
