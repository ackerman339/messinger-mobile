import { ScaledText } from '@/src/components/scaled-text';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronDown,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Users,
  Video,
  VideoOff,
} from 'lucide-react-native';
import { ConnectionState, Track } from 'livekit-client';
import { useGroupCall } from './group-call-context';
import type { GroupCallView } from './group-call-context';
import { getLiveKitNative, requestGroupMediaPermission } from './room-platform';
import { useGroupRoom } from './use-group-room';
import { useCallPanelVisibility } from '../hooks/use-call-panel-visibility';
import { COLORS, MAX_GROUP_CALL_PARTICIPANTS } from '../lib/constants';

function ConnectedPanel({
  view,
  minimized,
  setMinimized,
}: {
  view: GroupCallView;
  minimized: boolean;
  setMinimized: (minimized: boolean) => void;
}) {
  const { room, call, title, preparingMedia, initialMediaError, reconnecting } = view;
  const { canEnd, ending, end, leave, error } = useGroupCall();
  const {
    state,
    cameraEnabled,
    microphoneEnabled,
    participants,
    mediaError,
    changing,
    toggleMedia,
  } = useGroupRoom(room);
  const { VideoTrack } = getLiveKitNative();
  const { top, bottom } = useSafeAreaInsets();
  const connected = !reconnecting && state === ConnectionState.Connected;
  const video = call.media === 'video';
  const status = connected
    ? `${participants.length}/${MAX_GROUP_CALL_PARTICIPANTS} en la llamada`
    : reconnecting || state === ConnectionState.Reconnecting ||
        state === ConnectionState.SignalReconnecting
      ? 'Reconectando…'
      : 'Conectando…';
  const MicIcon = microphoneEnabled ? Mic : MicOff;
  const CameraIcon = cameraEnabled ? Video : VideoOff;
  const actionClass =
    'min-h-11 flex-row items-center justify-center gap-2 rounded-lg bg-bg-chat px-3 py-2 disabled:opacity-40';

  return (
    <>
      {minimized && (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel='Volver a la llamada grupal'
          className='absolute left-3 right-3 z-50 flex-row items-center gap-3 rounded-xl bg-bg-app p-3 shadow-lg'
          style={{ bottom: bottom + 78 }}
          onPress={() => setMinimized(false)}
        >
          <Users size={20} color={COLORS.accent} />
          <ScaledText className='flex-1 font-semibold text-text-primary' numberOfLines={1}>
            {title} · {status}
          </ScaledText>
          <ScaledText className='font-semibold text-accent'>Volver</ScaledText>
        </Pressable>
      )}
      <Modal
        visible={!minimized}
        animationType='slide'
        hardwareAccelerated
        statusBarTranslucent
        onRequestClose={() => setMinimized(true)}
      >
        <View
          className='flex-1 bg-bg-app px-4'
          style={{ paddingTop: top + 12, paddingBottom: bottom + 12 }}
        >
          <View className='flex-row items-center gap-3 border-b border-border pb-3'>
            <View className='flex-1'>
              <ScaledText fontSize={15.75} lineHeight={24.5} className='font-semibold text-text-primary' numberOfLines={1}>
                {title}
              </ScaledText>
              <ScaledText fontSize={12.25} lineHeight={17.5}
                className='text-text-secondary'
                accessibilityLiveRegion='polite'
              >
                {video ? 'Videollamada grupal' : 'Llamada grupal'} · {status}
              </ScaledText>
            </View>
            <Pressable
              accessibilityRole='button'
              accessibilityLabel='Minimizar llamada'
              className='h-11 w-11 items-center justify-center rounded-full bg-bg-chat'
              onPress={() => setMinimized(true)}
            >
              <ChevronDown size={22} color={COLORS['text-secondary']} />
            </Pressable>
          </View>
          <ScrollView
            className='flex-1'
            contentContainerClassName='flex-row flex-wrap py-3'
          >
            {connected &&
              participants.map(
                ({ identity, name, participant, camera, microphoneEnabled: hasMic }) => (
                  <View key={identity} className='w-1/2 p-1'>
                    <View className='aspect-square items-center justify-center overflow-hidden rounded-xl bg-bg-chat'>
                      {camera?.videoTrack && !camera.isMuted ? (
                        <VideoTrack
                          trackRef={{
                            participant,
                            publication: camera,
                            source: Track.Source.Camera,
                          }}
                          mirror={participant.isLocal}
                          style={{ width: '100%', height: '100%' }}
                        />
                      ) : (
                        <ScaledText fontSize={15.75} lineHeight={24.5} className='mb-6 rounded-full bg-bg-app px-3 py-2 font-semibold text-accent'>
                          {name.slice(0, 2).toUpperCase()}
                        </ScaledText>
                      )}
                      <View className='absolute bottom-2 left-2 right-2 flex-row items-center gap-1 rounded bg-black/70 px-2 py-1'>
                        <ScaledText fontSize={10.5} lineHeight={14} className='flex-1 text-white' numberOfLines={1}>
                          {participant.isLocal ? 'Tú' : name}
                        </ScaledText>
                        {!hasMic && (
                          <MicOff
                            size={12}
                            color='white'
                            accessibilityLabel='Micrófono apagado'
                          />
                        )}
                      </View>
                    </View>
                  </View>
                ),
              )}
          </ScrollView>
          {(mediaError || error || initialMediaError) && (
            <ScaledText fontSize={12.25} lineHeight={17.5} className='mb-2 text-red-500' accessibilityLiveRegion='polite'>
              {mediaError || error || initialMediaError}
            </ScaledText>
          )}
          <View className='flex-row flex-wrap gap-2'>
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={
                microphoneEnabled ? 'Silenciar micrófono' : 'Activar micrófono'
              }
              className={actionClass}
              disabled={!connected || preparingMedia || changing || ending}
              onPress={() => void toggleMedia('microphone', requestGroupMediaPermission)}
            >
              <MicIcon size={21} color={COLORS['text-primary']} />
            </Pressable>
            {video && (
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={cameraEnabled ? 'Apagar cámara' : 'Encender cámara'}
                className={actionClass}
                disabled={!connected || preparingMedia || changing || ending}
                onPress={() => void toggleMedia('camera', requestGroupMediaPermission)}
              >
                <CameraIcon size={21} color={COLORS['text-primary']} />
              </Pressable>
            )}
            <Pressable
              accessibilityRole='button'
              className={actionClass}
              disabled={ending}
              onPress={leave}
            >
              <PhoneOff size={18} color='#ef4444' />
              <ScaledText className='font-medium text-red-500'>Salir</ScaledText>
            </Pressable>
            {canEnd && (
              <Pressable
                accessibilityRole='button'
                className={actionClass}
                disabled={ending}
                onPress={() =>
                  Alert.alert(
                    'Finalizar la llamada',
                    'Todos los participantes se desconectarán.',
                    [
                      { text: 'Cancelar', style: 'cancel' },
                      {
                        text: 'Finalizar para todos',
                        style: 'destructive',
                        onPress: end,
                      },
                    ],
                  )
                }
              >
                <ScaledText className='font-medium text-red-500'>
                  {ending ? 'Finalizando…' : 'Finalizar para todos'}
                </ScaledText>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

export function GroupCallPanel() {
  const {
    view,
    screen,
    incoming,
    error,
    clearError,
    leave,
    acceptIncoming,
    dismissIncoming,
  } = useGroupCall();
  const { top, bottom } = useSafeAreaInsets();
  const [minimizedCall, setMinimizedCall] = useState<string>();
  const callId = view?.call.id ?? screen?.callId;
  const minimized = !!view && minimizedCall === callId;
  useCallPanelVisibility(minimized ? undefined : callId);
  useEffect(() => {
    if (!callId) setMinimizedCall(undefined);
  }, [callId]);
  if (view)
    return (
      <ConnectedPanel
        key={view.call.id}
        view={view}
        minimized={minimized}
        setMinimized={(value) => setMinimizedCall(value ? view.call.id : undefined)}
      />
    );

  const details = screen ?? incoming;
  if (!details) return null;
  const video = details.media === 'video';
  const type = video ? 'Videollamada grupal' : 'Llamada grupal';
  const Icon = video ? Video : Phone;
  const offer = !screen && !!incoming;
  const dismiss = offer ? dismissIncoming : error ? clearError : leave;

  return (
    <Modal
      visible
      animationType='slide'
      hardwareAccelerated
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <View
        className='flex-1 bg-bg-app px-6'
        style={{ paddingTop: top + 32, paddingBottom: bottom + 24 }}
      >
        <ScaledText fontSize={26.25} lineHeight={31.5} className='text-center font-medium text-text-primary'>
          {details.title}
        </ScaledText>
        <ScaledText fontSize={14} lineHeight={21}
          className='mt-2 text-center text-text-secondary'
          accessibilityLiveRegion='polite'
        >
          {offer || error ? type : `${type} · Conectando…`}
        </ScaledText>
        <View className='flex-1 items-center justify-center'>
          <View className='h-32 w-32 items-center justify-center rounded-full bg-accent/20'>
            <Icon size={42} color={COLORS.accent} />
          </View>
        </View>
        {error && (
          <ScaledText accessibilityRole='alert' className='mb-4 text-center text-danger'>
            {error}
          </ScaledText>
        )}
        <View className='flex-row justify-center gap-3'>
          {offer && (
            <Pressable
              accessibilityRole='button'
              className='rounded-full bg-accent px-5 py-3'
              onPress={acceptIncoming}
            >
              <ScaledText className='font-semibold text-white'>Aceptar</ScaledText>
            </Pressable>
          )}
          <Pressable
            accessibilityRole='button'
            className='rounded-full bg-bg-chat px-5 py-3'
            onPress={dismiss}
          >
            <ScaledText className='font-medium text-text-primary'>
              {offer ? 'Rechazar' : error ? 'Cerrar' : 'Cancelar'}
            </ScaledText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
