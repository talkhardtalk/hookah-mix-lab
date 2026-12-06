import { validateState } from './storage.mjs?v=mix-names-1';

export function sharedProfileRepository(endpoint) {
  if (!endpoint) return null;

  async function request(options) {
    const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(8000), ...options });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  }

  return {
    async read() {
      const response = await request();
      return validateState(await response.json());
    },
    async write(state) {
      await request({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(state) });
    },
  };
}
