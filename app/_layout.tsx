import { Stack } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { TamaguiProvider } from 'tamagui';
import '../global.css';
import config from '../tamagui.config';
import { TextSizeProvider } from '@/src/providers/text-size-provider';

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <TamaguiProvider config={config} defaultTheme='light'>
        <TextSizeProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </TextSizeProvider>
      </TamaguiProvider>
    </GestureHandlerRootView>
  );
}
