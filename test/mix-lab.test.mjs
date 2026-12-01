import assert from 'node:assert/strict';
import { test } from 'node:test';
import { catalog, metrics, profiles } from '../public/assets/catalog.mjs';
import { byId, hasStock, isAvailable, learn, mixDetails, personalization, recommendations, signature, snapshot } from '../public/assets/engine.mjs';
import { recipes } from '../public/assets/recipes.mjs';
import { suggestFlavorProfile } from '../public/assets/flavor-profile.mjs';
import { decodeBackup, encodeBackup, initialState } from '../public/assets/storage.mjs';

const stock = byId(catalog);

function altaiInventory() {
  const additions = [
    ['taiga-tea', 'Таёжный чай', 'тёмный чай с лесными травами', ['herbal'], [2.2, .6, 2.6, 3.8], 65],
    ['pineapple-mango', 'Pineapple Mango', 'ананас и спелое манго', ['fruit'], [4.1, 2.6, 2.4, 3.7], 75],
    ['garnet-grape', 'Garnet Grape', 'гранат и тёмный виноград', ['fruit', 'berry'], [3.7, 3.6, 2, 4], 70],
    ['alpine-meadow', 'Альпийский луг', 'луговые травы', ['herbal', 'floral'], [1.8, .7, 3.5, 3.4], 35],
    ['altai-cooling', 'Mix Cooling', 'чистое охлаждение', ['cold'], [.2, .2, 5, 4.3], 15],
  ].map(([id, name, note, tags, values, cap]) => ({
    id, name, note, tags, axes: Object.fromEntries(Object.keys(metrics).map((key, i) => [key, values[i]])),
    cap, brand: '', packs: 1, inStock: true, rating: 0,
  }));
  return [...additions, ...['kiwi', 'pear', 'catmint'].map((id) => stock.get(id))];
}

test('Профиль нового вкуса определяется по названию и описанию', () => {
  const lime = suggestFlavorProfile('Лайм', 'Кислый лайм с мятой');
  assert.deepEqual(lime.tags, ['citrus', 'cold']);
  assert.equal(lime.axes.acid, 4.2);
  assert.equal(lime.cap, 50);
  const lemonade = suggestFlavorProfile('Лимонад', 'Ягодный лимонад');
  assert.deepEqual(lemonade.tags, ['soda', 'berry']);
  assert.ok(lemonade.recognized);
  const candy = suggestFlavorProfile('Кислые леденцы', '');
  assert.deepEqual(candy.tags, ['candy']);
  assert.equal(candy.axes.acid, 4.2);
  const unknown = suggestFlavorProfile('Формула X', '');
  assert.ok(!unknown.recognized);
  assert.ok(Object.values(unknown.axes).every((value) => value === 2.5));
});

test('Новый вкус с предложенным профилем участвует в генерации до окончания упаковки', () => {
  const name = 'Манго с лаймом';
  const note = 'Сладкое манго';
  const { tags, axes, cap } = suggestFlavorProfile(name, note);
  const item = { id: 'new-mango', name, note, brand: '', tags, axes, cap, packs: 1, inStock: true, rating: 0 };
  const options = { items: [...catalog, item], pinned: [item.id], onlyNew: true };
  const generated = recommendations(options);
  assert.equal(generated.length, 8);
  assert.ok(generated.every((recipe) => recipe.source === 'generated' && recipe.parts.some((part) => part.id === item.id)));
  assert.deepEqual(recommendations({ ...options, items: [...catalog, { ...item, packs: 0 }] }), []);
});

test('47 вкусов, 51 упаковка и четыре позиции по две упаковки', () => {
  assert.equal(stock.size, 47);
  assert.equal(catalog.reduce((sum, item) => sum + item.packs, 0), 51);
  assert.deepEqual(catalog.filter((item) => item.packs === 2).map((item) => item.id), ['meadow', 'cookie', 'caramel', 'marmelade']);
  assert.ok(catalog.every(isAvailable));
});

