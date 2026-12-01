function aroma(item) {
  return `${item.name} ${item.note}`.toLocaleLowerCase('ru').replaceAll('ё', 'е');
}

export function isAromaticMint(item) {
  return item.id === 'catmint' || item.id === 'mint'
    || (item.tags?.some((tag) => tag === 'herbal' || tag === 'cold') && /мят|mint/u.test(aroma(item)));
}

export function isCoolingBooster(item) {
  return item.id === 'ice' || (item.tags?.includes('cold') && !isAromaticMint(item)
    && /\bcooling\b|\bsupernova\b|кулер|интенсивный холодок/u.test(aroma(item)));
}

const fruitFamily = (item) => ['fruit', 'berry'].includes(item.tags[0]);
const isPear = (item) => /груш|\bpear\b/u.test(aroma(item));
const isTea = (item) => item.tags.includes('herbal') && /чай|чая|чаем|улун|матча|сенча|\btea\b|oolong/u.test(aroma(item));

const roles = {
  tropical: {
    min: 8, max: 48, label: 'Тропический вкус', matches: (item) => item.tags[0] === 'fruit'
      && item.axes.acid < 3.8 && /манго|ананас|маракуй|гуав|тропич|mango|pineapple|passion|guava|tropical/u.test(aroma(item)),
  },
  bright: {
    min: 8, max: 44, label: 'Кислинка', matches: (item) => (fruitFamily(item) || item.tags[0] === 'citrus')
      && item.axes.acid >= 3.5 && item.axes.acid <= 4.4,
  },
  soft: {
    min: 8, max: 38, label: 'Сочная нота, которая смягчает сочетание', matches: (item) => (item.tags[0] === 'fruit' || item.tags[0] === 'soda')
      && (isPear(item) || (item.tags[0] === 'fruit' && item.axes.sweet >= 3.2 && item.axes.acid <= 3 && item.axes.body <= 4)),
    preferred: isPear,
  },
  dark: {
    min: 24, max: 48, label: 'Тёмный фрукт', matches: (item) => fruitFamily(item) && item.axes.acid <= 4.2
      && /гранат|виноград|черник|смородин|ежевик|вишн|pomegranate|garnet|grape|blueberry|blackcurrant|blackberry|cherry/u.test(aroma(item)),
  },
  tea: { min: 24, max: 52, label: 'Чайная основа', matches: isTea },
  meadow: {
    min: 12, max: 35, label: 'Луговой травяной вкус', matches: (item) => item.tags.includes('herbal')
      && !isTea(item) && !isAromaticMint(item) && /лугов|луг|альпий|meadow|alpine/u.test(aroma(item)),
  },
  mint: { min: 5, max: 20, label: 'Мятно-травяная нота', matches: isAromaticMint },
  cooling: { label: 'Чистое охлаждение', matches: isCoolingBooster },
  cream: { min: 35, max: 65, label: 'Сливочная основа', matches: (item) => item.tags[0] === 'cream' && item.axes.acid <= 1.6 },
  bakery: { min: 22, max: 40, label: 'Вкус выпечки или злаков', matches: (item) => item.tags[0] === 'bakery' },
  nut: { min: 15, max: 28, label: 'Ореховый вкус', matches: (item) => item.tags[0] === 'nut' },
  dessertBerry: {
    min: 12, max: 23, label: 'Ягодная начинка', matches: (item) => item.tags[0] === 'berry' && item.axes.acid <= 3.8
      && !item.tags.some((tag) => ['citrus', 'cold', 'herbal', 'soda'].includes(tag)),
  },
};

export function scenarioRoleLabel(key) {
  return Object.hasOwn(roles, key) ? roles[key].label : undefined;
}

