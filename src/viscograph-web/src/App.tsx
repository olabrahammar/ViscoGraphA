import { AlertTriangle, Loader2, LogOut, Network, RefreshCw } from 'lucide-react';
import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import { getAudit, getChat, getGraph, getMe } from './api/apiClient';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { SignInScreen } from './auth/SignInScreen';
import { FilterBar } from './components/FilterBar';
import { RightSidebar } from './components/RightSidebar';
import { ToastContainer } from './components/ToastContainer';
import { TopToolbar } from './components/TopToolbar';
import { GraphCanvas, type GraphCanvasHandle } from './graph/GraphCanvas';
import { connectGraphHub } from './realtime/graphHubClient';
import { performRedo, performUndo } from './store/undoManager';
import { useGraphStore } from './store/useGraphStore';

function WorkspaceShell() {
  const {
    authMode,
    isAuthenticated,
    devUserKey,
    entraAccount,
    signOut,
    getSignalRToken,
  } = useAuth();
  const setCurrentUser = useGraphStore((state) => state.setCurrentUser);
  const setGraphSnapshot = useGraphStore((state) => state.setGraphSnapshot);
  const setChatMessages = useGraphStore((state) => state.setChatMessages);
  const setAuditEvents = useGraphStore((state) => state.setAuditEvents);
  const resetSession = useGraphStore((state) => state.resetSession);

  const canvasRef = useRef<GraphCanvasHandle | null>(null);
  const getSignalRTokenRef = useRef(getSignalRToken);
  useEffect(() => {
    getSignalRTokenRef.current = getSignalRToken;
  }, [getSignalRToken]);

  const [loadedRequestKey, setLoadedRequestKey] = useState<string | null>(null);
  const [loadErrorState, setLoadErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const accountKey = devUserKey ?? entraAccount?.homeAccountId ?? '';
  const requestKey = isAuthenticated ? `${accountKey}:${reloadNonce}` : '';

  useEffect(() => {
    if (!requestKey) {
      return;
    }

    let cancelled = false;

    async function loadInitialWorkspace() {
      try {
        const [me, snapshot, messages, audit] = await Promise.all([
          getMe(),
          getGraph(),
          getChat(50),
          getAudit(50),
        ]);
        if (cancelled) {
          return;
        }
        setCurrentUser(me);
        setGraphSnapshot(snapshot);
        setChatMessages(messages);
        setAuditEvents(audit);
        setLoadErrorState(null);
        setLoadedRequestKey(requestKey);
      } catch (err) {
        if (cancelled) {
          return;
        }
        setLoadErrorState({
          key: requestKey,
          message:
            err instanceof Error
              ? err.message
              : 'Unable to load workspace graph data.',
        });
        setLoadedRequestKey(requestKey);
      }
    }

    void loadInitialWorkspace();

    return () => {
      cancelled = true;
    };
  }, [
    requestKey,
    setCurrentUser,
    setGraphSnapshot,
    setChatMessages,
    setAuditEvents,
  ]);

  const loadError =
    loadErrorState && loadErrorState.key === requestKey
      ? loadErrorState.message
      : null;
  const isLoading = Boolean(requestKey) && loadedRequestKey !== requestKey;
  const isWorkspaceReady = Boolean(requestKey) && !isLoading && !loadError;

  useEffect(() => {
    if (!isWorkspaceReady) {
      return;
    }

    const session = connectGraphHub({
      authMode,
      getSignalRToken: () => getSignalRTokenRef.current(),
    });

    return () => {
      session.dispose();
    };
  }, [isWorkspaceReady, requestKey, authMode]);

  useEffect(() => {
    if (!isWorkspaceReady) {
      return;
    }

    function handleGlobalUndoRedo(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) {
        return;
      }

      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (
          target.isContentEditable ||
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT'
        ) {
          return;
        }
      }

      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        void performUndo();
      } else if (
        (key === 'z' && event.shiftKey) ||
        (key === 'y' && !event.shiftKey)
      ) {
        event.preventDefault();
        void performRedo();
      }
    }

    window.addEventListener('keydown', handleGlobalUndoRedo);
    return () => {
      window.removeEventListener('keydown', handleGlobalUndoRedo);
    };
  }, [isWorkspaceReady]);

  const handleZoomToNode = useCallback((nodeId: string) => {
    canvasRef.current?.zoomToNode(nodeId);
  }, []);

  const handleFitAll = useCallback(() => {
    canvasRef.current?.fitAll();
  }, []);

  async function handleSignOut() {
    resetSession();
    setLoadedRequestKey(null);
    setLoadErrorState(null);
    setReloadNonce((n) => n + 1);
    await signOut();
  }

  if (!isAuthenticated) {
    return <SignInScreen />;
  }

  return (
    <div className="vg-workspace vg-canvas-bg">
      <div className="vg-top-chrome">
        <TopToolbar onZoomToNode={handleZoomToNode} onFitAll={handleFitAll} />
        <FilterBar onZoomToNode={handleZoomToNode} onFitAll={handleFitAll} />
      </div>

      <main className="vg-workspace-main">
        {isLoading ? (
          <div className="vg-workspace-state" role="status" aria-live="polite">
            <div className="vg-glass vg-state-card">
              <div className="vg-brand-mark" aria-hidden="true">
                <Network size={20} />
              </div>
              <div className="vg-state-spinner">
                <Loader2 size={18} className="vg-spin" aria-hidden="true" />
                <span>Loading ViscoGraph workspace…</span>
              </div>
              <p className="vg-state-subtext">
                Fetching organization nodes, relationships, and profile details.
              </p>
            </div>
          </div>
        ) : loadError ? (
          <div className="vg-workspace-state" role="alert">
            <div className="vg-glass vg-state-card">
              <div className="vg-state-error-icon" aria-hidden="true">
                <AlertTriangle size={20} />
              </div>
              <div className="vg-state-title">Failed to load graph</div>
              <p className="vg-state-subtext">{loadError}</p>
              <div className="vg-state-actions">
                <button
                  type="button"
                  className="vg-btn-primary"
                  onClick={() => setReloadNonce((n) => n + 1)}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  className="vg-btn-secondary"
                  onClick={() => void handleSignOut()}
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            <GraphCanvas ref={canvasRef} />
            <RightSidebar onZoomToNode={handleZoomToNode} />
          </>
        )}
      </main>
      <ToastContainer />
    </div>
  );
}

interface ErrorBoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ViscoGraph render error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="vg-signin-shell vg-canvas-bg">
          <div className="vg-glass vg-state-card" role="alert">
            <div className="vg-state-error-icon" aria-hidden="true">
              <AlertTriangle size={20} />
            </div>
            <div className="vg-state-title">Something went wrong</div>
            <p className="vg-state-subtext">{this.state.error.message}</p>
            <div className="vg-state-actions">
              <button
                type="button"
                className="vg-btn-primary"
                onClick={() => window.location.reload()}
              >
                <RefreshCw size={14} aria-hidden="true" />
                <span>Reload page</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <WorkspaceShell />
      </AuthProvider>
    </AppErrorBoundary>
  );
}

export default App;
