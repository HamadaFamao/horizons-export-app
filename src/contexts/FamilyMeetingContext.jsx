import React, { createContext, useCallback, useContext, useRef, useState } from 'react';

const FamilyMeetingContext = createContext(null);

export function FamilyMeetingProvider({ children }) {
  const [session, setSession] = useState(null);
  const [minimized, setMinimized] = useState(false);
  const suppressOpenUntilRef = useRef(0);

  const openMeeting = useCallback((family, meetingMeta = null, { force = false } = {}) => {
    if (!family?.id) return;
    if (!force && Date.now() < suppressOpenUntilRef.current) return;
    setSession((prev) => ({
      family,
      meetingId: meetingMeta?.meetingId || prev?.meetingId || null,
      title: meetingMeta?.title || prev?.title || family.name || 'Family Meeting',
      startedAt: meetingMeta?.startedAt || prev?.startedAt || null,
      onStage: Boolean(meetingMeta?.onStage ?? prev?.onStage),
    }));
    setMinimized(false);
  }, []);

  const updateMeetingMeta = useCallback((patch) => {
    setSession((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const minimizeMeeting = useCallback(() => {
    setMinimized(true);
  }, []);

  const restoreMeeting = useCallback(() => {
    setMinimized(false);
  }, []);

  const closeMeeting = useCallback(() => {
    suppressOpenUntilRef.current = Date.now() + 1200;
    setSession(null);
    setMinimized(false);
  }, []);

  return (
    <FamilyMeetingContext.Provider
      value={{
        session,
        minimized,
        openMeeting,
        updateMeetingMeta,
        minimizeMeeting,
        restoreMeeting,
        closeMeeting,
      }}
    >
      {children}
    </FamilyMeetingContext.Provider>
  );
}

export function useFamilyMeetingSession() {
  return useContext(FamilyMeetingContext);
}
