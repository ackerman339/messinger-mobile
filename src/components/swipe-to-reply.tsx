import { useRef, type ReactNode } from 'react';
import { Reply } from 'lucide-react-native';
import { View } from 'react-native';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { COLORS } from '@/src/lib/constants';

function renderReplyAction() {
  return (
    <View className='w-16 items-center justify-center' accessible={false}>
      <Reply size={22} color={COLORS.accent} />
    </View>
  );
}

export function SwipeToReply({ children, onReply }: { children: ReactNode; onReply: () => void }) {
  const swipe = useRef<SwipeableMethods>(null);

  return (
    <Swipeable
      ref={swipe}
      dragOffsetFromLeftEdge={14}
      dragOffsetFromRightEdge={14}
      leftThreshold={48}
      rightThreshold={48}
      overshootLeft={false}
      overshootRight={false}
      onSwipeableOpen={() => {
        swipe.current?.close();
        onReply();
      }}
      renderLeftActions={renderReplyAction}
      renderRightActions={renderReplyAction}
    >
      {children}
    </Swipeable>
  );
}
