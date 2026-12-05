import { AlertTriangle, Loader2, LogOut, Network, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getGraph, getMe } from './api/apiClient';
import { AuthProvider, useAuth } from './auth/AuthProvider';
import { SignInScreen } from './auth/SignInScreen';
import { FilterBar } from './components/FilterBar';
import { ToastContainer } from './components/ToastContainer';
import { TopToolbar } from './components/TopToolbar';
import { GraphCanvas, type GraphCanvasHandle } from './graph/GraphCanvas';
import { useGraphStore } from './store/useGraphStore';

function WorkspaceShell() {
  const { isAuthenticated, devUserKey, entraAccount, signOut } = useAuth();
  const setCurrentUser = useGraphStore((state) => state.setCurrentUser);
  const setGraphSnapshot = useGraphStore((state) => state.setGraphSnapshot);
  const resetSession = useGraphStore((state) => state.resetSession);

  const canvasRef = useRef<GraphCanvasHandle | null>(null);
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
        const [me, snapshot] = await Promise.all([getMe(), getGraph()]);
        if (cancelled) {
          return;
        }
        setCurrentUser(me);
        setGraphSnapshot(snapshot);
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
  }, [requestKey, setCurrentUser, setGraphSnapshot]);

  const loadError =
    loadErrorState && loadErrorState.key === requestKey
      ? loadErrorState.message
      : null;
  const isLoading = Boolean(requestKey) && loadedRequestKey !== requestKey;

  const handleZoomToNode = useCallback((nodeId: string) => {
    canvasRef.current?.zoomToNode(nodeId);
  }, []);

  const handleFitAll = useCallback(() => {
    canvasRef.current?.fitAll();
  }, []);

  async function handleSignOut() {
    resetSession();
    await signOut();
  }

  if (!isAuthenticated) {
    return <SignInScreen />;
  }

  return (
    <div className="vg-workspace vg-canvas-bg">
      <div className="vg-top-chrome">
        <TopToolbar onZoomToNode={handleZoomToNode} onFitAll={handleFitAll} />
        <FilterBar />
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
          <GraphCanvas ref={canvasRef} />
        )}
      </main>
      <ToastContainer />
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <WorkspaceShell />
    </AuthProvider>
  );
}

export default App;
