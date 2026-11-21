import { messageSync } from '@/src/services/message-sync';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { connect, disconnect } from '@/src/clients/websocket-client';
import { clearNotificationSession, setNotificationUser } from '@/src/services/notification-state';
import { hasActiveCall, stopCallRuntime } from '@/src/services/call-runtime';
import { UserContext } from '@/src/contexts/user-context';
import { usePushNotifications } from '@/src/hooks/use-push-notifications';
import { authService } from '@/src/services/auth';
import { tokenStorage } from '@/src/token-storage';
import { clearOfflineSession, isSessionRejected, readOfflineSession, saveOfflineUser } from '@/src/services/offline-session';

import type { ReactNode } from 'react';
import type { AppStateStatus } from 'react-native';
import type { User } from '../types/user';

const WEB_SOCKET_URL = process.env.EXPO_PUBLIC_WEB_SOCKET_URL!;

export function UserProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [canSync, setCanSync] = useState(false);
  const verifiedRef = useRef(false);
  const { unregisterPushNotifications } = usePushNotifications(user);

  /**
   * Keep the current user available to the AppState listener
   * without recreating the listener whenever the user changes.
   */
  const userRef = useRef<User | null>(null);

  /**
   * Prevents reconnecting after logout.
   */
  const loggedOutRef = useRef(false);

  /**
   * Prevents multiple connection attempts while the app
   * changes state.
   */
  const connectingRef = useRef(false);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  /**
   * Connect the WebSocket only when there is an authenticated
   * user and the app is active.
   */
  const connectWebSocket = () => {
    if (!userRef.current || !verifiedRef.current) {
      return;
    }

    if (loggedOutRef.current) {
      return;
    }

    if (connectingRef.current) {
      return;
    }

    connectingRef.current = true;

    try {
      connect(WEB_SOCKET_URL);
    } finally {
      connectingRef.current = false;
    }
  };

  /**
   * Disconnect the WebSocket when the app goes to the
   * background and reconnect when it becomes active again.
   */
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'background' || nextState === 'inactive') {
        if (!hasActiveCall()) disconnect();
        return;
      }

      if (nextState === 'active') {
        if (!userRef.current) {
          return;
        }

        if (loggedOutRef.current) {
          return;
        }

        connectWebSocket();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();

    function applyProfile(profile: User) {
      if (userRef.current?.id && userRef.current.id !== profile.id) {
        clearOfflineSession(userRef.current.id);
      }
      setNotificationUser(profile.id);
      messageSync.setAccount(profile.id);
      userRef.current = profile;
      setUser(profile);
    }

    async function verify() {
      if (disposed || loggedOutRef.current) return;
      try {
        const profile = await authService.me(controller.signal);
        if (disposed || loggedOutRef.current) return;
        applyProfile(profile);
        saveOfflineUser(profile);
        verifiedRef.current = true;
        setCanSync(true);
        if (AppState.currentState === 'active') connectWebSocket();
      } catch (error) {
        if (disposed || loggedOutRef.current) return;
        if (isSessionRejected(error)) {
          clearOfflineSession();
          clearNotificationSession();
          messageSync.setAccount();
          userRef.current = null;
          setUser(null);
          await tokenStorage.clear();
          if (!disposed) router.replace('/auth');
        } else {
          retry = setTimeout(() => void verify(), 5000);
        }
      } finally {
        if (!disposed) setLoading(false);
      }
    }

    async function restore() {
      const tokens = await Promise.all([
        tokenStorage.getAccessToken(), tokenStorage.getRefreshToken(),
      ]).catch(() => []);
      if (disposed || loggedOutRef.current) return;
      if (!tokens.every(Boolean) || tokens.length !== 2) {
        clearOfflineSession();
        setLoading(false);
        router.replace('/auth');
        return;
      }
      const cached = readOfflineSession()?.user;
      if (cached) {
        applyProfile(cached);
        setLoading(false);
      }
      void verify();
    }
    void restore();
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(retry);
    };
    // This effect owns the verification loop for one mounted session.
  }, []);

  const logout = async () => {
    loggedOutRef.current = true;
    verifiedRef.current = false;
    clearOfflineSession(userRef.current?.id);
    setCanSync(false);
    messageSync.setAccount();
    clearNotificationSession();
    stopCallRuntime();

    try {
      await unregisterPushNotifications();
      await authService.logout();
    } finally {
      setUser(null);
      userRef.current = null;

      disconnect();
      await tokenStorage.clear();

      router.replace('/auth');
    }
  };

  function updateProfile(profile: User) {
    if (userRef.current?.id !== profile.id || loggedOutRef.current) return;
    saveOfflineUser(profile);
    setUser(profile);
  }

  return (
    <UserContext.Provider
      value={{
        user,
        loading,
        canSync,
        updateProfile,
        logout,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}
