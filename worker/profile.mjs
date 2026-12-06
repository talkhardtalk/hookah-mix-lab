import { DurableObject } from 'cloudflare:workers';
import { initialState, validateState } from '../public/assets/storage.mjs';

const MAX_BYTES = 5 * 1024 * 1024;

async function readProfile(request) {
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const chunks = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(decoder.decode(value, { stream: true }));
  }
  chunks.push(decoder.decode());
  return JSON.stringify(validateState(JSON.parse(chunks.join(''))));
}

export class SharedProfile extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
  }

  async fetch(request) {
    if (request.method === 'GET') {
      const saved = this.sql.exec('SELECT data FROM profile WHERE id = 1').toArray()[0]?.data;
      return new Response(saved ?? JSON.stringify(initialState()), { headers: { 'Content-Type': 'application/json' } });
    }

    if (!request.body || request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
      return new Response(null, { status: 415 });
    }
    if (Number(request.headers.get('Content-Length')) > MAX_BYTES) return new Response(null, { status: 413 });

    let data;
    try { data = await readProfile(request); }
    catch { return new Response(null, { status: 400 }); }
    if (data === null) return new Response(null, { status: 413 });
    this.sql.exec('INSERT OR REPLACE INTO profile (id, data) VALUES (1, ?)', data);
    return new Response(null, { status: 204 });
  }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/profile') return new Response(null, { status: 404 });
    const origin = request.headers.get('Origin');
    if (origin && origin !== env.SITE_ORIGIN) return new Response(null, { status: 403 });
    const headers = {
      'Access-Control-Allow-Origin': env.SITE_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers, status: 204 });
    if (!['GET', 'PUT'].includes(request.method)) return new Response(null, { headers, status: 405 });
    const response = await env.SHARED_PROFILE.getByName('site').fetch(request);
    const result = new Response(response.body, response);
    for (const [key, value] of Object.entries(headers)) result.headers.set(key, value);
    return result;
  },
};
