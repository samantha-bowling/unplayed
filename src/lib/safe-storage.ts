/**
 * localStorage that never throws. Some browsers block site storage entirely
 * (Chrome "Don't allow sites to save data", strict privacy modes, some in-app
 * webviews); there, even reading `window.localStorage` throws, which used to
 * blank the whole site. Reads return null and writes are skipped instead.
 */
export const safeStorage = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* blocked or full: the setting just isn't remembered */
    }
  },
  remove(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* blocked: nothing to remove */
    }
  },
};
