import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sharedProfileRepository } from '../public/assets/shared-profile.mjs';
import { initialState } from '../public/assets/storage.mjs';

const endpoint = 'https://example.test/api/profile';

test('Общий профиль читает серверные данные и отправляет изменённый профиль без учётных данных', async (t) => {
  const saved = initialState();
  saved.collection[0].packs = 3;
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => options.method === 'PUT'
    ? new Response(null, { status: 204 })
    : Response.json(saved));

  const repository = sharedProfileRepository(endpoint);
  const state = await repository.read();
  assert.equal(state.collection[0].packs, 3);
  state.collection[0].packs = 2;
  await repository.write(state);

  const [read, write] = fetch.mock.calls.map(({ arguments: args }) => args);
  assert.equal(read[0], endpoint);
  assert.equal(write[0], endpoint);
  assert.equal(read[1].cache, 'no-store');
  assert.deepEqual(write[1].headers, { 'Content-Type': 'application/json' });
  assert.equal(JSON.parse(write[1].body).collection[0].packs, 2);
});

test('Ошибки общего профиля отличимы от пустого профиля', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  assert.equal(sharedProfileRepository(''), null);
  const repository = sharedProfileRepository(endpoint);
  await assert.rejects(repository.read(), /503/);
  await assert.rejects(repository.write(initialState()), /503/);
});
