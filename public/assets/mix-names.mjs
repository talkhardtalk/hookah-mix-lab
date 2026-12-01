import { isAromaticMint, isCoolingBooster } from './mix-scenarios.mjs?v=mix-names-1';

const flavorNotes = [
  [/ежеви[кч]|blackberry/u, 'ежевичный', 'ежевично', 'ежевикой'],
  [/черни[кч]|blueberry/u, 'черничный', 'чернично', 'черникой'],
  [/вишн|cherry/u, 'вишнёвый', 'вишнёво', 'вишней'],
  [/смородин|currant/u, 'смородиновый', 'смородиново', 'смородиной'],
  [/крыжов|gooseberry/u, 'крыжовниковый', 'крыжовниково', 'крыжовником'],
  [/клюкв|cranberry/u, 'клюквенный', 'клюквенно', 'клюквой'],
  [/клубник|strawberry/u, 'клубничный', 'клубнично', 'клубникой'],
  [/малин|raspberry/u, 'малиновый', 'малиново', 'малиной'],
  [/гранат|pomegranate|garnet/u, 'гранатовый', 'гранатово', 'гранатом'],
  [/груш|\bpear\b/u, 'грушевый', 'грушево', 'грушей'],
  [/виноград|grape/u, 'виноградный', 'виноградно', 'виноградом'],
  [/сливов|слив[ауые](?![а-я])|\bplum\b/u, 'сливовый', 'сливово', 'сливой'],
  [/манго|mango/u, 'манговый', 'мангово', 'манго'],
  [/киви|kiwi/u, null, null, 'киви'],
  [/ананас|pineapple/u, 'ананасовый', 'ананасово', 'ананасом'],
  [/гуав|guava/u, null, null, 'гуавой'],
  [/фейхо|feijoa/u, null, null, 'фейхоа'],
  [/лимон(?!ад)|лайм|юдзу|грейпфрут|grapefruit|\byuzu\b|\blime\b|цедр|citrus/u, 'цитрусовый', 'цитрусово', 'цедрой'],
  [/какао|шоколад|chocolate/u, 'шоколадный', 'шоколадно', 'какао'],
  [/фисташ|pistachio/u, 'фисташковый', 'фисташково', 'фисташкой'],
  [/кедр|cedar/u, 'кедровый', 'кедрово', 'кедровым орехом'],
  [/кокос|coconut/u, 'кокосовый', 'кокосово', 'кокосом'],
  [/карамел|caramel/u, 'карамельный', 'карамельно', 'карамелью'],
  [/лаванд|lavender/u, 'лавандовый', 'лавандово', 'лавандой'],
  [/ромаш|chamomile/u, 'ромашковый', 'ромашково', 'ромашкой'],
];

const fallbackAdjective = { fruit: 'фруктовый', berry: 'ягодный', dessert: 'сливочный', fresh: 'освежающий', unusual: 'ароматный' };
const aroma = (item) => `${item.name} ${item.note}`.toLocaleLowerCase('ru').replaceAll('ё', 'е');
const tea = (item) => item.tags.includes('herbal') && /чай|чая|чаем|улун|\btea\b|oolong/u.test(aroma(item));
const cola = (item) => item.tags.includes('soda') && /\bcola\b|кола/u.test(aroma(item));
const creamSoda = (item) => item.tags.includes('soda') && item.tags.includes('cream');
const capitalized = (text) => text[0].toLocaleUpperCase('ru') + text.slice(1);

function noteFor(item) {
  const text = aroma(item);
  let first;
  let position = text.length;
  for (const note of flavorNotes) {
    const index = text.search(note[0]);
    if (index >= 0 && index < position) {
      position = index;
      first = note;
    }
  }
  return first;
}

export function pairMixName(profile, base, companion, accent) {
  const main = [base, companion];
  const parts = accent ? [...main, accent] : main;
  const notes = [...new Set(main.map(noteFor).filter(Boolean))];
  const mint = parts.find(isAromaticMint);
  const cooling = parts.some(isCoolingBooster);
  const herbal = parts.some((item) => item.tags.includes('herbal') && !tea(item) && !isAromaticMint(item));
  const [lead, second] = notes;
  const qualifier = lead?.[1] ?? fallbackAdjective[profile];
  let title;
  let addition = lead && !lead[1] ? lead[3] : '';

  if (main.some(tea)) {
    title = `${qualifier} чай`;
  } else if (main.some(cola)) {
    title = 'пряная кола';
    addition = main.filter((item) => !cola(item)).map(noteFor).find(Boolean)?.[3] ?? '';
  } else if (main.some(creamSoda)) {
    title = 'крем-сода';
    addition = main.filter((item) => !creamSoda(item)).map(noteFor).find(Boolean)?.[3] ?? '';
  } else if (main.some((item) => item.tags.includes('soda'))) {
    title = herbal ? `${lead?.[2] ? `${lead[2]}-` : ''}травяной лимонад` : `${qualifier} лимонад`;
    addition ||= second?.[3] ?? '';
  } else if (profile === 'dessert') {
    title = `${qualifier} десерт`;
    addition ||= second?.[3] ?? '';
  } else {
    title = `${qualifier} микс`;
    addition ||= second?.[3] ?? '';
  }

  if (cooling && !mint) {
    if (title === 'пряная кола') title = 'ледяная кола';
    else if (title === 'крем-сода') title = 'ледяная крем-сода';
    else title = `ледяной ${title.replace(/^освежающий /, '')}`;
  }
  const mintNote = mint && (/catmint|цветочн/u.test(aroma(mint)) ? 'ароматной мятой' : 'мятой');
  const modifiers = [addition, mintNote].filter(Boolean).join(' и ');
  return capitalized(title + (modifiers ? ` с ${modifiers}` : ''));
}

export function normalizeGeneratedTitle(recipe, items) {
  if (recipe.source !== 'generated') return recipe.name;
  const ingredients = recipe.parts.map(({ id }) => items.find((item) => item.id === id));
  const [base, companion, accent] = ingredients;
  const suffix = ` · ${base.name}`;
  if (recipe.name.endsWith(suffix)) return recipe.name.slice(0, -suffix.length);
  if (recipe.name.includes(' + ')) return pairMixName(recipe.profile, base, companion, accent);
  return recipe.name;
}