test('200 разных формул, все вкусы задействованы, по 40 рецептов на профиль', () => {
  assert.equal(recipes.length, 200);
  assert.equal(new Set(recipes.map((recipe) => signature(recipe.parts, false))).size, 200);
  assert.equal(new Set(recipes.flatMap((recipe) => recipe.parts.map((part) => part.id))).size, 47);
  for (const profile of Object.keys(profiles)) assert.equal(recipes.filter((recipe) => recipe.profile === profile).length, 40);
  for (const recipe of recipes) {
    assert.equal(recipe.source, 'library');
    assert.ok(recipe.reasoning.length > 25);
    assert.equal(recipe.parts.reduce((sum, part) => sum + part.percent, 0), 100);
    for (const part of recipe.parts) assert.ok(part.percent > 0 && part.percent <= stock.get(part.id).cap, `${recipe.name}: ${part.id}`);
    const { axes, text } = mixDetails(recipe, stock);
    assert.ok(text.length > 20);
    for (const key of Object.keys(metrics)) assert.ok(axes[key] >= 0 && axes[key] <= 5);
  }
});

test('Фруктовый профиль показывает все 40 доступных рецептов порциями без повторов', () => {
  const seen = [];
  const options = { items: catalog, profile: 'fruit', limit: 7, seen };
  let batch;
  do {
    batch = recommendations(options);
    seen.push(...batch.slice(0, 6));
  } while (batch.length > 6);
  assert.equal(seen.length, 40);
  assert.equal(new Set(seen.map((recipe) => recipe.id)).size, 40);
  assert.ok(seen.every((recipe) => recipe.profile === 'fruit'));
  assert.deepEqual(recommendations(options), []);
});

test('Для каждого одиночного вкуса есть восемь различных предложений', () => {
  for (const { id } of catalog) {
    const list = recommendations({ items: catalog, pinned: [id] });
    assert.equal(list.length, 8, id);
    assert.ok(list.every((recipe) => recipe.parts.some((part) => part.id === id)));
    assert.equal(new Set(list.map((recipe) => signature(recipe.parts, false))).size, 8);
  }
});

test('Два закреплённых вкуса, выбранный профиль и генерация нового', () => {
  const options = { items: catalog, pinned: ['alova', 'pear'], profile: 'fresh', onlyNew: true };
  const list = recommendations(options);
  const next = recommendations({ ...options, seen: list });
  assert.ok(list.length >= 5 && list.length <= 10);
  assert.ok(next.length > 0);
  const combined = [...list, ...next];
  assert.equal(new Set(combined.map((recipe) => signature(recipe.parts, false))).size, combined.length);
  for (const recipe of combined) {
    assert.equal(recipe.profile, 'fresh');
    assert.equal(recipe.source, 'generated');
    assert.ok(['alova', 'pear'].every((id) => recipe.parts.some((part) => part.id === id)));
    assert.ok(!recipes.some((saved) => signature(saved.parts) === signature(recipe.parts)));
  }
});

function generatedMix(profile, ids) {
  const key = [...ids].sort().join('+');
  const ideas = recommendations({ items: catalog, profile, pinned: ids.slice(0, 2), onlyNew: true, limit: 60 });
  const idea = ideas.find(({ parts }) => signature(parts, false) === key);
  assert.ok(idea, key);
  return idea;
}

test('Простые и многослойные идеи получают заголовки по вкусу', () => {
  const lemonade = generatedMix('berry', ['blackberry', 'baikal', 'mint']);
  const tea = generatedMix('unusual', ['blackberry', 'oolong', 'meadow', 'pear']);
  assert.equal(lemonade.name, 'Ежевично-травяной лимонад с мятой');
  assert.equal(tea.name, 'Лесной фруктовый чай');
});

