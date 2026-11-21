import { useCallback, useEffect, useState } from 'react';
import { File } from 'expo-file-system';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { useVideoPlayer, VideoView, type VideoPlayerStatus } from 'expo-video';
import { ChevronLeft, ChevronRight, CirclePlus, Eye, Trash2, X } from 'lucide-react-native';
import { Image, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Button, Input, Text, XStack, YStack } from 'tamagui';
import { useStatusViewers, type StatusGroup, type useStatuses } from '@/src/hooks/use-statuses';
import { statusProgress, useTimedStatusProgress } from '@/src/hooks/use-status-playback';
import { COLORS } from '@/src/lib/constants';
import { STATUS_MEDIA_TYPES, statusDuration } from '@/src/services/statuses';
import type { LocalFile } from '@/src/types/file';
import { GroupDialog } from './group-dialog';

type Feed = ReturnType<typeof useStatuses>;

export function StatusesPanel({ feed }: { feed: Feed }) {
  const [publishing, setPublishing] = useState(false);
  const recent = feed.others.filter((group) => group.unseen);
  const viewed = feed.others.filter((group) => !group.unseen);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12 }}>
      <Button
        unstyled
        minH={48}
        items='center'
        flexDirection='row'
        gap='$3'
        px='$3'
        disabled={!feed.online}
        opacity={feed.online ? 1 : 0.45}
        onPress={() => setPublishing(true)}
      >
        <CirclePlus size={30} color={COLORS.accent} />
        <Text fontWeight='600' color='$textPrimary'>
          Publicar estado
        </Text>
      </Button>
      {feed.own && <StatusRow name='Mi estado' group={feed.own} onOpen={feed.open} />}
      {!feed.online && (
        <Text p='$3' fontSize='$3' color='$textSecondary'>
          Conéctate para consultar o publicar estados.
        </Text>
      )}
      {feed.loading && (
        <Text p='$3' fontSize='$3' color='$textSecondary'>
          Cargando estados…
        </Text>
      )}
      {feed.error && (
        <YStack px='$3'>
          <Text accessibilityRole='alert' fontSize='$3' color='$red10'>
            {feed.error}
          </Text>
          <Button chromeless onPress={() => void feed.refresh()}>
            Reintentar
          </Button>
        </YStack>
      )}
      {feed.online && !feed.loading && !feed.error && !feed.others.length && (
        <Text p='$3' fontSize='$3' color='$textSecondary'>
          Tus contactos aún no han publicado estados.
        </Text>
      )}
      {recent.length > 0 && <StatusSection title='Recientes' groups={recent} onOpen={feed.open} />}
      {viewed.length > 0 && <StatusSection title='Vistos' groups={viewed} onOpen={feed.open} />}
      {publishing && <PublishStatus feed={feed} onClose={() => setPublishing(false)} />}
      {feed.current && <StatusViewer feed={feed} key={feed.current.authorId} />}
    </ScrollView>
  );
}

function StatusSection({
  title,
  groups,
  onOpen,
}: {
  title: string;
  groups: StatusGroup[];
  onOpen: Feed['open'];
}) {
  return (
    <YStack pt='$3'>
      <Text px='$3' mb='$1' fontSize='$2' fontWeight='600' color='$textSecondary'>
        {title}
      </Text>
      {groups.map((group) => (
        <StatusRow key={group.authorId} group={group} onOpen={onOpen} />
      ))}
    </YStack>
  );
}

