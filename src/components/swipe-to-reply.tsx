import { useRef, type ReactNode } from 'react';
import { Reply } from 'lucide-react-native';
import { View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { COLORS } from '@/src/lib/constants';

export function SwipeToReply({ children, onReply }: { children: ReactNode; onReply: () => void }) {
  const swipe = useRef<SwipeableMethods>(null);

  return (
    <Swipeable
      ref={swipe}
      dragOffsetFromRightEdge={14}
      rightThreshold={48}
      overshootRight={false}
      onSwipeableOpen={() => {
        swipe.current?.close();
        onReply();
      }}
      renderRightActions={() => (
        <View className='w-16 items-center justify-center' accessible={false}>
          <Reply size={22} color={COLORS.accent} />
        </View>
      )}
    >
      {children}
    </Swipeable>
  );
}
