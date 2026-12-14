import { createContext, type ComponentChildren } from "preact";
import { useCallback, useContext, useEffect, useState } from "preact/hooks";
import { api, ApiError, type Me } from "./api";

export type SessionState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "offline" }
  | { status: "signedIn"; me: Me };

interface SessionContextValue {
  session: SessionState;
  reload: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/** Loads who is signed in and shares it with every page. */
export function SessionProvider({ children }: { children: ComponentChildren }) {
  const [session, setSession] = useState<SessionState>({ status: "loading" });

  const reload = useCallback(async () => {
    try {
      setSession({ status: "signedIn", me: await api.me() });
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        setSession({ status: "signedOut" });
      } else {
        setSession({ status: "offline" });
      }
    }
  }, []);

  const signOut = useCallback(async () => {
    await api.logout();
    setSession({ status: "signedOut" });
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return <SessionContext.Provider value={{ session, reload, signOut }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error("useSession must be used inside SessionProvider");
  }
  return value;
}