function StatusRow({
  group,
  name = group.name,
  onOpen,
}: {
  group: StatusGroup;
  name?: string;
  onOpen: Feed['open'];
}) {
  return (
    <Button
      unstyled
      flexDirection='row'
      items='center'
      gap='$3'
      px='$3'
      py='$2'
      onPress={() => onOpen(group)}
    >
      <Avatar circular size='$4' borderWidth={2} borderColor={group.unseen ? '$accent' : '$border'}>
        {group.avatarUrl && (
          <Avatar.Image source={{ uri: group.avatarUrl }} accessibilityIgnoresInvertColors />
        )}
        <Avatar.Fallback bg='$bgChat' items='center' justify='center'>
          <Text fontSize='$2' color='$textPrimary' fontWeight='700'>
            {name.slice(0, 2).toUpperCase()}
          </Text>
        </Avatar.Fallback>
      </Avatar>
      <YStack flex={1} minW={0}>
        <Text numberOfLines={1} color='$textPrimary' fontWeight='600'>
          {name}
        </Text>
        <Text fontSize='$2' color='$textSecondary'>
          {group.items.length} {group.items.length === 1 ? 'estado' : 'estados'}
        </Text>
      </YStack>
    </Button>
  );
}

function PublishStatus({ feed, onClose }: { feed: Feed; onClose: () => void }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<LocalFile>();
  const [error, setError] = useState('');

  async function chooseMedia() {
    setError('');
    try {
      const result = await launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        quality: 0.85,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      const localFile = new File(asset.uri);
      const type = asset.mimeType || localFile.type;
      if (!STATUS_MEDIA_TYPES.some((supported) => supported === type)) {
        setError('Selecciona una foto o un video en un formato compatible.');
        return;
      }
      setFile({
        uri: asset.uri,
        name: asset.fileName || localFile.name || 'estado',
        size: asset.fileSize ?? localFile.size,
        type,
      });
    } catch {
      setError('No se pudo abrir la galería.');
    }
  }

  async function publish() {
    setError('');
    if (await feed.publish(text, file)) onClose();
  }

  return (
    <GroupDialog
      open
      title='Publicar estado'
      description='Disponible durante 24 horas para las personas que tienes guardadas y que también te tienen como contacto.'
      busy={feed.busy}
      onClose={onClose}
    >
      <Input
        multiline
        minH={96}
        accessibilityLabel='Texto del estado'
        placeholder='Escribe un estado'
        value={text}
        onChangeText={setText}
        disabled={feed.busy}
        maxLength={700}
      />
      <Button chromeless onPress={() => void chooseMedia()} disabled={feed.busy}>
        Elegir foto o video
      </Button>
      {file && (
        <XStack items='center' justify='space-between' gap='$2'>
          <Text flex={1} numberOfLines={1} color='$textSecondary'>
            {file.name}
          </Text>
          <Button
            chromeless
            circular
            size='$3'
            onPress={() => setFile(undefined)}
            accessibilityLabel='Quitar archivo'
            disabled={feed.busy}
          >
            <X size={20} color={COLORS['text-secondary']} />
          </Button>
        </XStack>
      )}
      {!!(error || feed.mutationError) && (
        <Text accessibilityRole='alert' color='$red10'>
          {error || feed.mutationError}
        </Text>
      )}
      <Button onPress={() => void publish()} disabled={feed.busy || (!text.trim() && !file)}>
        {feed.busy ? 'Publicando…' : 'Publicar'}
      </Button>
    </GroupDialog>
  );
}

type StatusVideoProps = {
  url: string;
  onProgress: (value: number) => void;
  onEnd: () => void;
  onError: () => void;
};

function StatusVideo({ url, onProgress, onEnd, onError }: StatusVideoProps) {
  const player = useVideoPlayer(url, (instance) => {
    instance.timeUpdateEventInterval = 0.1;
  });

  useEffect(() => {
    let started = false;
    function startWhenReady(status: VideoPlayerStatus) {
      if (started || status !== 'readyToPlay') return;
      started = true;
      player.play();
    }
    const subscription = player.addListener('statusChange', ({ status }) => startWhenReady(status));
    startWhenReady(player.status);
    return () => subscription.remove();
  }, [player]);

  useEffect(() => {
    const progress = player.addListener('timeUpdate', ({ currentTime }) => {
      onProgress(statusProgress(currentTime, player.duration));
    });
    const end = player.addListener('playToEnd', onEnd);
    const error = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError();
    });
    if (player.status === 'error') onError();
    return () => {
      progress.remove();
      end.remove();
      error.remove();
    };
  }, [player, onProgress, onEnd, onError]);

  return (
    <VideoView
      player={player}
      style={{ alignSelf: 'stretch', flex: 1, minHeight: 160 }}
      nativeControls
      contentFit='contain'
    />
  );
}