// Цели долей описывают роли. Подбор назначает доступный вкус каждому месту.
const scenarios = [
  ['fruit', 'Тропики с яркой кислинкой', 'Тропическая сладость, яркая кислинка и сочная нота для мягкого перехода.', [['tropical', 45], ['bright', 33], ['soft', 22]]],
  ['fruit', 'Тёмный фрукт в тропиках', 'Тёмный фрукт даёт глубину, а тропики и кислинка удерживают сочность.', [['dark', 39], ['tropical', 33], ['bright', 28]]],
  ['fresh', 'Зелёный фруктовый лимонад', 'Кислый фрукт задаёт тон, луговые травы добавляют зелень, сочная нота связывает их.', [['bright', 43], ['meadow', 34], ['soft', 23]], 10],
  ['unusual berry', 'Чай с тёмным фруктом', 'Чай и тёмный фрукт дают глубину, сочный вкус сглаживает терпкость.', [['tea', 47], ['dark', 35], ['soft', 18]], 10],
  ['unusual fresh', 'Чай с луговыми травами', 'Чай и луговые травы задают общий характер, мягкая фруктовая нота связывает их.', [['tea', 48], ['meadow', 34], ['soft', 18]], 10],
  ['fresh', 'Тропический фруктовый чай', 'Чай держит основу, тропики дают сладость, сочная и кислая ноты распределяют её по вкусу.', [['tea', 39], ['tropical', 33], ['soft', 17], ['bright', 11]]],
  ['berry fruit', 'Тёмный фрукт с мятой', 'Тёмный фрукт даёт глубину, сочная нота смягчает его, мята ведёт послевкусие.', [['dark', 46], ['soft', 34], ['mint', 20]]],
  ['unusual', 'Лесной фруктовый чай', 'Чай и луговые травы развивают лесную ноту, тёмный фрукт даёт глубину, сочный вкус смягчает переход.', [['dark', 35], ['tea', 33], ['meadow', 22], ['soft', 10]], 5],
  ['fresh', 'Кислый фрукт с ароматной мятой', 'Кислый фрукт задаёт основу, мягкий фрукт и тропическая сладость поддерживают выраженную мятную ноту.', [['bright', 43], ['soft', 28], ['mint', 19], ['tropical', 10]]],
  ['fresh', 'Тропики на луговых травах', 'Тропики задают насыщенность, кислинка подчёркивает зелень, сочный вкус связывает оба слоя.', [['tropical', 39], ['bright', 22], ['meadow', 22], ['soft', 17]], 5],
  ['dessert', 'Сливочная выпечка с орехом', 'Сливки связывают выпечку и ореховую ноту.', [['cream', 47], ['bakery', 31], ['nut', 22]], 0, false],
  ['dessert', 'Сливочный десерт с ягодной начинкой', 'Сливочная основа смягчает ягоды, а выпечка даёт вкус коржа.', [['cream', 49], ['bakery', 31], ['dessertBerry', 20]], 0, false],
];

function roleLimit(key, item) {
  if (key === 'bright' && item.tags[0] === 'citrus') return Math.min(item.cap, 22);
  if (key === 'mint' && item.id !== 'catmint' && !/\bcatmint\b/u.test(aroma(item))) return Math.min(item.cap, 10);
  return Math.min(item.cap, roles[key].max);
}

function distribute(slots, remaining) {
  const totalTarget = slots.reduce((sum, slot) => sum + slot.target, 0);
  const allocation = slots.map(({ key, item, target }) => {
    const min = roles[key].min;
    const max = roleLimit(key, item);
    const ideal = target * remaining / totalTarget;
    return { key, item, min, max, ideal, percent: Math.max(min, Math.min(max, Math.floor(ideal))) };
  });
  if (allocation.some(({ min, max }) => min > max)) return null;
  let delta = remaining - allocation.reduce((sum, part) => sum + part.percent, 0);
  const step = Math.sign(delta);
  while (delta !== 0) {
    const next = allocation.reduce((best, part) => {
      const fits = step > 0 ? part.percent < part.max : part.percent > part.min;
      return fits && (!best || step * (part.ideal - part.percent) > step * (best.ideal - best.percent)) ? part : best;
    }, null);
    if (!next) return null;
    next.percent += step;
    delta -= step;
  }
  return allocation;
}