test('Прежние заголовки обновляются в избранном и журнале с сохранением состава и оценки', () => {
  const state = initialState();
  const lemonade = snapshot(generatedMix('berry', ['blackberry', 'baikal', 'mint']), stock);
  const tea = snapshot(generatedMix('unusual', ['blackberry', 'oolong', 'meadow', 'pear']), stock);
  const custom = { ...lemonade, id: 'my-lemonade', name: 'Авторский + вариант', source: 'custom' };
  state.favorites = [
    { ...lemonade, name: 'Ежевичный лимонад (Dark) + Baikal Loved' },
    { ...tea, name: `${tea.name} · ${stock.get(tea.parts[0].id).name}` },
  ];
  state.reviews = [{ id: 'review-old', recipe: state.favorites[1], rating: 4, date: '2026-12-01T10:00:00.000Z' }];
  state.custom = [custom];
  state.collection = state.collection.filter(({ id }) => id !== 'blackberry');

  const restored = decodeBackup(encodeBackup(state));
  assert.deepEqual(restored.favorites.map(({ id, name, parts }) => ({ id, name, parts })),
    [lemonade, tea].map(({ id, name, parts }) => ({ id, name, parts })));
  assert.equal(restored.reviews[0].recipe.name, tea.name);
  assert.equal(restored.reviews[0].rating, 4);
  assert.equal(restored.custom[0].name, custom.name);
});

test('Генератор отклоняет вкусы без подходящей пары и два резких кислых вкуса', () => {
  const options = { items: catalog, onlyNew: true };
  assert.deepEqual(recommendations({ ...options, pinned: ['cookie', 'lemongrass'] }), []);
  assert.deepEqual(recommendations({ ...options, pinned: ['goose', 'cranberry'], profile: 'berry' }), []);
  assert.deepEqual(recommendations({ ...options, pinned: ['cookie', 'blackberry'], profile: 'dessert' }), []);
  const desserts = recommendations({ ...options, pinned: ['cookie', 'cedar'], profile: 'dessert' });
  assert.ok(desserts.some((recipe) => recipe.parts.length === 2));
  for (const recipe of desserts) {
    assert.ok(!recipe.parts.some(({ id }) => ['blackberry', 'aloe-straw', 'lemongrass'].includes(id)));
    for (const { id, percent } of recipe.parts) {
      assert.ok(recipe.reasoning.includes(`${stock.get(id).name} (${percent}%)`));
    }
  }
});

test('Мощные вкусы используются в подходящей роли с ограниченной долей', () => {
  for (const [id, max, roles] of [
    ['ice', 5, ['Акцент', 'Чистое охлаждение']], ['mint', 10, ['Акцент', 'Мятно-травяная нота']], ['lemongrass', 12, ['Акцент']],
  ]) {
    const recipes = recommendations({ items: catalog, pinned: [id], onlyNew: true, profile: 'fresh' });
    assert.ok(recipes.length > 0, id);
    for (const recipe of recipes) {
      const part = recipe.parts.find((part) => part.id === id);
      assert.ok(part.percent <= max);
      assert.equal(recipe.parts.reduce((sum, part) => sum + part.percent, 0), 100);
      assert.ok(roles.some((role) => recipe.reasoning.includes(`${role} — ${stock.get(id).name} (${part.percent}%)`)));
    }
  }
});

