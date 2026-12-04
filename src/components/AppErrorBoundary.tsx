import React from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Last line of defence: if any page or widget throws while rendering, show a
 * friendly message with Reload / Home instead of a blank page.
 *
 * - Resets when the route changes, so navigating away recovers.
 * - After a new publish, an open tab can fail to load a page's code ("Failed to
 *   fetch dynamically imported module"). That case reloads the page once,
 *   automatically, which picks up the new version.
 */

const CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError/i;
const RELOAD_FLAG = 'unplayed_chunk_reload_at';

function reloadOnceForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_FLAG) || 0);
    if (Date.now() - last < 60_000) return false; // already tried in the last minute
    sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
  } catch {
    return false; // storage blocked: don't risk a reload loop
  }
  window.location.reload();
  return true;
}

interface BoundaryProps {
  resetKey: string;
  children: React.ReactNode;
}

interface BoundaryState {
  error: Error | null;
}

class AppErrorBoundaryInner extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[AppErrorBoundary] Unhandled render error:', error, info.componentStack);
    if (CHUNK_ERROR.test(error?.message ?? '')) reloadOnceForNewVersion();
  }

  componentDidUpdate(prevProps: BoundaryProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-black text-white">
        <div className="max-w-md w-full text-center space-y-4 border border-unplayed-mint/30 rounded-xl p-8 bg-black/60">
          <h1 className="text-2xl font-bold text-unplayed-mint">Something went wrong</h1>
          <p className="text-gray-300">
            This page hit an unexpected error. Your library and settings are safe. Reloading usually fixes it.
          </p>
          <div className="flex gap-3 justify-center pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-md bg-unplayed-mint text-black font-medium hover:opacity-90"
            >
              Reload
            </button>
            <a
              href="/v1/"
              className="px-4 py-2 rounded-md border border-unplayed-mint/40 text-unplayed-mint hover:bg-unplayed-mint/10"
            >
              Go home
            </a>
          </div>
        </div>
      </div>
    );
  }
}

/** Wraps the app; must sit inside the router. */
const AppErrorBoundary = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  return <AppErrorBoundaryInner resetKey={location.pathname}>{children}</AppErrorBoundaryInner>;
};

export default AppErrorBoundary;
