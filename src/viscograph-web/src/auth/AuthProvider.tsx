import {
  InteractionRequiredAuthError,
  PublicClientApplication,
  type AccountInfo,
} from '@azure/msal-browser';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { setApiAuthHeadersProvider } from '../api/apiClient';

export type AuthMode = 'DevMock' | 'EntraId';

export const DEV_USER_STORAGE_KEY = 'viscograph.devUser';

export interface AuthContextValue {
  authMode: AuthMode;
  isAuthenticated: boolean;
  isInitializing: boolean;
  devUserKey: string | null;
  entraAccount: AccountInfo | null;
  authError: string | null;
  signInDev: (userKey: string) => void;
  signInEntra: () => Promise<void>;
  signOut: () => Promise<void>;
  getAuthHeaders: () => Promise<Record<string, string>>;
  /**
   * Returns the credential for SignalR connections:
   * - In `EntraId` mode: a Bearer access token for `?access_token=...`
   * - In `DevMock` mode: the dev user key for `?dev_user=...`
   */
  getSignalRToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolveAuthMode(): AuthMode {
  const raw = (import.meta.env.VITE_AUTH_MODE as string | undefined)?.trim();
  return raw?.toLowerCase() === 'entraid' ? 'EntraId' : 'DevMock';
}

const AUTH_MODE: AuthMode = resolveAuthMode();

function readEntraConfig() {
  const clientId = (import.meta.env.VITE_ENTRA_CLIENT_ID as string | undefined)?.trim() ?? '';
  const tenantId = (import.meta.env.VITE_ENTRA_TENANT_ID as string | undefined)?.trim() ?? '';
  const apiScope = (import.meta.env.VITE_ENTRA_API_SCOPE as string | undefined)?.trim() ?? '';
  return { clientId, tenantId, apiScope };
}

function readStoredDevUser(): string | null {
  try {
    const stored = window.sessionStorage.getItem(DEV_USER_STORAGE_KEY)?.trim();
    return stored ? stored : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [devUserKey, setDevUserKey] = useState<string | null>(() =>
    AUTH_MODE === 'DevMock' ? readStoredDevUser() : null,
  );
  const [entraAccount, setEntraAccount] = useState<AccountInfo | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(AUTH_MODE === 'EntraId');
  const [authError, setAuthError] = useState<string | null>(null);

  const pcaRef = useRef<PublicClientApplication | null>(null);
  const entraConfig = useMemo(() => readEntraConfig(), []);

  useEffect(() => {
    if (AUTH_MODE !== 'EntraId') {
      return;
    }

    let cancelled = false;

    async function initMsal() {
      if (!entraConfig.clientId || !entraConfig.apiScope) {
        if (!cancelled) {
          setAuthError(
            'EntraId mode requires VITE_ENTRA_CLIENT_ID and VITE_ENTRA_API_SCOPE environment variables.',
          );
          setIsInitializing(false);
        }
        return;
      }

      try {
        const pca = new PublicClientApplication({
          auth: {
            clientId: entraConfig.clientId,
            authority: `https://login.microsoftonline.com/${entraConfig.tenantId || 'organizations'}`,
            redirectUri: window.location.origin,
          },
          cache: {
            cacheLocation: 'sessionStorage',
          },
        });

        await pca.initialize();
        const redirectResult = await pca.handleRedirectPromise();

        if (cancelled) {
          return;
        }

        pcaRef.current = pca;
        const account = redirectResult?.account ?? pca.getAllAccounts()[0] ?? null;
        if (account) {
          pca.setActiveAccount(account);
        }
        setEntraAccount(account);
        setAuthError(null);
      } catch (err) {
        if (!cancelled) {
          setAuthError(
            err instanceof Error ? err.message : 'Failed to initialize Microsoft Entra ID sign-in.',
          );
        }
      } finally {
        if (!cancelled) {
          setIsInitializing(false);
        }
      }
    }

    void initMsal();

    return () => {
      cancelled = true;
    };
  }, [entraConfig]);

  const signInDev = useCallback((userKey: string) => {
    const trimmed = userKey.trim();
    if (!trimmed) {
      return;
    }
    try {
      window.sessionStorage.setItem(DEV_USER_STORAGE_KEY, trimmed);
    } catch {
      // Ignore storage failures in restricted contexts; in-memory state still works.
    }
    setAuthError(null);
    setDevUserKey(trimmed);
  }, []);

  const signInEntra = useCallback(async () => {
    const pca = pcaRef.current;
    if (!pca) {
      setAuthError('Microsoft Entra ID client is not initialized.');
      return;
    }

    try {
      setAuthError(null);
      const result = await pca.loginPopup({
        scopes: [entraConfig.apiScope],
      });
      if (result.account) {
        pca.setActiveAccount(result.account);
        setEntraAccount(result.account);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Entra ID sign-in failed.');
      throw err;
    }
  }, [entraConfig.apiScope]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    if (AUTH_MODE === 'DevMock') {
      try {
        window.sessionStorage.removeItem(DEV_USER_STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
      setDevUserKey(null);
      return;
    }

    const pca = pcaRef.current;
    const account = entraAccount ?? pca?.getActiveAccount() ?? pca?.getAllAccounts()[0] ?? null;
    setEntraAccount(null);
    if (pca && account) {
      await pca.logoutPopup({ account });
    }
  }, [entraAccount]);

  const acquireEntraToken = useCallback(async (): Promise<string | null> => {
    const pca = pcaRef.current;
    if (!pca || !entraConfig.apiScope) {
      return null;
    }

    const account = entraAccount ?? pca.getActiveAccount() ?? pca.getAllAccounts()[0] ?? null;
    if (!account) {
      return null;
    }

    const request = {
      scopes: [entraConfig.apiScope],
      account,
    };

    try {
      const result = await pca.acquireTokenSilent(request);
      return result.accessToken;
    } catch (err) {
      if (err instanceof InteractionRequiredAuthError) {
        const interactiveResult = await pca.acquireTokenPopup(request);
        if (interactiveResult.account) {
          pca.setActiveAccount(interactiveResult.account);
          setEntraAccount(interactiveResult.account);
        }
        return interactiveResult.accessToken;
      }
      throw err;
    }
  }, [entraAccount, entraConfig.apiScope]);

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    if (AUTH_MODE === 'DevMock') {
      if (!devUserKey) {
        throw new Error('No DevMock user is currently signed in.');
      }
      return {
        'X-Dev-User': devUserKey,
      };
    }

    const token = await acquireEntraToken();
    if (!token) {
      throw new Error('No Entra ID access token is available.');
    }
    return {
      Authorization: `Bearer ${token}`,
    };
  }, [acquireEntraToken, devUserKey]);

  const getSignalRToken = useCallback(async (): Promise<string | null> => {
    if (AUTH_MODE === 'DevMock') {
      return devUserKey;
    }
    return acquireEntraToken();
  }, [acquireEntraToken, devUserKey]);

  const getAuthHeadersRef = useRef(getAuthHeaders);

  useLayoutEffect(() => {
    getAuthHeadersRef.current = getAuthHeaders;
    setApiAuthHeadersProvider(() => getAuthHeadersRef.current());
  }, [getAuthHeaders]);

  const isAuthenticated = AUTH_MODE === 'DevMock' ? devUserKey !== null : entraAccount !== null;

  const value = useMemo<AuthContextValue>(
    () => ({
      authMode: AUTH_MODE,
      isAuthenticated,
      isInitializing,
      devUserKey,
      entraAccount,
      authError,
      signInDev,
      signInEntra,
      signOut,
      getAuthHeaders,
      getSignalRToken,
    }),
    [
      isAuthenticated,
      isInitializing,
      devUserKey,
      entraAccount,
      authError,
      signInDev,
      signInEntra,
      signOut,
      getAuthHeaders,
      getSignalRToken,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}
