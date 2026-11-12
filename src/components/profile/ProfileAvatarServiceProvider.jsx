import React,{useMemo,useSyncExternalStore} from 'react';
import {ProfileAvatarAccessProvider} from './ProfileAvatarAccess';

// Inactive until the complete backend + existing-image cutover is accepted.
export default function ProfileAvatarServiceProvider({service,children}) {
  const profiles=useSyncExternalStore(service.subscribe,service.getSnapshot,service.getSnapshot);
  const value=useMemo(()=>({...service,profiles}),[service,profiles]);
  return <ProfileAvatarAccessProvider value={value}>{children}</ProfileAvatarAccessProvider>;
}
