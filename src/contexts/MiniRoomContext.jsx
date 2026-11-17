import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const MiniRoomContext = createContext(undefined);

const DEFAULT_ROOM_CONTROLS = Object.freeze({
  isOnMic: false,
  isMicMuted: true,
  isSpeakerMuted: false,
  participantCount: 0,
});

function normalizeRoomId(roomId) {
  const clean = String(roomId || '').trim();
  if (!clean || clean === 'null' || clean === 'undefined') return null;
  return clean;
}

export function MiniRoomProvider({ children }) {
  const [miniRoomActive, setMiniRoomActiveState] = useState(false);
  const [roomData, setRoomDataState] = useState(null);
  const [activeRoomId, setActiveRoomId] = useState(null);
  const [exitedRoomId, setExitedRoomId] = useState(null);
  const [roomControls, setRoomControls] = useState(DEFAULT_ROOM_CONTROLS);

  const activeRoomIdRef = useRef(null);
  const lastExitedRoomIdRef = useRef(null);
  const exitHandlerRef = useRef(null);
  const controlActionsRef = useRef({ toggleMicMute: null, toggleSpeakerMute: null });
  const transitionQueueRef = useRef(Promise.resolve());
  const transitionTicketRef = useRef(0);
  const pendingExitRef = useRef(null);

  const runSerializedTransition = useCallback((task) => {
    const next = transitionQueueRef.current.then(task, task);
    transitionQueueRef.current = next.catch(() => {});
    return next;
  }, []);

  const setMiniRoomActive = useCallback((nextOrUpdater) => {
    setMiniRoomActiveState((prev) =>
      typeof nextOrUpdater === 'function' ? Boolean(nextOrUpdater(prev)) : Boolean(nextOrUpdater)
    );
  }, []);

  const setRoomData = useCallback((nextOrUpdater) => {
    setRoomDataState((prev) => {
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
      const nextId = normalizeRoomId(next?.roomId);
      if (nextId && !activeRoomIdRef.current) {
        activeRoomIdRef.current = nextId;
        setActiveRoomId(nextId);
      }
      if (
        prev &&
        next &&
        typeof prev === 'object' &&
        typeof next === 'object' &&
        !Array.isArray(prev) &&
        !Array.isArray(next)
      ) {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(next);
        if (
          prevKeys.length === nextKeys.length &&
          prevKeys.every((key) => Object.is(prev[key], next[key]))
        ) {
          return prev;
        }
      }
      return next ?? null;
    });
  }, []);

  const updateRoomControls = useCallback((patch) => {
    if (!patch || typeof patch !== 'object') return;
    setRoomControls((prev) => {
      const nextParticipantCount =
        patch.participantCount !== undefined && Number.isFinite(Number(patch.participantCount))
          ? Math.max(0, Math.round(Number(patch.participantCount)))
          : prev.participantCount;

      const next = {
        isOnMic: typeof patch.isOnMic === 'boolean' ? patch.isOnMic : prev.isOnMic,
        isMicMuted: typeof patch.isMicMuted === 'boolean' ? patch.isMicMuted : prev.isMicMuted,
        isSpeakerMuted:
          typeof patch.isSpeakerMuted === 'boolean' ? patch.isSpeakerMuted : prev.isSpeakerMuted,
        participantCount: nextParticipantCount,
      };

      if (
        next.isOnMic === prev.isOnMic &&
        next.isMicMuted === prev.isMicMuted &&
        next.isSpeakerMuted === prev.isSpeakerMuted &&
        next.participantCount === prev.participantCount
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const registerExitHandler = useCallback((fn) => {
    const handler = typeof fn === 'function' ? fn : null;
    exitHandlerRef.current = handler;
    return () => {
      if (exitHandlerRef.current === handler) {
        exitHandlerRef.current = null;
      }
    };
  }, []);

  const registerControlActions = useCallback((actions = {}) => {
    const nextActions = {
      toggleMicMute: typeof actions?.toggleMicMute === 'function' ? actions.toggleMicMute : null,
      toggleSpeakerMute:
        typeof actions?.toggleSpeakerMute === 'function' ? actions.toggleSpeakerMute : null,
    };
    controlActionsRef.current = nextActions;
    return () => {
      if (controlActionsRef.current === nextActions) {
        controlActionsRef.current = { toggleMicMute: null, toggleSpeakerMute: null };
      }
    };
  }, []);

  const openRoomSession = useCallback(
    (roomId, initialRoomData = null) => {
      const nextId = normalizeRoomId(roomId);
      if (!nextId) return Promise.resolve(false);

      const ticket = ++transitionTicketRef.current;

      return runSerializedTransition(async () => {
        if (ticket !== transitionTicketRef.current) return false;

        const currentId = activeRoomIdRef.current;
        if (currentId && currentId !== nextId) {
          const prevHandler = exitHandlerRef.current;
          if (typeof prevHandler === 'function') {
            try {
              await prevHandler();
            } catch (err) {
              console.error('[MINI_ROOM] Failed exiting previous room before switch:', err);
            }
          }
          if (exitHandlerRef.current === prevHandler) {
            exitHandlerRef.current = null;
          }
          controlActionsRef.current = { toggleMicMute: null, toggleSpeakerMute: null };
          setRoomControls(DEFAULT_ROOM_CONTROLS);
        }

        if (ticket !== transitionTicketRef.current) return false;

        activeRoomIdRef.current = nextId;
        lastExitedRoomIdRef.current = null;
        setExitedRoomId(null);
        setActiveRoomId(nextId);
        setMiniRoomActiveState(false);
        setRoomDataState((prev) => {
          const base = prev && normalizeRoomId(prev.roomId) === nextId ? prev : { roomId: nextId };
          if (initialRoomData && typeof initialRoomData === 'object') {
            return { ...base, ...initialRoomData, roomId: nextId };
          }
          return base;
        });

        return true;
      });
    },
    [runSerializedTransition]
  );

  const minimizeRoom = useCallback((roomId, roomSummary = null) => {
    const targetId = normalizeRoomId(roomId) || activeRoomIdRef.current;
    if (!targetId) return;

    activeRoomIdRef.current = targetId;
    setActiveRoomId(targetId);
    setMiniRoomActiveState(true);
    setRoomDataState((prev) => {
      const base = prev && normalizeRoomId(prev.roomId) === targetId ? prev : { roomId: targetId };
      if (roomSummary && typeof roomSummary === 'object') {
        return { ...base, ...roomSummary, roomId: targetId };
      }
      return base;
    });
  }, []);

  const closeAndExitRoom = useCallback((options = {}) => {
    const { skipExitHandler = false, fromExitHandler = false } =
      options && typeof options === 'object' ? options : {};
    const shouldSkip = Boolean(skipExitHandler || fromExitHandler);

    if (shouldSkip) {
      ++transitionTicketRef.current;
      const prevRoom = activeRoomIdRef.current;
      lastExitedRoomIdRef.current = prevRoom;
      setExitedRoomId(prevRoom || null);
      exitHandlerRef.current = null;
      controlActionsRef.current = { toggleMicMute: null, toggleSpeakerMute: null };
      activeRoomIdRef.current = null;
      setActiveRoomId(null);
      setMiniRoomActiveState(false);
      setRoomDataState(null);
      setRoomControls(DEFAULT_ROOM_CONTROLS);
      return Promise.resolve(true);
    }

    if (pendingExitRef.current) return pendingExitRef.current;

    const ticket = ++transitionTicketRef.current;
    const prevRoom = activeRoomIdRef.current;

    const task = runSerializedTransition(async () => {
      const handler = exitHandlerRef.current;
      try {
        if (typeof handler === 'function') {
          await handler();
        }
      } catch (err) {
        console.error('[MINI_ROOM] closeAndExitRoom handler failed:', err);
      } finally {
        if (ticket === transitionTicketRef.current) {
          if (exitHandlerRef.current === handler) {
            exitHandlerRef.current = null;
          }
          controlActionsRef.current = { toggleMicMute: null, toggleSpeakerMute: null };
          lastExitedRoomIdRef.current = prevRoom;
          setExitedRoomId(prevRoom || null);
          activeRoomIdRef.current = null;
          setActiveRoomId(null);
          setMiniRoomActiveState(false);
          setRoomDataState(null);
          setRoomControls(DEFAULT_ROOM_CONTROLS);
        }
      }
    }).finally(() => {
      if (pendingExitRef.current === task) {
        pendingExitRef.current = null;
      }
    });

    pendingExitRef.current = task;
    return task;
  }, [runSerializedTransition]);

  const toggleMicMute = useCallback(() => {
    const fn = controlActionsRef.current?.toggleMicMute;
    if (typeof fn === 'function') {
      return fn();
    }
    return undefined;
  }, []);

  const toggleSpeakerMute = useCallback(() => {
    const fn = controlActionsRef.current?.toggleSpeakerMute;
    if (typeof fn === 'function') {
      return fn();
    }
    return undefined;
  }, []);

  const value = useMemo(
    () => ({
      miniRoomActive,
      setMiniRoomActive,
      roomData,
      setRoomData,
      activeRoomId,
      exitedRoomId,
      openRoomSession,
      minimizeRoom,
      closeAndExitRoom,
      roomControls,
      updateRoomControls,
      registerExitHandler,
      registerControlActions,
      toggleMicMute,
      toggleSpeakerMute,
    }),
    [
      miniRoomActive,
      setMiniRoomActive,
      roomData,
      setRoomData,
      activeRoomId,
      exitedRoomId,
      openRoomSession,
      minimizeRoom,
      closeAndExitRoom,
      roomControls,
      updateRoomControls,
      registerExitHandler,
      registerControlActions,
      toggleMicMute,
      toggleSpeakerMute,
    ]
  );

  return <MiniRoomContext.Provider value={value}>{children}</MiniRoomContext.Provider>;
}

export function useMiniRoom() {
  const context = useContext(MiniRoomContext);
  if (context === undefined) {
    throw new Error('useMiniRoom must be used within a MiniRoomProvider');
  }
  return context;
}
