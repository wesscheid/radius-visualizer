import React, { useEffect, useState } from 'react';
import { useAuthState } from 'react-firebase-hooks/auth';
import { auth, db } from '../firebase';
import { signInAnonymously } from 'firebase/auth';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { useStore, Radius, Group } from '../store/useStore';
import { Loader2, AlertCircle } from 'lucide-react';

export const AuthGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, loading, error] = useAuthState(auth);
  const { setRadii, setGroups, setLoading } = useStore();
  // Anonymous sign-in failure used to be swallowed, leaving the
  // "Loading session..." spinner up forever (the error branch below
  // was unreachable because !user matched first). Surface it instead.
  const [anonError, setAnonError] = useState<Error | null>(null);
  const [authRetry, setAuthRetry] = useState(0);
  // Snapshot listener failures used to present as a silently empty
  // map. Surface them in a banner with a resubscribe retry.
  const [syncError, setSyncError] = useState<Error | null>(null);
  const [syncRetry, setSyncRetry] = useState(0);

  useEffect(() => {
    const initAuth = async () => {
      // Wait a brief moment to let existing session restore
      if (loading) return;

      if (!user) {
        // Only sign in anonymously if there's no user AND no ongoing auth operation
        // Firebase usually restores the session from local storage automatically.
        // If it doesn't restore after 'loading' is false, then we sign in anonymously.
        try {
          console.log("AuthGuard: No user found after loading. Signing in anonymously...");
          await signInAnonymously(auth);
          setAnonError(null);
        } catch (err) {
          console.error("Anonymous auth failed:", err);
          setAnonError(err instanceof Error ? err : new Error(String(err)));
        }
      }
    };
    initAuth();
  }, [user, loading, authRetry]);

  useEffect(() => {
    if (!user) {
      setRadii([]);
      setGroups([]);
      return;
    }

    setLoading(true);

    const handleSyncError = (err: Error) => {
      console.error("Firestore sync failed:", err);
      setSyncError(err);
      setLoading(false);
    };

    // Sync Radii
    const radiiQuery = query(collection(db, 'radii'), where('userId', '==', user.uid));
    const unsubscribeRadii = onSnapshot(radiiQuery, (snapshot) => {
      const radiiData: Radius[] = [];
      snapshot.forEach((doc) => {
        radiiData.push(doc.data() as Radius);
      });
      setRadii(radiiData);
      setSyncError(null);
    }, handleSyncError);

    // Sync Groups
    const groupsQuery = query(collection(db, 'groups'), where('userId', '==', user.uid));
    const unsubscribeGroups = onSnapshot(groupsQuery, (snapshot) => {
      const groupsData: Group[] = [];
      snapshot.forEach((doc) => {
        groupsData.push(doc.data() as Group);
      });
      setGroups(groupsData);
      setLoading(false);
      setSyncError(null);
    }, handleSyncError);

    return () => {
      unsubscribeRadii();
      unsubscribeGroups();
    };
  }, [user, setRadii, setGroups, setLoading, syncRetry]);

  const authError = error || anonError;
  if (authError && !user) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-gray-50 p-4">
        <div className="max-w-sm text-center" role="alert">
          <AlertCircle className="h-8 w-8 text-red-500 mx-auto mb-2" />
          <p className="text-sm text-gray-700 mb-1 font-semibold">Couldn't start a session</p>
          <p className="text-xs text-gray-500 mb-4">{authError.message}</p>
          <button
            onClick={() => { setAnonError(null); setAuthRetry((n) => n + 1); }}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (loading || !user) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-gray-50">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
        <span className="ml-2 text-gray-500 text-sm">Loading session...</span>
      </div>
    );
  }

  return (
    <>
      {syncError && (
        <div
          role="alert"
          className="fixed top-2 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-3 bg-red-900/90 text-red-100 border border-red-700 rounded-lg px-4 py-2 shadow-xl max-w-[92vw]"
        >
          <AlertCircle size={16} className="flex-shrink-0" />
          <span className="text-xs">
            Couldn't load your saved locations ({syncError.message}). They are still saved — this is a connection/sync problem.
          </span>
          <button
            onClick={() => { setSyncError(null); setSyncRetry((n) => n + 1); }}
            className="text-xs font-bold underline flex-shrink-0 hover:text-white"
          >
            Retry
          </button>
        </div>
      )}
      {children}
    </>
  );
};
