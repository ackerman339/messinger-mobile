import { createContext, useContext } from 'react';

import type { User } from '@/src/types/user';

interface UserContextValue {
  user: User | null;
  loading: boolean;
  canSync: boolean;
  updateProfile: (profile: User) => void;
  logout: () => Promise<void>;
}

export const UserContext = createContext<UserContextValue | undefined>(undefined);

export function useUserContext() {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error('useUser must be used within a <UserProvider>');
  return ctx;
}
