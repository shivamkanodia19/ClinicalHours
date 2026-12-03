import { createContext, useContext, useState, useEffect, useRef, useCallback, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { User, Session } from "@supabase/supabase-js";
import { logAuthEvent } from "@/lib/auditLogger";
import { exchangeTokenForCookie, logout as logoutCookie, restoreSessionFromCookie } from "@/lib/authCookie";
import { markGuestTutorialPending } from "@/lib/dashboardTutorial";
import { clearUserDeviceKeys } from "@/lib/deviceKeys";

// Session timeout: 12 hours of inactivity
const SESSION_TIMEOUT_MS = 12 * 60 * 60 * 1000;

/** sessionStorage flag set when we sign someone out for being away; the sign-in page explains it once. */
export const IDLE_SIGNOUT_FLAG = "clinicalhours_idle_signout";

// Store CSRF token in memory (not localStorage to prevent XSS)
let csrfToken: string | null = null;

// Key for storing "remember me" preference
const REMEMBER_ME_KEY = "auth_remember_me";

// Key for storing guest mode preference
const GUEST_MODE_KEY = "clinicalhours_guest_mode";

// Key for storing guest session ID
const GUEST_SESSION_ID_KEY = "clinicalhours_guest_session_id";

/**
 * Generate a UUID v4 for guest session tracking
 */
function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

/**
 * Get the guest session ID from localStorage
 */
export function getGuestSessionId(): string | null {
  try {
    return localStorage.getItem(GUEST_SESSION_ID_KEY);
  } catch {
    return null;
  }
}

/**
 * Set or clear the guest session ID in localStorage
 */
function setGuestSessionId(sessionId: string | null): void {
  try {
    if (sessionId) {
      localStorage.setItem(GUEST_SESSION_ID_KEY, sessionId);
    } else {
      localStorage.removeItem(GUEST_SESSION_ID_KEY);
    }
  } catch {
    // Ignore errors
  }
}

/**
 * Check if guest mode is active
 */
export function getGuestModePreference(): boolean {
  try {
    return localStorage.getItem(GUEST_MODE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Set guest mode preference
 */
export function setGuestModePreference(isGuest: boolean): void {
  try {
    if (isGuest) {
      localStorage.setItem(GUEST_MODE_KEY, "true");
    } else {
      localStorage.removeItem(GUEST_MODE_KEY);
    }
  } catch {
    // Ignore errors
  }
}

/**
 * Get the user's "remember me" preference
 */
export function getRememberMePreference(): boolean {
  try {
    return localStorage.getItem(REMEMBER_ME_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Set the user's "remember me" preference
 */
export function setRememberMePreference(remember: boolean): void {
  try {
    if (remember) {
      localStorage.setItem(REMEMBER_ME_KEY, "true");
    } else {
      localStorage.removeItem(REMEMBER_ME_KEY);
    }
  } catch {
    // Ignore errors
  }
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  loading: boolean;
  isReady: boolean;
  signOut: () => Promise<void>;
  isGuest: boolean;
  enterGuestMode: () => Promise<void>;
  exitGuestMode: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function useProvideAuth(): AuthContextValue {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [isReady, setIsReady] = useState(false);
  const [isGuest, setIsGuest] = useState<boolean>(() => getGuestModePreference());
  const lastActivityRef = useRef<number>(Date.now());
  const sessionRef = useRef<Session | null>(null);
  const initializingRef = useRef(false);

  // Clear guest mode when user signs in
  useEffect(() => {
    if (user) {
      setGuestModePreference(false);
      setGuestSessionId(null);
      setIsGuest(false);
    }
  }, [user]);

  // Enter guest mode - allows browsing without account
  const enterGuestMode = useCallback(async () => {
    setGuestModePreference(true);
    setIsGuest(true);

    // Keep a local guest session id. Analytics for guest entry go through
    // trackGuestModeEntered() (called by the caller), not a direct table insert.
    let sessionId = getGuestSessionId();
    if (!sessionId) {
      sessionId = generateUUID();
      setGuestSessionId(sessionId);
      markGuestTutorialPending(sessionId);
    }
  }, []);

  // Exit guest mode
  const exitGuestMode = useCallback(() => {
    setGuestModePreference(false);
    setGuestSessionId(null);
    setIsGuest(false);
  }, []);

  // Keep session ref in sync
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Reset activity timer on user interaction
  const resetActivityTimer = useCallback(() => {
    lastActivityRef.current = Date.now();
  }, []);

  // Check for session timeout
  const checkSessionTimeout = useCallback(async () => {
    try {
      // Get current session directly instead of using closure
      const { data: { session: currentSession } } = await supabase.auth.getSession();
      const timeSinceActivity = Date.now() - lastActivityRef.current;
      if (timeSinceActivity > SESSION_TIMEOUT_MS && currentSession) {
        // Log auth event (fire and forget)
        void logAuthEvent("logout", { reason: "session_timeout" });
        try {
          sessionStorage.setItem(IDLE_SIGNOUT_FLAG, "1");
        } catch {
          /* storage unavailable */
        }
        clearUserDeviceKeys(currentSession.user?.id);
        await supabase.auth.signOut();
        setSession(null);
        setUser(null);
      }
    } catch {
      // Ignore errors in timeout check
    }
  }, []);

  useEffect(() => {
    // Prevent double initialization
    if (initializingRef.current) return;
    initializingRef.current = true;

    let isMounted = true;
    let exchangeInProgress = false;

    // Set up activity listeners
    const events = ["mousedown", "mousemove", "keypress", "scroll", "touchstart", "click"];
    events.forEach(event => {
      document.addEventListener(event, resetActivityTimer, true);
    });

    // Check session timeout every minute
    const interval = setInterval(() => {
      if (isMounted) {
        checkSessionTimeout();
      }
    }, 60 * 1000);

    // First, get the existing session BEFORE setting up the listener
    // This prevents race conditions where the listener fires before we've checked
    const initializeAuth = async () => {
      try {
        // Check Supabase session (from sessionStorage)
        const { data: { session: existingSession } } = await supabase.auth.getSession();
        
        if (!isMounted) return;
        
        // If no session in sessionStorage, try to restore from persistent httpOnly cookie
        // This enables "remember me" functionality across browser restarts
        if (!existingSession && getRememberMePreference()) {
          console.log("[Auth] No session in storage, attempting to restore from cookie...");
          try {
            const restored = await restoreSessionFromCookie();
            if (restored.success && restored.accessToken) {
              console.log("[Auth] Session restored from cookie, setting session...");
              // Set the session in Supabase using the restored tokens
              const { data: setSessionData, error: setSessionError } = await supabase.auth.setSession({
                access_token: restored.accessToken,
                refresh_token: restored.refreshToken || "",
              });
              
              if (!setSessionError && setSessionData.session) {
                if (!isMounted) return;
                setSession(setSessionData.session);
                setUser(setSessionData.session.user ?? null);
                lastActivityRef.current = Date.now();
                
                // Re-exchange tokens to update cookies (with new refresh token)
                if (!exchangeInProgress) {
                  exchangeInProgress = true;
                  try {
                    const result = await exchangeTokenForCookie(
                      setSessionData.session.access_token,
                      setSessionData.session.refresh_token,
                      true // rememberMe was true since we're restoring
                    );
                    if (result.success && result.csrfToken) {
                      csrfToken = result.csrfToken;
                    }
                  } catch {
                    // Ignore token exchange errors during restore
                  } finally {
                    exchangeInProgress = false;
                  }
                }
                
                // Successfully restored - skip the normal flow
                if (isMounted) {
                  setLoading(false);
                  setIsReady(true);
                }
                return;
              }
            }
          } catch (error) {
            console.log("[Auth] Could not restore session from cookie:", error);
            // Continue with normal flow - user will need to log in
          }
        }
        
        // Set initial state
        setSession(existingSession);
        setUser(existingSession?.user ?? null);
        
        if (existingSession?.access_token && !exchangeInProgress) {
          exchangeInProgress = true;
          try {
            // Exchange token for httpOnly cookies and get CSRF token
            const rememberMe = getRememberMePreference();
            const result = await exchangeTokenForCookie(
              existingSession.access_token,
              existingSession.refresh_token,
              rememberMe
            );
            if (result.success && result.csrfToken) {
              csrfToken = result.csrfToken;
            } else {
              // If exchange failed, try to get CSRF token from cookie
              try {
                const { getCSRFToken } = await import("@/lib/csrf");
                const token = await getCSRFToken();
                if (token) {
                  csrfToken = token;
                }
              } catch {
                // Ignore CSRF token fetch errors
              }
            }
          } catch (error) {
            console.error("Error exchanging existing token for cookie:", error);
            // Try to get CSRF token anyway
            try {
              const { getCSRFToken } = await import("@/lib/csrf");
              const token = await getCSRFToken();
              if (token) {
                csrfToken = token;
              }
            } catch {
              // Ignore CSRF token fetch errors
            }
          } finally {
            exchangeInProgress = false;
          }
          lastActivityRef.current = Date.now();
        } else if (existingSession) {
          lastActivityRef.current = Date.now();
          // Try to get CSRF token even without access token
          try {
            const { getCSRFToken } = await import("@/lib/csrf");
            const token = await getCSRFToken();
            if (token) {
              csrfToken = token;
            }
          } catch {
            // Ignore CSRF token fetch errors
          }
        }
      } catch (error) {
        console.error("Error initializing auth:", error);
      } finally {
        if (isMounted) {
          setLoading(false);
          setIsReady(true);
        }
      }
    };

    // Initialize first
    initializeAuth();

    // Then set up the listener for future changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, newSession) => {
        if (!isMounted) return;
        
        // Use setTimeout to avoid potential deadlocks
        setTimeout(() => {
          if (!isMounted) return;
          
          setSession(newSession);
          setUser(newSession?.user ?? null);
          setLoading(false);
          setIsReady(true);
          
          if (event === "SIGNED_OUT") {
            // Clear cookies via logout endpoint
            logoutCookie().catch(console.error);
            csrfToken = null;
            // Log auth event (fire and forget)
            void logAuthEvent("logout");
            lastActivityRef.current = Date.now();
          } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
            // Exchange token for httpOnly cookie (prevent multiple simultaneous exchanges)
            if (newSession?.access_token && !exchangeInProgress) {
              exchangeInProgress = true;
              const rememberMe = getRememberMePreference();
              exchangeTokenForCookie(
                newSession.access_token,
                newSession.refresh_token,
                rememberMe
              )
                .then((result) => {
                  if (result.success && result.csrfToken) {
                    csrfToken = result.csrfToken;
                  } else {
                    console.error("Failed to exchange token for cookie:", result.error);
                  }
                })
                .catch((error) => {
                  console.error("Error exchanging token for cookie:", error);
                })
                .finally(() => {
                  exchangeInProgress = false;
                });
            }
            lastActivityRef.current = Date.now();
          }
        }, 0);
      }
    );

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      clearInterval(interval);
      events.forEach(event => {
        document.removeEventListener(event, resetActivityTimer, true);
      });
      initializingRef.current = false;
    };
  }, []); // Empty dependency array - only run once on mount

  const signOut = async () => {
    // Log auth event (fire and forget)
    void logAuthEvent("logout");
    // Clear "remember me" preference on explicit logout
    setRememberMePreference(false);
    // Forget this account's cached goal and application year so the next person on this computer starts clean.
    clearUserDeviceKeys(user?.id);
    // Clear guest mode on logout
    setGuestModePreference(false);
    setIsGuest(false);
    // Clear cookies first
    await logoutCookie();
    csrfToken = null;
    // Then sign out from Supabase. If that fails (for example offline), clear the local session anyway.
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Sign out failed, clearing the local session:", error);
      await supabase.auth.signOut({ scope: "local" });
    }
  };

  return { user, session, loading, isReady, signOut, isGuest, enterGuestMode, exitGuestMode };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const value = useProvideAuth();
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
};

// Export function to get CSRF token (for use in API requests)
export function getCSRFToken(): string | null {
  return csrfToken;
}
