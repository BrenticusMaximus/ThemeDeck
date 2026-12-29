const LAST_DIRECTORY_KEY = "themedeck:lastLocalMusicDirectory";

/** Preference failures must never prevent local file selection. */
export const readLastMusicDirectory = (fallback?: string): string | undefined => {
  try {
    return window.localStorage.getItem(LAST_DIRECTORY_KEY) || fallback;
  } catch {
    return fallback;
  }
};

/** Save the resolved directory returned by the backend, not an unverified input. */
export const rememberMusicDirectory = (path: string): void => {
  if (!path) return;
  try {
    window.localStorage.setItem(LAST_DIRECTORY_KEY, path);
  } catch {
    // Storage may be unavailable or full; browsing remains usable.
  }
};
