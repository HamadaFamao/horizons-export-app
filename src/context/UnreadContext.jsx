import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '@/lib/supabaseClient';
import {
  getTotalUnreadCount,
  subscribeToUnreadMessages,
} from '@/lib/messagingUtils';
import { useAuth } from '@/contexts/AuthContext';
import { FamilyActivityProvider, useFamilyActivity } from '@/hooks/useFamilyActivity';
import { unreadActivity } from '@/lib/familyActivity';

const UnreadContext = createContext();

export const UnreadProvider = ({ children }) => {
  const { user } = useAuth();
  
  const [totalUnread, setTotalUnread] = useState(0);
  const [unreadByThread, setUnreadByThread] = useState({});

  const fetchUnreadStatus = useCallback(async () => {
    if (!user) return;
    
    try {
      // 1. Total count (Private Messages)
      const total = await getTotalUnreadCount(user.id);
      setTotalUnread(total);

      // 2. Per thread count (Private Messages)
      const { data: unreadData } = await supabase
          .from('unread_messages')
          .select('thread_id, unread_count')
          .eq('user_id', user.id);

      if (unreadData) {
          const byThread = {};
          unreadData.forEach((item) => {
            byThread[item.thread_id] = item.unread_count;
          });
          setUnreadByThread(byThread);
      }
    } catch (err) {
      console.error("Failed to fetch unread status", err);
    }
  }, [user]);

  // Initial Load & Subscription for Private Messages
  useEffect(() => {
    if (!user) {
      setTotalUnread(0);
      setUnreadByThread({});
      return;
    }

    fetchUnreadStatus();

    const unsubscribe = subscribeToUnreadMessages(user.id, (payload) => {
      fetchUnreadStatus();
    });

    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, [user, fetchUnreadStatus]);

  const getThreadUnread = useCallback((threadId) => {
    return unreadByThread[threadId] || 0;
  }, [unreadByThread]);

  const resetThreadUnread = useCallback((threadId) => {
    setUnreadByThread((prev) => ({
      ...prev,
      [threadId]: 0,
    }));
  }, []);

  const value = {
    totalUnread,
    unreadByThread,
    getThreadUnread,
    resetThreadUnread,
    refreshUnread: fetchUnreadStatus,
  };

  return (
    <FamilyActivityProvider><UnreadContext.Provider value={value}>
      {children}
    </UnreadContext.Provider></FamilyActivityProvider>
  );
};

export const useUnread = () => {
  const context = useContext(UnreadContext);
  const activity = useFamilyActivity();
  if (!context) {
    throw new Error('useUnread must be used within UnreadProvider');
  }
  return { ...context, totalUnread: context.totalUnread + unreadActivity(activity, ['message','meeting']).length };
};