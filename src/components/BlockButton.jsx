import React, { useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Ban, Unlock } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

const BlockButton = ({ targetUserId, isBlocked, onBlockChange }) => {
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  const handleToggleBlock = async () => {
    if (!targetUserId || loading) return;
    setLoading(true);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data, error } = await supabase.rpc('toggle_user_block', {
        p_target_user_id: targetUserId,
      });

      if (error) throw error;

      const nextBlocked = typeof data?.blocked === 'boolean' ? data.blocked : !isBlocked;
      if (typeof onBlockChange === 'function') {
        onBlockChange(nextBlocked);
      }

      if (nextBlocked) {
        toast({
          title: 'User Blocked',
          description: 'You will no longer see or receive messages from this user.',
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'User Unblocked',
          description: 'You can now interact with this user again.',
        });
      }
    } catch (err) {
      console.error('[BlockButton] toggle_user_block error:', err);
      toast({
        title: 'Error',
        description: err?.message || 'Failed to update block status',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Button
      variant={isBlocked ? 'secondary' : 'destructive'}
      size="sm"
      onClick={handleToggleBlock}
      disabled={loading}
      className="flex items-center gap-2"
    >
      {loading ? (
        <span>Loading...</span>
      ) : isBlocked ? (
        <>
          <Unlock className="w-4 h-4" /> Unblock
        </>
      ) : (
        <>
          <Ban className="w-4 h-4" /> Block
        </>
      )}
    </Button>
  );
};

export default BlockButton;
