/**
 * index.html carries a copy of the front page's hero (#front-shell) and puts it on screen before any code
 * has arrived, when the address is "/" and nobody is signed in on this browser. It sets __frontShell when it
 * does, so the app goes straight to the real front page instead of covering the copy with "Opening up…".
 */
declare global {
  interface Window {
    __frontShell?: DocumentFragment;
  }
}

export const frontShellShown = (): boolean => typeof window !== 'undefined' && !!window.__frontShell;
