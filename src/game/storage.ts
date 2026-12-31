export const SafeStorage = {
  get(key: string, fallback = ''): string {
    try {
      const val = window.localStorage.getItem(key);
      return val === null ? fallback : val;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: string | number): void {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
  },
};
