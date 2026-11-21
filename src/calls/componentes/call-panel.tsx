import { ScaledText } from '@/src/components/scaled-text';
import { Phone, Video, VideoOff } from 'lucide-react-native';
import { Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallPanel } from '../../hooks/use-call-panel';
import { COLORS } from '../../lib/constants';
import { CallControls } from './call-controls';
import { CallStream } from './call-stream';
import { getVideoStreamKey } from '../../rtc/video-stream';
import { useCallPanelVisibility } from '../../hooks/use-call-panel-visibility';

export function CallPanel() {
  const model = useCallPanel();
  const { call, terminal } = model;
  useCallPanelVisibility(call?.callId);
  const insets = useSafeAreaInsets();
  if (!call) return null;
  const video = call.media === 'video' && !!getVideoStreamKey(call.remote) && !terminal;
  return (
    <Modal
      visible
      animationType='slide'
      hardwareAccelerated
      statusBarTranslucent
      onRequestClose={() => {
        if (terminal) model.handleDismissCall();
      }}
    >
      <View
        className='flex-1 bg-bg-app'
        style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
      >
        <View className='flex-row items-center justify-between px-6 pt-5'>
          <ScaledText fontSize={12.25} lineHeight={17.5} className='font-semibold text-text-primary'>messinger</ScaledText>
          <View className='flex-row items-center gap-2'>
            {call.media === 'video' ? (
              <Video size={15} color={COLORS['text-secondary']} />
            ) : (
              <Phone size={15} color={COLORS['text-secondary']} />
            )}
            <ScaledText fontSize={10.5} lineHeight={14} className='text-text-secondary'>
              {call.media === 'video' ? 'Videollamada' : 'Llamada de voz'}
            </ScaledText>
          </View>
        </View>
        <View className='items-center px-6 pt-8'>
          <ScaledText fontSize={26.25} lineHeight={31.5} className='text-center font-medium text-text-primary'>
            {model.participantName}
          </ScaledText>
          <ScaledText fontSize={14} lineHeight={21} accessibilityLiveRegion='polite' className='mt-2 text-text-secondary'>
            {model.statusLabel}
          </ScaledText>
        </View>
        <View className='m-6 flex-1 items-center justify-center overflow-hidden rounded-3xl bg-bg-chat'>
          {video ? (
            <CallStream stream={call.remote!} />
          ) : (
            <View className='h-36 w-36 items-center justify-center rounded-full bg-accent/20'>
              <ScaledText fontSize={42} lineHeight={42} className='text-accent'>{model.initials}</ScaledText>
            </View>
          )}
          {call.local && call.media === 'video' && !terminal && (
            <View className='absolute right-4 top-4 h-36 w-24 items-center justify-center overflow-hidden rounded-2xl border border-border bg-bg-chat'>
              {call.cameraOff ? (
                <VideoOff
                  size={30}
                  color={COLORS['text-secondary']}
                  accessibilityLabel='Cámara apagada'
                />
              ) : (
                <CallStream stream={call.local} local front={call.frontCamera !== false} />
              )}
            </View>
          )}
        </View>
        <View className='px-4 pb-8 pt-2'>
          {call.notice && (
            <ScaledText fontSize={12.25} lineHeight={17.5} className='mb-3 text-center text-text-secondary'>{call.notice}</ScaledText>
          )}
          {[call.error, call.deviceError, model.native.error]
            .filter(Boolean)
            .map((message, index) => (
              <ScaledText fontSize={12.25} lineHeight={17.5}
                key={`${index}:${message}`}
                accessibilityRole='alert'
                className='mb-3 text-center text-danger'
              >
                {message}
              </ScaledText>
            ))}
          <CallControls model={model} />
        </View>
      </View>
    </Modal>
  );
}