test('Алтайский набор допускает все десять замыслов с четырьмя, пятью и шестью вкусовыми ролями', () => {
  const items = altaiInventory();
  const cases = [
    ['fruit', 'pineapple-mango', ['pineapple-mango', 'kiwi', 'pear']],
    ['unusual', 'taiga-tea', ['taiga-tea', 'garnet-grape', 'pear', 'catmint']],
    ['fresh', 'kiwi', ['kiwi', 'alpine-meadow', 'pear', 'catmint']],
    ['fruit', 'pineapple-mango', ['garnet-grape', 'pineapple-mango', 'kiwi']],
    ['unusual', 'taiga-tea', ['taiga-tea', 'alpine-meadow', 'pear', 'catmint']],
    ['fresh', 'taiga-tea', ['taiga-tea', 'pineapple-mango', 'pear', 'kiwi']],
    ['berry', 'garnet-grape', ['garnet-grape', 'pear', 'catmint']],
    ['unusual', 'taiga-tea', ['garnet-grape', 'taiga-tea', 'alpine-meadow', 'pear', 'catmint']],
    ['fresh', 'kiwi', ['kiwi', 'pear', 'catmint', 'pineapple-mango']],
    ['fresh', 'kiwi', ['pineapple-mango', 'kiwi', 'alpine-meadow', 'pear', 'catmint']],
  ];
  for (const [profile, pinned, ids] of cases) {
    const key = [...ids, 'altai-cooling'].sort().join('+');
    const ideas = recommendations({ items, profile, pinned: [pinned, 'altai-cooling'], onlyNew: true, limit: 50 });
    const idea = ideas.find((recipe) => recipe.parts.map(({ id }) => id).sort().join('+') === key);
    assert.ok(idea, `Не найден сценарий ${key}`);
    const mint = idea.parts.find(({ id }) => id === 'catmint');
    const cooling = idea.parts.find(({ id }) => id === 'altai-cooling');
    assert.equal(cooling.percent, mint ? 5 : 10);
    assert.match(idea.reasoning, /Чистое охлаждение — Mix Cooling/);
    if (mint) assert.match(idea.reasoning, /Мятно-травяная нота — Catmint/);
    if (profile === 'berry') assert.ok(mint.percent >= 15);
    assert.equal(idea.parts.reduce((sum, { percent }) => sum + percent, 0), 100);
    assert.ok(idea.parts.every(({ id, percent }) => percent <= items.find((item) => item.id === id).cap));
  }
});

test('Рецепт на шесть вкусов с длинными ID проходит экспорт и импорт', () => {
  const state = initialState();
  state.collection = altaiInventory().map((item, index) => ({ ...item, id: String(index).padEnd(60, 'x') }));
  const ideas = recommendations({ items: state.collection, profile: 'unusual', pinned: [state.collection[4].id], onlyNew: true, limit: 50 });
  const six = ideas.find((recipe) => recipe.parts.length === 6);
  assert.ok(six?.id.length > 360);
  state.favorites = [snapshot(six, byId(state.collection))];
  assert.deepEqual(decodeBackup(encodeBackup(state)).favorites[0].parts, six.parts);
});

test('Отсутствие, ноль упаковок и удалённый вкус исключают неподходящие формулы', () => {
  const changed = catalog.filter((item) => item.id !== 'pear').map((item) => item.id === 'lemon' ? { ...item, packs: 0 }
    : item.id === 'mint' ? { ...item, inStock: false } : item);
  assert.equal(recommendations({ items: changed, pinned: ['lemon'] }).length, 0);
  assert.equal(recommendations({ items: changed, pinned: ['pear'] }).length, 0);
  assert.ok(recommendations({ items: changed, pinned: ['alova'] }).every((recipe) => hasStock(recipe.parts, byId(changed))));
  assert.equal(recommendations({ items: changed, pinned: ['alova'], profile: 'fruit', random: true }).length, 1);
});

test('Следующий случайный микс учитывает фильтры и исключает показанный состав', () => {
  const options = { items: catalog, pinned: ['alova', 'pear'], profile: 'fresh', onlyNew: true, random: true };
  const first = recommendations(options);
  const next = recommendations({ ...options, seen: first });
  assert.equal(first.length, 1);
  assert.equal(next.length, 1);
  assert.notEqual(signature(first[0].parts, false), signature(next[0].parts, false));
  assert.equal(next[0].profile, 'fresh');
  assert.equal(next[0].source, 'generated');
  assert.ok(options.pinned.every((id) => next[0].parts.some((part) => part.id === id)));

  const single = { items: catalog.filter((item) => ['kiwi', 'pear'].includes(item.id)), profile: 'fruit', random: true };
  const shown = recommendations(single);
  assert.equal(shown.length, 1);
  assert.deepEqual(recommendations({ ...single, seen: shown }), []);
});

