import { COLORS } from '@/src/lib/constants';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { CircleDashed, ContactRound, MessagesSquare, Phone } from 'lucide-react-native';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View, type ListRenderItem } from 'react-native';
import { Avatar, Button, Input, Text, XStack, YStack } from 'tamagui';
import { CallHistoryList } from './call-history-list';
import { ContactsList } from './contacts-list';
import { StatusesPanel } from './statuses-panel';
import { useStatuses } from '@/src/hooks/use-statuses';

import { wsClient } from '@/src/clients/websocket-client';
import { useChatContext } from '@/src/contexts/chat-context';
import { useContactsContext } from '@/src/contexts/contacts-context';
import { useUserContext } from '@/src/contexts/user-context';
import { conversationService } from '@/src/services/conversation';
import { useConversationSearch } from '@/src/hooks/use-conversation-search';
import { contactDisplayName } from '@/src/types/contact';

import { ChatMenu } from './chat-menu';

import type { Conversation, ConversationEvent, Message } from '@/src/types/conversation';

const tabs = [
  { value: 'chats', label: 'Conversaciones', Icon: MessagesSquare },
  { value: 'calls', label: 'Llamadas', Icon: Phone },
  { value: 'contacts', label: 'Contactos', Icon: ContactRound },
  { value: 'statuses', label: 'Estados', Icon: CircleDashed },
] as const;

export function ConversationList() {
  const { user } = useUserContext();
  return <ConversationListContent key={user?.id} />;
}

function ConversationListContent() {
  const feed = useStatuses();
  const hasNewStatuses = feed.others.some(({ unseen }) => unseen);
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]['value']>('chats');
  const {
    conversations,
    activeConversation,
    loadingConversations,
    hasMoreConversations,
    handleCurrentConversation,
    loadMoreConversations,
    refreshConversations,
    error,
  } = useChatContext();
  const { query, setQuery, results: conversationsItems, isSearching } =
    useConversationSearch(conversations);

  /**
   * Prevent multiple pagination requests while
   * the end of the list remains visible.
   */
  const loadingMoreRef = useRef(false);

  /**
   * Load the next page when the user reaches
   * the end of the conversation list.
   */
  const handleEndReached = useCallback(() => {
    if (activeTab !== 'chats' || isSearching) return;
    if (loadingConversations) {
      return;
    }

    if (!hasMoreConversations) {
      return;
    }

    if (loadingMoreRef.current) {
      return;
    }

    loadingMoreRef.current = true;

    loadMoreConversations();
  }, [activeTab, isSearching, loadingConversations, hasMoreConversations, loadMoreConversations]);

  /**
   * Unlock pagination after the request finishes.
   */
  useEffect(() => {
    if (!loadingConversations) {
      loadingMoreRef.current = false;
    }
  }, [loadingConversations]);

  /**
   * Select conversation and reset unread messages.
   */
  const handleSelect = handleCurrentConversation;

  const renderItem = useCallback<ListRenderItem<Conversation>>(
    ({ item }) => (
      <ConversationRow
        conversation={item}
        isActive={item.id === activeConversation?.id}
        onSelect={() => handleSelect(item.id)}
      />
    ),
    [activeConversation?.id, handleSelect],
  );

  const keyExtractor = useCallback((item: Conversation) => item.id, []);

  return (
    <YStack flex={1} bg='$bgSidebar'>
      <XStack
        height={64}
        borderBottomWidth={1}
        borderBottomColor='$border'
        px='$4'
        gap='$3'
        items='center'
      >
        <ChatMenu />
        <Text fontSize='$5' fontWeight='600' color='$textPrimary'>
          Pulse
        </Text>
      </XStack>
      <YStack flex={1} display={activeTab === 'chats' ? 'flex' : 'none'}>
        <YStack px='$4' py='$3'>
          <Input
            height={40}
            bg='$background'
            borderWidth={0}
            px='$4'
            fontSize='$3'
            color='$textPrimary'
            value={query}
            onChangeText={setQuery}
            placeholder='Buscar conversaciones'
            placeholderTextColor='$textSecondary'
            accessibilityLabel='Buscar conversaciones'
          />
        </YStack>
        {error && (
          <XStack px='$4' gap='$2' items='center' flexWrap='wrap'>
            <Text accessibilityRole='alert' color='$textSecondary'>
              {error}
            </Text>
            <Button chromeless onPress={refreshConversations}>
              Reintentar
            </Button>
          </XStack>
        )}
        {isSearching && conversationsItems.length === 0 ? (
          <ListState label='No se encontraron conversaciones' />
        ) : loadingConversations && conversationsItems.length === 0 ? (
          <ListState label='Cargando conversaciones...' />
        ) : !loadingConversations && conversationsItems.length === 0 ? (
          <ListState label='No tienes conversaciones aún' />
        ) : (
          <FlatList
            data={conversationsItems}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
              padding: 8,
            }}
            /**
             * Trigger pagination when the user gets
             * close to the end of the list.
             */
            onEndReached={handleEndReached}
            /**
             * Trigger pagination when the user is within
             * 20% of the end of the list.
             */
            onEndReachedThreshold={0.2}
            /**
             * Show a loading indicator below the
             * existing conversations while loading
             * the next page.
             */
            ListFooterComponent={
              loadingConversations && conversationsItems.length > 0 ? (
                <YStack py='$3' items='center'>
                  <ActivityIndicator />
                </YStack>
              ) : null
            }
          />
        )}
      </YStack>
      {activeTab === 'calls' && <CallHistoryList />}
      {activeTab === 'contacts' && <ContactsList />}
      {activeTab === 'statuses' && <StatusesPanel feed={feed} />}
      <Text color='red' fontSize='$1'>
        APK version 1.7 .0
      </Text>
      <XStack
        accessibilityRole='tablist'
        accessibilityLabel='Conversaciones, llamadas, contactos y estados'
        borderTopWidth={1}
        borderTopColor='$border'
        bg='$bgApp'
      >
        {tabs.map(({ value, label, Icon }) => {
          const selected = activeTab === value;
          const showDot = value === 'statuses' && hasNewStatuses;
          return (
            <Pressable
              key={value}
              onPress={() => setActiveTab(value)}
              accessibilityRole='tab'
              accessibilityState={{ selected }}
              accessibilityLabel={showDot ? 'Estados, hay estados nuevos' : label}
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 56,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                paddingHorizontal: 3,
                paddingVertical: 6,
                borderTopWidth: 2,
                borderTopColor: selected ? COLORS.accent : 'transparent',
              }}
            >
              <View>
                <Icon size={20} color={selected ? COLORS.accent : COLORS['text-secondary']} />
                {showDot && (
                  <View
                    className='absolute -right-1 -top-1 size-3 rounded-full border-2 border-white bg-blue-600'
                    accessible={false}
                  />
                )}
              </View>
              <Text
                text='center'
                fontSize='$1'
                fontWeight='600'
                numberOfLines={2}
                color={selected ? '$accent' : '$textSecondary'}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </XStack>
    </YStack>
  );
}