function StatusProgressFill({ value }: { value: number }) {
  return <View style={{ width: `${value * 100}%`, height: '100%', backgroundColor: 'white' }} />;
}

function TimedStatusProgress({
  duration,
  playing,
  onEnd,
}: {
  duration: number;
  playing: boolean;
  onEnd: () => void;
}) {
  const progress = useTimedStatusProgress(duration, playing, onEnd);
  return <StatusProgressFill value={progress} />;
}

function StatusViewer({ feed }: { feed: Feed }) {
  const [imageLoaded, setImageLoaded] = useState('');
  const [failedMedia, setFailedMedia] = useState('');
  const [paused, setPaused] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [viewersId, setViewersId] = useState('');
  const { current, currentGroup, mediaUrl, step } = feed;
  const showViewers = feed.isOwn && !!current && current.id === viewersId;
  const viewers = useStatusViewers(showViewers ? viewersId : undefined);
  const video = current?.contentType?.startsWith('video/');
  const currentId = current?.id;
  const position = currentGroup?.items.findIndex((item) => item.id === currentId) ?? -1;
  const ready = !!current && (!current.contentType || imageLoaded === currentId);
  const busy = feed.busy;
  const canPlay = !showViewers && !busy;
  const move = useCallback(
    (offset: number) => {
      if (busy || (offset < 0 && position <= 0)) return;
      setPaused(false);
      setImageLoaded('');
      setFailedMedia('');
      setVideoProgress(0);
      step(offset);
    },
    [busy, position, step],
  );
  const advance = useCallback(() => {
    if (canPlay) move(1);
  }, [canPlay, move]);
  const failVideo = useCallback(() => {
    if (currentId) setFailedMedia(currentId);
  }, [currentId]);

  function toggleViewers() {
    if (video) setVideoProgress(0);
    else if (showViewers) setImageLoaded('');
    setViewersId(showViewers ? '' : (currentId ?? ''));
  }

  if (!current || !currentGroup) return null;

  return (
    <Modal
      visible
      animationType='fade'
      onRequestClose={() => {
        if (!feed.busy) feed.close();
      }}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: '#172136', padding: 12 }}>
        <View style={{ flexDirection: 'row', gap: 4 }} accessible={false}>
          {currentGroup.items.map((item, index) => (
            <View
              key={item.id}
              style={{
                flex: 1,
                height: 3,
                borderRadius: 2,
                backgroundColor: index < position ? 'white' : '#59627a',
                overflow: 'hidden',
              }}
            >
              {index === position &&
                (video ? (
                  <StatusProgressFill value={videoProgress} />
                ) : (
                  <TimedStatusProgress
                    duration={statusDuration(current)}
                    playing={canPlay && ready && !paused}
                    onEnd={advance}
                  />
                ))}
            </View>
          ))}
        </View>
        <XStack py='$2' items='center' justify='space-between' gap='$2'>
          <YStack flex={1} minW={0}>
            <Text color='white' fontWeight='600' numberOfLines={1}>
              {feed.isOwn ? 'Mi estado' : currentGroup.name}
            </Text>
            <Text color='#c8d1e4' fontSize='$2'>
              {position + 1} de {currentGroup.items.length}
            </Text>
          </YStack>
          <ViewerButton label='Cerrar estado' onPress={feed.close} disabled={feed.busy}>
            <X size={22} color='white' />
          </ViewerButton>
        </XStack>
        {showViewers ? (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, padding: 12 }}>
            {viewers.loading ? (
              <Text color='white'>Cargando vistas…</Text>
            ) : viewers.error ? (
              <Text color='white' accessibilityRole='alert'>
                No se pudieron cargar las vistas.
              </Text>
            ) : viewers.viewers.length ? (
              viewers.viewers.map((viewer) => (
                <Text key={viewer.userId} color='white'>
                  {viewers.name(viewer)}
                </Text>
              ))
            ) : (
              <Text color='white'>Nadie ha visto este estado todavía.</Text>
            )}
          </ScrollView>
        ) : (
          <YStack flex={1} minH={0} items='center' justify='center'>
            {current.contentType &&
              (feed.mediaError || failedMedia === current.id ? (
                <Text color='white' accessibilityRole='alert'>
                  No se pudo cargar el archivo del estado.
                </Text>
              ) : !mediaUrl ? (
                <Text color='white'>Cargando…</Text>
              ) : video ? (
                <StatusVideo
                  key={current.id}
                  url={mediaUrl}
                  onProgress={setVideoProgress}
                  onEnd={advance}
                  onError={failVideo}
                />
              ) : (
                <Image
                  key={current.id}
                  source={{ uri: mediaUrl }}
                  style={{ flex: 1, width: '100%' }}
                  resizeMode='contain'
                  accessibilityLabel='Foto del estado'
                  onLoad={() => setImageLoaded(current.id)}
                  onError={() => setFailedMedia(current.id)}
                />
              ))}
            {!!current.text && (
              <ScrollView
                style={{ flexGrow: 0, maxHeight: current.contentType ? '35%' : '100%' }}
                contentContainerStyle={{ padding: 12 }}
              >
                <Text color='white' fontSize={current.contentType ? '$4' : '$7'} text='center'>
                  {current.text}
                </Text>
              </ScrollView>
            )}
          </YStack>
        )}
        {!!feed.mutationError && (
          <Text color='white' accessibilityRole='alert'>
            {feed.mutationError}
          </Text>
        )}
        <XStack items='center' justify='space-between' flexWrap='wrap' gap='$1' pt='$2'>
          <ViewerButton
            label='Estado anterior'
            disabled={position === 0 || feed.busy}
            onPress={() => move(-1)}
          >
            <ChevronLeft size={24} color='white' />
          </ViewerButton>
          {feed.isOwn ? (
            <>
              <ViewerButton
                label={showViewers ? 'Volver al estado' : 'Ver quién vio el estado'}
                onPress={toggleViewers}
              >
                <XStack items='center' gap='$1'>
                  <Eye size={18} color='white' />
                  <Text color='white' fontSize='$3'>
                    {showViewers ? 'Volver' : `${current.viewCount ?? 0} vistas`}
                  </Text>
                </XStack>
              </ViewerButton>
              <ViewerButton
                label='Eliminar estado'
                disabled={feed.busy}
                onPress={() => void feed.remove()}
              >
                <Trash2 size={20} color='#fecaca' />
              </ViewerButton>
            </>
          ) : null}
          {!video && !showViewers && (
            <ViewerButton
              label={paused ? 'Reanudar' : 'Pausar'}
              disabled={busy}
              onPress={() => setPaused(!paused)}
            >
              <Text color='white' fontSize='$3'>
                {paused ? 'Reanudar' : 'Pausar'}
              </Text>
            </ViewerButton>
          )}
          <ViewerButton label='Siguiente estado' disabled={feed.busy} onPress={() => move(1)}>
            <ChevronRight size={24} color='white' />
          </ViewerButton>
        </XStack>
      </SafeAreaView>
    </Modal>
  );
}

function ViewerButton({
  label,
  disabled,
  onPress,
  children,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        opacity: disabled ? 0.35 : 1,
        minHeight: 44,
        minWidth: 44,
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {children}
    </Pressable>
  );
}
