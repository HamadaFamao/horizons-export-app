import { giftRequest } from '@/lib/giftRequest';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { toast } from '@/components/ui/use-toast';

const CoinsContext = createContext();

export const useCoins = () => {
  const context = useContext(CoinsContext);
  if (!context) {
    throw new Error('useCoins must be used within a CoinsProvider');
  }
  return context;
};

export const useCoinsOptional = () =>
  useContext(CoinsContext) || {
    balance: 0,
    gems: 0,
    transactions: [],
    loading: false,
    fetchWalletData: async () => {},
  };

export const CoinsProvider = ({ children }) => {
  const { user } = useAuth();
  const [balance, setBalance] = useState(0);
  const [gems, setGems] = useState(0);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const transactionsLoadedRef = useRef(false);

  const fetchWalletData = useCallback(async (options = {}) => {
    if (!user?.id) {
      transactionsLoadedRef.current = false;
      setBalance(0);
      setGems(0);
      setTransactions([]);
      setLoading(false);
      return;
    }

    const includeActivity = options?.includeActivity === true || transactionsLoadedRef.current;
    setLoading(true);
    try {
      const walletPromise = supabase.from('wallets').select('coins, gems').eq('user_id', user.id).maybeSingle();
      const activityPromise = includeActivity
        ? supabase.rpc('get_wallet_activity', { p_user_id: user.id })
        : Promise.resolve(null);

      const [{ data: wallet, error: walletError }, activityRes] = await Promise.all([
        walletPromise,
        activityPromise,
      ]);

      if (walletError && walletError.code !== 'PGRST116') {
        throw walletError;
      }

      setBalance(Number(wallet?.coins || 0));
      setGems(Number(wallet?.gems || 0));
      if (includeActivity && activityRes) {
        transactionsLoadedRef.current = true;
        setTransactions(Array.isArray(activityRes.data) ? activityRes.data : []);
      }
    } catch (error) {
      console.error('Error fetching wallet data:', error.message);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) {
      transactionsLoadedRef.current = false;
      setBalance(0);
      setGems(0);
      setTransactions([]);
      setLoading(false);
      return;
    }
    if (user.coins !== undefined || user.gems !== undefined) {
      setBalance(Number(user.coins || 0));
      setGems(Number(user.gems || 0));
      setLoading(false);
      return;
    }
    void fetchWalletData();
  }, [user?.id, user?.coins, user?.gems, fetchWalletData]);

  useEffect(() => {
    const onRefresh = () => {
      fetchWalletData();
    };
    window.addEventListener('famo-wallet-updated', onRefresh);
    return () => window.removeEventListener('famo-wallet-updated', onRefresh);
  }, [fetchWalletData]);

  const sendGift = async (gift) => {
    if (!user || !gift.receiverId) return false;

    if (balance < gift.cost) {
      toast({
        title: 'Insufficient Coins',
        description: 'You do not have enough coins to send this gift. Please buy more.',
        variant: 'destructive',
      });
      return false;
    }

    const { error } = await giftRequest(supabase, user.id, 'send_gift', {
      p_sender_id: user.id,
      p_receiver_id: gift.receiverId,
      p_gift_type: gift.name,
      p_coins_spent: gift.cost,
    });

    if (error) {
      toast({ title: 'Gift Send Failed', description: error.message, variant: 'destructive' });
      return false;
    }

    setBalance((prev) => Math.max(0, prev - gift.cost));

    toast({
      title: 'Gift Sent!',
      description: `You sent a ${gift.name} to ${gift.receiverName}.`,
    });
    return true;
  };

  const purchaseCoins = useCallback(async () => {
    if (typeof window !== 'undefined') {
      window.location.assign('/wallet?tab=coins');
    }
    return false;
  }, []);

  const value = {
    balance,
    gems,
    transactions,
    loading,
    purchaseCoins,
    sendGift,
    fetchWalletData,
    refreshBalance: fetchWalletData,
  };

  return <CoinsContext.Provider value={value}>{children}</CoinsContext.Provider>;
};