function getLastMessageContent(
  message?: Pick<Message, 'type' | 'metadata' | 'location'> & { content?: string },
) {
  if (message?.location) return 'Ubicación';
  if (message?.type === 'CALL_ACCEPTED' || message?.type === 'CALL_END') {
    return message.metadata?.media === 'video' ? 'Videollamada' : 'Llamada de voz';
  }
  if (message?.type === 'GROUP_CALL_STARTED' || message?.type === 'GROUP_CALL_ENDED') {
    const type = message.metadata?.media === 'video' ? 'Videollamada grupal' : 'Llamada grupal';
    return message.type === 'GROUP_CALL_STARTED' ? type : `${type} finalizada`;
  }
  return message?.content ?? '';
}

type ConversationRowProps = {
  conversation: Conversation;
  isActive: boolean;
  onSelect: () => void;
};

function ConversationRow({ conversation, isActive, onSelect }: ConversationRowProps) {
  const { user } = useUserContext();
  const { contacts } = useContactsContext();

  const privateConversationMember =
    conversation.type === 'PRIVATE'
      ? conversation.members.find((member) => member.userId !== user?.id)
      : undefined;

  const privateConversationUser = conversation.members.find((member) => member.userId === user?.id);

  const contact = privateConversationMember && contacts.get(privateConversationMember.userId);
  const avatarUrl =
    privateConversationMember?.avatarUrl === undefined
      ? contact?.avatarUrl
      : privateConversationMember.avatarUrl;
  const title =
    conversation.type === 'GROUP'
      ? conversation.name
      : contactDisplayName(contact, privateConversationMember?.username || 'Usuario Eliminado');

  const avatarText = title ? title.slice(0, 2).toUpperCase() : '';

  const unreadMessageCount = isActive ? 0 : (privateConversationUser?.unreadCount ?? 0);

  const lastEntryRef = useRef<Pick<Message, 'type' | 'metadata'> | undefined>(
    conversation.lastMessage,
  );

  const [lastMessageContent, setLastMessageContent] = useState(
    getLastMessageContent(conversation.lastMessage),
  );

  useEffect(() => {
    lastEntryRef.current = conversation.lastMessage;
    setLastMessageContent(getLastMessageContent(conversation.lastMessage));
  }, [conversation.lastMessage]);

  useLayoutEffect(() => {
    function handleCallEvent({ conversationEvent }: { conversationEvent?: ConversationEvent }) {
      if (!conversationEvent || conversationEvent.conversationId !== conversation.id) return;
      lastEntryRef.current = conversationEvent;
      setLastMessageContent(getLastMessageContent(conversationEvent));
    }
    const unsubscribeCallEnd = wsClient.on('CALL_END', handleCallEvent);
    const offGroupStarted = wsClient.on('GROUP_CALL_STARTED', handleCallEvent);
    const offGroupEnded = wsClient.on('GROUP_CALL_ENDED', handleCallEvent);
    const unsubscribeCallReject = wsClient.on('CALL_REJECT', handleCallEvent);

    const unsubscribeHistoryDeleted = wsClient.on('CALL_HISTORY_DELETED', async ({ callId }) => {
      const entry = lastEntryRef.current;
      if (!entry || (entry.type !== 'CALL_ACCEPTED' && entry.type !== 'CALL_END')) return;
      if (callId && entry.metadata?.callId !== callId) return;
      try {
        const result = await conversationService.getMessages(conversation.id, {
          cursor: null,
          limit: 1,
        });
        if (lastEntryRef.current !== entry) return;
        lastEntryRef.current = result.page[0];
        setLastMessageContent(getLastMessageContent(result.page[0]));
      } catch {
        // The next bootstrap will refresh the preview if the connection is unavailable.
      }
    });

    return () => {
      unsubscribeHistoryDeleted();
      unsubscribeCallEnd();
      offGroupStarted();
      offGroupEnded();
      unsubscribeCallReject();
    };
  }, [conversation.id]);

  return (
    <Button
      unstyled
      width='100%'
      flexDirection='row'
      items='center'
      gap='$3'
      px='$3'
      py='$2.5'
      bg={isActive ? '$accent' : 'transparent'}
      pressStyle={{
        bg: isActive ? '$accent' : '$backgroundHover',
      }}
      onPress={onSelect}
    >
      {/* Avatar */}
      <Avatar circular size='$5' backgroundColor='$accent'>
        {avatarUrl && <Avatar.Image source={{ uri: avatarUrl }} accessibilityIgnoresInvertColors />}
        <Avatar.Fallback bg='$accent' items='center' justify='center'>
          <Text fontSize='$3' fontWeight='600' color='white'>
            {avatarText}
          </Text>
        </Avatar.Fallback>
      </Avatar>

      {/* Conversation information */}
      <YStack flex={1} minW={0} items='flex-start'>
        <Text
          numberOfLines={1}
          ellipsizeMode='tail'
          fontSize='$3'
          fontWeight='600'
          color={isActive ? 'white' : '$textPrimary'}
          width='100%'
        >
          {title}
        </Text>

        <Text
          marginBlockStart='$0.5'
          numberOfLines={1}
          ellipsizeMode='tail'
          fontSize='$3'
          color={
            isActive
              ? 'rgba(255,255,255,0.8)'
              : unreadMessageCount > 0
                ? '$accent'
                : '$textSecondary'
          }
          width='100%'
        >
          {conversation.isDeleted
            ? 'Este grupo fue eliminado'
            : conversation.invitation
              ? 'Invitación pendiente'
              : lastMessageContent}
        </Text>
      </YStack>

      {/* Time + unread count */}
      <YStack items='flex-end' self='flex-start' gap='$1'>
        <Text fontSize='$2' color={isActive ? 'rgba(255,255,255,0.8)' : '$textSecondary'}>
          {format(new Date(conversation.updatedAt), 'HH:mm', {
            locale: es,
          })}
        </Text>

        {unreadMessageCount > 0 && (
          <YStack
            minW={24}
            minH={24}
            px='$1'
            bg='$accent'
            items='center'
            justify='center'
            style={{
              borderRadius: 999,
            }}
          >
            <Text fontSize='$2' fontWeight='700' color='white'>
              {unreadMessageCount}
            </Text>
          </YStack>
        )}
      </YStack>
    </Button>
  );
}

function ListState({ label }: { label: string }) {
  return (
    <YStack flex={1} px='$4' py='$8' items='center' justify='center'>
      <Text fontSize='$3' color='$textSecondary' text='center'>
        {label}
      </Text>
    </YStack>
  );
}
