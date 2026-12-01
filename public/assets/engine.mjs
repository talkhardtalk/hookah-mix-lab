import { catalog, families, metrics } from './catalog.mjs';
import { recipes } from './recipes.mjs';
import { accentRules, pairingRules } from './mix-rules.mjs?v=mix-scenarios-1';
import { isAromaticMint, isCoolingBooster, scenarioIdeas, scenarioRoleLabel } from './mix-scenarios.mjs?v=mix-scenarios-1';

export const feedbackTags = {
  balanced: 'Сбалансированный', vivid: 'Яркий вкус', aroma: 'Удачное сочетание', aftertaste: 'Хорошее послевкусие',
  sweet: 'Слишком сладкий', acid: 'Слишком кислый', fresh: 'Слишком холодный',
  cloying: 'Приторный', body: 'Слишком насыщенный', flat: 'Слабый вкус', conflict: 'Компоненты спорят',
};

const positive = new Set(['balanced', 'vivid', 'aroma', 'aftertaste']);
const metricKeys = Object.keys(metrics);
const catalogById = byId(catalog);

export function byId(items) {
  return new Map(items.map((item) => [item.id, item]));
}

export function isAvailable(item) {
  return Boolean(item?.inStock && item.packs > 0);
}

export function signature(parts, includeRatio = true) {
  return [...parts].sort((a, b) => a.id.localeCompare(b.id))
    .map(({ id, percent }) => includeRatio ? `${id}:${percent}` : id).join('+');
}

export function hasStock(parts, stock) {
  return parts.every(({ id }) => isAvailable(stock.get(id)));
}

export function coupleKey(a, b) {
  return [a, b].sort().join('+');
}

export function mixDetails(recipe, stock) {
  const snapshots = byId(recipe.items ?? []);
  const ingredients = recipe.parts.map(({ id, percent, role }) => ({
    ...(snapshots.get(id) ?? stock.get(id) ?? catalogById.get(id)), id, percent, role,
  })).sort((a, b) => b.percent - a.percent);
  const axes = Object.fromEntries(metricKeys.map((key) => {
    let value = ingredients.reduce((sum, item) => sum + (item.axes?.[key] ?? 2.5) * item.percent / 100, 0);
    if (key === 'fresh') {
      const cooling = ingredients.reduce((sum, item) => sum + (isCoolingBooster(item) ? item.percent / 6 : 0), 0);
      value += Math.min(1.6, cooling);
    }
    return [key, Math.min(5, Math.round(value * 10) / 10)];
  }));
  const notes = (ingredient) => ingredient.note || families[ingredient.tags?.[0]]?.aroma || ingredient.name || 'авторский аромат';
  const role = (item, index) => {
    const scenarioRole = scenarioRoleLabel(item.role);
    if (scenarioRole) return scenarioRole;
    if (isCoolingBooster(item)) return 'Охлаждение';
    if (isAromaticMint(item)) return 'Мятная нота';
    if (index === 0) return 'В основе';
    if (index === 1) return 'Дополнение';
    return item.percent > 12 ? 'Вкусовой слой' : 'Акцент';
  };
  const text = `${ingredients.map((item, i) => `${role(item, i)} — ${notes(item)}`).join('. ')}.`;
  return { ingredients, axes, text };
}

export function snapshot(recipe, stock) {
  return { ...recipe, items: mixDetails(recipe, stock).ingredients.map(({ id, name, brand, tags, note, axes }) => ({
    id, name, brand, tags, note, axes,
  })) };
}

function observe(map, key, value, weight = 1) {
  if (!weight) return;
  const entry = map.get(key) ?? { sum: 0, weight: 0 };
  entry.sum += value * weight;
  entry.weight += weight;
  map.set(key, entry);
}