function buildIdea(profile, name, intention, core, mint, cooling) {
  const additions = [];
  const hasMint = Boolean(mint || core.some(({ key }) => key === 'mint'));
  if (mint) additions.push({ ...mint, percent: Math.min(mint.target, roleLimit('mint', mint.item)) });
  if (cooling) additions.push({
    key: 'cooling', item: cooling, percent: Math.min(cooling.cap, cooling.id === 'ice' || hasMint ? 5 : 10),
  });
  const remaining = 100 - additions.reduce((sum, item) => sum + item.percent, 0);
  const allocation = distribute(core, remaining);
  if (!allocation) return null;
  const components = [...allocation, ...additions];
  const blend = (axis) => components.reduce((sum, { item, percent }) => sum + item.axes[axis] * percent, 0) / 100;
  const sweet = blend('sweet');
  const acid = blend('acid');
  if (sweet > 4.4 || (acid > 4 && sweet < 3.25)) return null;
  const shift = allocation.reduce((sum, { ideal, percent }) => sum + Math.abs(ideal - percent), 0);
  const soft = core.find(({ key }) => key === 'soft');
  const quality = 4.22 + (soft && isPear(soft.item) ? .1 : 0) - shift * .015
    - Math.max(0, acid - 3.4) * .35 - Math.max(0, sweet - 3.9) * .35;
  return {
    name: `${name} · ${core[0].item.name}`, profile, quality,
    parts: components.map(({ key, item, percent }) => ({ id: item.id, percent, role: key })),
    reasoning: `${intention} ${components.map(({ key, item, percent }) => `${roles[key].label} — ${item.name} (${percent}%).`).join(' ')}`,
  };
}

export function* scenarioIdeas(available, pinned, selectedProfile) {
  const required = new Set(pinned);
  // Закреплённые вкусы всегда попадают в свой пул при совпадении роли.
  const pools = Object.fromEntries(Object.entries(roles).map(([key, role]) => [key, available
    .filter(role.matches)
    .sort((a, b) => Number(required.has(b.id)) - Number(required.has(a.id))
      || Number(Boolean(role.preferred?.(b))) - Number(Boolean(role.preferred?.(a))))
    .slice(0, 4)]));

  for (const [profiles, name, intention, slots, mintShare, allowCooling = true] of scenarios) {
    const compatibleProfiles = profiles.split(' ');
    if (selectedProfile && !compatibleProfiles.includes(selectedProfile)) continue;
    const profile = selectedProfile || compatibleProfiles[0];
    const mintOptions = mintShare ? [...pools.mint, null] : [null];
    const coolingOptions = allowCooling ? [...pools.cooling, null] : [null];
    const possible = [...slots.flatMap(([key]) => pools[key]), ...mintOptions, ...coolingOptions];
    if (pinned.some((id) => !possible.some((item) => item?.id === id))) continue;

    const candidates = [];
    function explore(core) {
      if (core.length < slots.length) {
        const [key, target] = slots[core.length];
        for (const item of pools[key]) {
          if (!core.some((part) => part.item.id === item.id)) explore([...core, { key, item, target }]);
        }
        return;
      }
      for (const mint of mintOptions) {
        for (const cooling of coolingOptions) {
          const items = [...core.map(({ item }) => item), ...[mint, cooling].filter(Boolean)];
          const ids = new Set(items.map(({ id }) => id));
          if (ids.size !== items.length || pinned.some((id) => !ids.has(id))) continue;
          const candidate = buildIdea(profile, name, intention, core, mint ? { key: 'mint', item: mint, target: mintShare } : null, cooling);
          if (candidate) candidates.push(candidate);
        }
      }
    }
    explore([]);
    candidates.sort((a, b) => b.quality - a.quality);
    yield* candidates.slice(0, 24);
  }
}