test('Одна оценка меняет сигнал ограниченно, повторения усиливают его', () => {
  const recipe = snapshot(recipes[0], stock);
  const feedback = { recipe, rating: 5 };
  assert.equal(personalization(recipe, learn([], stock), stock), 0);
  const first = personalization(recipe, learn([feedback], stock), stock);
  const repeated = personalization(recipe, learn(Array(8).fill(feedback), stock), stock);
  assert.ok(first > 0 && first < 1);
  assert.ok(repeated > first * 2);
  const close = { ...recipe, parts: recipe.parts.map((part, index) => ({ ...part, percent: part.percent + [5, -5, 0][index] })) };
  assert.ok(personalization(close, learn([feedback], stock), stock) > 0);
});

test('Резервная копия сохраняет оценки и снимки удалённых ингредиентов', () => {
  const state = initialState();
  const recipe = snapshot(recipes[0], stock);
  const review = { id: 'review-1', recipe, rating: 4, date: '2026-11-26T12:00:00.000Z' };
  state.collection = state.collection.filter((item) => item.id !== 'yuzu');
  state.favorites = [recipe];
  state.reviews = [review];
  const restored = decodeBackup(encodeBackup(state));
  assert.deepEqual(restored, state);
  assert.equal(mixDetails(restored.reviews[0].recipe, byId(restored.collection)).ingredients.at(-1).name, 'Yuzu');
});

test('Копия версии 1 убирает веса, сохраняет прежние отзывы и отмечает закончившиеся вкусы', () => {
  const data = initialState();
  data.settings.total = 18;
  data.collection[0].grams = 0;
  data.collection[1].grams = 15.5;
  const recipe = snapshot(recipes[0], stock);
  data.reviews = [{ id: 'review-1', recipe, rating: 4, repeat: 'yes', date: '2026-11-26T12:00:00.000Z', total: 18.1,
    positive: ['balanced'], negative: ['sweet'], liked: ['alova'], disliked: ['yuzu'], comment: 'Сменить акцент.' }];
  const restored = decodeBackup(JSON.stringify({ format: 'hookah-mix-lab', version: 1, data }));
  assert.equal(restored.settings.total, undefined);
  assert.ok(restored.collection.every((item) => !Object.hasOwn(item, 'grams')));
  assert.ok(!isAvailable(restored.collection[0]) && isAvailable(restored.collection[1]));
  assert.equal(restored.reviews[0].total, undefined);
  assert.equal(restored.reviews[0].comment, 'Сменить акцент.');
  assert.deepEqual(restored.reviews[0].liked, ['alova']);
  assert.deepEqual(decodeBackup(encodeBackup(restored)), restored);
});

test('Повреждённый, посторонний или некорректный импорт отклоняется', () => {
  assert.throws(() => decodeBackup('nope'), /JSON/);
  assert.throws(() => decodeBackup('{"format":"hookah-mix-lab","version":4}'), /версии 1, 2 или 3/);
  const state = initialState();
  state.collection.push(state.collection[0]);
  assert.throws(() => decodeBackup(encodeBackup(state)), /повторяющийся/);
});

test('Копия версии 2 сохраняет настройки подбора при удалении флага стартового окна', () => {
  const expected = initialState();
  expected.settings = { profile: 'fruit', pinned: ['alova'], onlyNew: true };
  const data = { ...expected, settings: { ...expected.settings, adult: false } };
  const restored = decodeBackup(JSON.stringify({ format: 'hookah-mix-lab', version: 2, data }));
  assert.deepEqual(restored, expected);
  assert.equal(JSON.parse(encodeBackup(restored)).version, 3);
});