export function learn(reviews, stock) {
  const flavors = new Map();
  const pairs = new Map();
  const ratios = new Map();
  const preferences = new Map();
  const impressions = new Map();
  const profiles = new Map();
  for (const item of stock.values()) {
    if (item.rating) observe(flavors, item.id, item.rating - 3, 0.9);
  }
  for (const review of reviews) {
    const { parts, profile } = review.recipe;
    const { repeat, positive = [], negative = [], liked = [], disliked = [] } = review;
    const value = review.rating - 3 + (repeat === 'yes' ? .4 : repeat === 'no' ? -.4 : 0)
      + Math.min(.35, positive.length * .12);
    observe(profiles, profile, value);
    const group = signature(parts, false);
    const examples = ratios.get(group) ?? [];
    examples.push({ value, shares: new Map(parts.map(({ id, percent }) => [id, percent])) });
    ratios.set(group, examples);
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      observe(flavors, part.id, value, part.percent / 100);
      if (liked.includes(part.id)) observe(flavors, part.id, 2, .8);
      if (disliked.includes(part.id)) observe(flavors, part.id, -2, .8);
      for (const other of parts.slice(i + 1)) {
        const harmony = value + (negative.includes('conflict') ? -.6 : positive.includes('aroma') ? .3 : 0);
        observe(pairs, coupleKey(part.id, other.id), harmony, .7);
      }
    }
    for (const tag of new Set([...positive, ...negative])) {
      impressions.set(tag, (impressions.get(tag) ?? 0) + 1);
      const key = tag === 'cloying' ? 'sweet' : tag === 'flat' ? 'body' : tag;
      if (metricKeys.includes(key)) observe(preferences, key, tag === 'flat' ? 1 : -.8, .9);
    }
  }
  return { flavors, pairs, ratios, preferences, impressions, profiles };
}

export function signal(map, key, prior = 5) {
  const entry = map.get(key);
  return entry ? entry.sum / (entry.weight + prior) : 0;
}

export function personalization(recipe, learned, stock) {
  const parts = recipe.parts;
  const rating = parts.reduce((sum, part, i) => {
    const pairScore = parts.slice(i + 1).reduce((score, other) => score + signal(learned.pairs, coupleKey(part.id, other.id)), 0);
    return sum + signal(learned.flavors, part.id) * part.percent / 100 + pairScore / 3;
  }, 0);
  const { axes } = mixDetails(recipe, stock);
  const bias = metricKeys.reduce((sum, key) => sum + signal(learned.preferences, key) * (axes[key] - 2.5) * .45, 0);
  const examples = learned.ratios.get(signature(parts, false)) ?? [];
  let ratioSum = 0;
  let ratioWeight = 0;
  for (const { shares, value } of examples) {
    const difference = parts.reduce((sum, part) => sum + Math.abs(shares.get(part.id) - part.percent), 0);
    const weight = Math.max(0, 1 - difference / 50);
    ratioSum += value * weight;
    ratioWeight += weight;
  }
  return .65 * (rating + bias + signal(learned.profiles, recipe.profile) * .35 + ratioSum / (ratioWeight + 5) * .65);
}

const libraryFormulas = new Set(recipes.map((recipe) => signature(recipe.parts)));
const accentOnly = new Map(Object.entries({ ice: 5, mint: 10, catmint: 12, lemongrass: 12, meadow: 12, honey: 10, butter: 10 }));
const drinkNotes = ['herbal', 'soda', 'citrus', 'cold'];

function mainGroup(item) {
  return isCoolingBooster(item) ? 'cold' : item.tags[0];
}

function isSuitableDessertBerry(item) {
  return item.axes.acid <= 4.2 && !item.tags.some((tag) => drinkNotes.includes(tag));
}

function canPair(base, other, rule) {
  if (base.id === other.id || accentOnly.has(other.id) || isCoolingBooster(other) || isAromaticMint(other)) return false;
  if (!rule.companions.includes(mainGroup(other))) return false;
  if (base.axes.acid >= 4 && other.axes.acid >= 4) return false;
  if (base.axes.sweet > 4.2 && other.axes.sweet > 4.2) return false;
  if (mainGroup(base) === 'cream' && mainGroup(other) === 'herbal') return other.tags.includes('cream');
  if (rule.profile === 'dessert' && mainGroup(other) === 'berry') return isSuitableDessertBerry(other);
  return true;
}

