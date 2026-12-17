import { FORMAT, validateState } from './storage.mjs?v=mix-names-1';

export function sharedProfileRepository(endpoint) {
  if (!endpoint) return null;
  const cacheKey = `${FORMAT}:shared-profile:${endpoint}`;

  async function request(options) {
    const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(8000), ...options });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  }

  return {
    readCached() {
      try {
        const raw = localStorage.getItem(cacheKey);
        return raw === null ? null : validateState(JSON.parse(raw));
      } catch {
        return null;
      }
    },
    cache(state) {
      try {
        const raw = JSON.stringify(state);
        if (localStorage.getItem(cacheKey) !== raw) localStorage.setItem(cacheKey, raw);
      } catch {
        // Хранилище браузера может быть недоступно или переполнено.
      }
    },
    async read() {
      const response = await request();
      return validateState(await response.json());
    },
    async write(state) {
      await request({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) });
    },
  };
}
