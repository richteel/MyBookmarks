import { createContext, type ComponentChildren } from "preact";
import { useCallback, useContext, useEffect, useState } from "preact/hooks";
import { api, ApiError, type Me } from "./api";

export type SessionState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "offline" }
  | { status: "signedIn"; me: Me; offline?: boolean };

const CACHE = "mybookmarks.me";

/** The last signed-in account, so the app can open from the local copy when the server can't be reached. */
function cachedMe(): Me | null {
  try {
    const raw = localStorage.getItem(CACHE);
    return raw ? (JSON.parse(raw) as Me) : null;
  } catch {
    return null;
  }
}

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
      const me = await api.me();
      localStorage.setItem(CACHE, JSON.stringify({ ...me, logins: [] }));
      setSession({ status: "signedIn", me });
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        localStorage.removeItem(CACHE);
        setSession({ status: "signedOut" });
      } else {
        const me = cachedMe();
        setSession(me ? { status: "signedIn", me, offline: true } : { status: "offline" });
      }
    }
  }, []);

  const signOut = useCallback(async () => {
    localStorage.removeItem(CACHE);
    await api.logout().catch(() => undefined);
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