function accentFor(base, other, accent) {
  const group = mainGroup(accent);
  const rule = accentRules[group];
  const pair = [base, other];
  const groups = pair.map(mainGroup);
  if (!rule || groups.includes(group) || !groups.every((host) => rule.hosts.includes(host))) return null;
  const linked = (tag) => pair.some((item) => item.tags.includes(tag));
  const acid = (base.axes.acid * 2 + other.axes.acid) / 3;
  const sweet = (base.axes.sweet * 2 + other.axes.sweet) / 3;
  switch (group) {
    case 'cold': return pair.every((item) => item.axes.fresh < 4.25) ? rule : null;
    case 'citrus': return acid < 3.15 && sweet >= 3.2 ? rule : null;
    case 'herbal': return linked('herbal') && (!accent.tags.includes('cream') || linked('cream')) ? rule : null;
    case 'floral': return (linked('floral') || linked('herbal')) && sweet < 3.9 ? rule : null;
    case 'cream': return acid >= 2.6 || groups.includes('bakery') ? rule : null;
    case 'berry': return acid <= 1.8 && isSuitableDessertBerry(accent) ? rule : null;
    case 'candy': return sweet <= 3.55 || (acid >= 3.2 && sweet < 3.85) ? rule : null;
    default: return rule;
  }
}

function makeGenerated(base, other, rule, accent, pinned) {
  const { profile } = rule;
  const accentRule = accent ? accentFor(base, other, accent) : null;
  if (accent && !accentRule) return null;
  if (profile === 'fresh' && mainGroup(base) === 'fruit' && mainGroup(other) === 'fruit'
    && ![base, other, accent].some((item) => item?.tags.some((tag) => drinkNotes.includes(tag)))) return null;

  const accentPct = accentRule ? Math.min(accentRule.share, accent.cap, accentOnly.get(accent.id) ?? 100) : 0;
  const acidLimit = other.axes.acid >= 4.2 ? (mainGroup(base) === 'cream' ? 18 : 26) : 100;
  const lower = Math.max(rule.min, 100 - accentPct - base.cap);
  const upper = Math.min(rule.max, other.cap, acidLimit, Math.floor((100 - accentPct) / 2));
  if (lower > upper) return null;
  const second = Math.min(upper, Math.max(lower, Math.round((rule.min + rule.max) / 2)));
  const first = 100 - second - accentPct;
  const blended = (axis) => (base.axes[axis] * first + other.axes[axis] * second + (accent ? accent.axes[axis] * accentPct : 0)) / 100;
  const sweet = blended('sweet');
  const acid = blended('acid');
  if (sweet > 4.4 || (acid > 4 && sweet < 3.25)) return null;
  if (second >= 35 && base.axes.body >= 4.5 && other.axes.body >= 4.5) return null;
  const parts = [{ id: base.id, percent: first }, { id: other.id, percent: second }];
  if (accent) parts.push({ id: accent.id, percent: accentPct });
  const code = signature(parts);
  if (libraryFormulas.has(code)) return null;
  const short = (item) => item.name.split(' — ')[0];
  const labels = accent && pinned.includes(accent.id) && !pinned.includes(other.id) ? [base, accent] : [base, other];
  return {
    id: `generated:${code}`, profile, parts, source: 'generated',
    name: labels.map(short).join(' + '),
    reasoning: `Основа — ${base.name} (${first}%). Дополнение — ${other.name} (${second}%). Этот компонент ${rule.reason}.`
      + (accent ? ` Акцент — ${accent.name} (${accentPct}%). Он ${accentRule.reason}.` : ''),
    quality: 3.7 - Math.max(0, sweet - 3.9) * .4 - Math.max(0, acid - 3.4) * .4 - (accent ? .08 : 0),
  };
}

function* generated(available, pinned, profile, stock) {
  const selected = pinned.map((id) => stock.get(id));
  const anchorPool = available.filter((item) => item.cap >= 45 && !accentOnly.has(item.id) && !isCoolingBooster(item) && !isAromaticMint(item));
  for (const rule of pairingRules) {
    if (profile && rule.profile !== profile) continue;
    const basePool = anchorPool.filter((item) => rule.bases.includes(mainGroup(item)));
    const companionPool = available.filter((item) => item.cap >= rule.min && rule.companions.includes(mainGroup(item)));
    for (const base of basePool) {
      const missingBase = selected.filter((item) => item.id !== base.id);
      for (const other of missingBase.length === 2 ? missingBase : companionPool) {
        if (!canPair(base, other, rule)) continue;
        const missing = missingBase.filter((item) => item.id !== other.id);
        if (missing.length === 0) {
          const pair = makeGenerated(base, other, rule, null, pinned);
          if (pair) yield pair;
        }
        for (const accent of missing.length ? missing : available) {
          if (accent.id === base.id || accent.id === other.id) continue;
          const triple = makeGenerated(base, other, rule, accent, pinned);
          if (triple) yield triple;
        }
      }
    }
  }
}

function* newIdeas(available, pinned, required, profile, stock) {
  for (const idea of scenarioIdeas(available, pinned, profile)) {
    const code = signature(idea.parts);
    if (!libraryFormulas.has(code)) yield { ...idea, id: `generated:${code}`, source: 'generated' };
  }
  yield* generated(available, required, profile, stock);
}

export function recommendations({ items, custom = [], reviews = [], pinned = [], profile = '', limit = 8, random = false, onlyNew = false, seen = [] }) {
  const stock = byId(items);
  const available = items.filter(isAvailable);
  if (pinned.some((id) => !isAvailable(stock.get(id)))) return [];
  const learned = learn(reviews, stock);
  const used = new Set(seen.map((recipe) => signature(recipe.parts, false)));
  const matches = (recipe) => (!profile || recipe.profile === profile)
    && pinned.every((id) => recipe.parts.some((part) => part.id === id)) && hasStock(recipe.parts, stock)
    && !used.has(signature(recipe.parts, false));
  const fromLibrary = onlyNew ? [] : [...custom, ...recipes].filter(matches);
  const required = pinned.length ? pinned : (random || onlyNew) && available.length
    ? [available[Math.floor(Math.random() * available.length)].id] : [];
  const proposals = new Map();
  const ideas = required.length ? newIdeas(available, pinned, required, profile, stock) : [];
  for (const recipe of ideas) {
    const key = signature(recipe.parts, false);
    if (used.has(key)) continue;
    const old = proposals.get(key);
    const score = recipe.quality + personalization(recipe, learned, stock);
    if (!old || old.score < score) proposals.set(key, { recipe, score });
  }
  const candidates = [...fromLibrary.map((recipe) => ({ recipe, score: 4 + personalization(recipe, learned, stock) })), ...proposals.values()];
  if (!candidates.length && required.length && !pinned.length && available.length > 1) {
    const fallback = new Set();
    for (const recipe of generated(available, [], profile, stock)) {
      const key = signature(recipe.parts, false);
      if (used.has(key) || fallback.has(key)) continue;
      fallback.add(key);
      candidates.push({ recipe, score: recipe.quality + personalization(recipe, learned, stock) });
      if (candidates.length >= (random ? 24 : 40)) break;
    }
  }
  if (random) {
    const best = candidates.reduce((max, { score }) => Math.max(max, score), -Infinity);
    const pool = candidates.filter(({ score }) => score >= best - .7)
      .map(({ recipe, score }) => ({ recipe, weight: Math.exp(score - best) }));
    let draw = Math.random() * pool.reduce((sum, candidate) => sum + candidate.weight, 0);
    const result = pool.find((candidate) => (draw -= candidate.weight) < 0) ?? pool.at(-1);
    return result ? [result.recipe] : [];
  }

  const output = [];
  const frequencies = new Map();
  const record = (recipe) => {
    for (const id of [recipe.profile, ...recipe.parts.map((part) => part.id)]) {
      frequencies.set(id, (frequencies.get(id) ?? 0) + 1);
    }
  };
  seen.forEach(record);
  const novelty = ({ recipe, score }) => score - recipe.parts.reduce((penalty, part) =>
    penalty + (pinned.includes(part.id) ? 0 : (frequencies.get(part.id) ?? 0) * .42), 0) * (3 / Math.max(3, recipe.parts.length))
    - (frequencies.get(recipe.profile) ?? 0) * .11;
  while (output.length < limit && candidates.length) {
    candidates.sort((a, b) => novelty(b) - novelty(a));
    const { recipe } = candidates.shift();
    const key = signature(recipe.parts, false);
    if (used.has(key)) continue;
    output.push(recipe);
    used.add(key);
    record(recipe);
  }
  return output;
}

export function isPositiveTag(tag) {
  return positive.has(tag);
}
