const voidPattern = /sent to (?:the )?void|envoy.{1,5} dans le vide/i;

const legacyRules = [
  ['The Feared', 4, /the feared/i],
  ['Damage reflection', 3, /reflect.{0,60}damage|renvoi/i],
  ['Penalty per equipped item', 4, /(?:less|reduced) damage.{0,50}(?:item|equipped)|per equipped item/i],
  ['Sirus storms', 3, /deatomisation|sirus.{0,20}storm/i],
  ['Reduced recovery', 2, /cannot (?:regenerate|leech|recover)|(?:less|reduced) recovery|no regeneration/i],
  ['Restricted movement', 2, /travel skills|movement skills/i],
  ['Restricted defenses', 2, /cannot (?:suppress|block)|less (?:block|spell suppression)|maximum resistances/i],
  ['Stronger monsters', 2, /additional modifier|extra damage|increased damage|more damage|less damage taken/i],
];

const additionalRules = [
  ['Reward requirements', 1, /claim reward|prevents reward/i],
  ['Portal and party limits', 1, /maximum number of players|\bportals?\b/i],
  ['Damage range restrictions', 1, /can only be damaged|light radius/i],
  ['Boss encounters', 1, /map boss|harvest boss|gigantic rogue exiles|the (?:elderslayers|formed|remembered|forgotten|twisted)|maven interferes|unstable breaches.+contain a boss/i],
  ['Tormented spirits', 1, /tormented spirits?/i],
  ['Movement penalties', 1, /movement speed|grasping vine|petrification/i],
  ['Flask and aura restrictions', 1, /flask charges|non-curse auras/i],
  ['Delirium', 1, /deliri(?:ous|um)/i],
  ['Monster charges', 1, /(?:endurance|frenzy|power) charges?/i],
  ['Monster projectiles', 1, /additional projectiles/i],
  ['Area hazards', 1, /becomes (?:increasingly lethal|fatal)|apparitions|meteors|volatile core|detonation totems|corrupting tempest|hexfields|maddening tentacles|creeping agony|desecrated ground/i],
  ['Extra encounters', 1, /ultimatum|ichor pumps?|blight encounter|ritual altars|expedition encounter|abyss(?:es)?|breach(?:es)?|legion encounter|smuggler's cache|einhar|contains alva|ore deposit|vaal vessels|beyond this realm/i],
  ['Extra monster packs', 1, /additional packs|inhabited by|enemies of all influence types/i],
  ['Monster abilities', 1, /possess|essence effects|frost walls|union of souls|shrine buffs|enrage|malediction|corpses cannot be destroyed|monsters kill things|monsters have .+ more life/i],
  ['Player effects', 1, /character size|rampage|instability on kill|shroud walker|skill.+cost|cost of skills|driven mad|debuffs|players gain rare monster modifiers|players cannot evade/i],
  ['Loot and experience', 1, /drops as currency|do not gain experience|drop no items/i],
  ['Random map modifiers', 1, /additional random modifiers/i],
];

export const rules = [...legacyRules, ...additionalRules];
export const additionalGroups = additionalRules.map(([label]) => label);
export const unrecognized = 'Unrecognized modifier';
export const defaultWeights = new Map([...rules.map(([label, points]) => [label, points]), [unrecognized, 1]]);

export function modifierKey(mod) {
  return mod.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isVoidModifier(mod) {
  return voidPattern.test(mod);
}

export function isWeight(points) {
  return Number.isInteger(points) && points >= 0 && points <= 10;
}

export function modifierWeight(mod, { defaults, modifiers } = {}) {
  if (isVoidModifier(mod)) return { mod, label: 'Void', defaultPoints: 0, points: 0 };
  const label = rules.find(([, , pattern]) => pattern.test(mod))?.[0] ?? unrecognized;
  const defaultPoints = defaults?.get(label) ?? defaultWeights.get(label);
  const points = modifiers?.size ? modifiers.get(modifierKey(mod)) ?? defaultPoints : defaultPoints;
  return { mod, label, defaultPoints, points };
}

export function modifierCatalog(maps) {
  const catalog = new Map();
  for (const { mods } of maps) {
    const seen = new Set();
    for (const mod of mods) {
      const key = modifierKey(mod);
      if (!key || seen.has(key) || isVoidModifier(mod)) continue;
      seen.add(key);
      if (!catalog.has(key)) catalog.set(key, { key, mod: mod.trim(), group: modifierWeight(mod).label, count: 0 });
      catalog.get(key).count++;
    }
  }
  return [...catalog.values()].sort((a, b) => b.count - a.count || sortText.compare(a.mod, b.mod));
}

export function difficulty(mods, weights) {
  if (!mods.length) return { score: null, voided: false, details: [] };
  const details = mods.map(mod => modifierWeight(mod, weights));
  const voided = details.some(mod => mod.label === 'Void');
  return { score: 1 + details.reduce((sum, mod) => sum + mod.points, 0), voided, details };
}

export function evaluate(map, weights) {
  const profit = map.cost == null || map.value == null ? null : map.value - map.cost;
  return { ...map, ...difficulty(map.mods, weights), profit,
    roi: profit == null || !(map.cost > 0) ? null : (profit / map.cost) * 100 };
}

const sortText = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function rank(maps, options = {}) {
  return rankEvaluated(maps.map(map => evaluate(map, options.weights)), options);
}

export function rankEvaluated(evaluatedMaps, {
  query = '', max = Infinity, budget = Infinity, hideVoid = true, profitable = false, minListings = 0,
  gamble = '', sort = 'profit', sortValue = map => map[sort], ascending = sort === 'score', weights,
} = {}) {
  const search = query.trim().toLowerCase();
  const direction = ascending ? 1 : -1;
  const { excludedGroups, excludedModifiers } = weights ?? {};
  const hasExclusions = excludedGroups?.size || excludedModifiers?.size;
  const excludes = detail => detail.label !== 'Void' &&
    (excludedGroups?.has(detail.label) || (excludedModifiers?.size && excludedModifiers.has(modifierKey(detail.mod))));
  function compare(a, b) {
    const left = sortValue(a);
    const right = sortValue(b);
    const leftMissing = left == null || left === '';
    const rightMissing = right == null || right === '';
    if (leftMissing || rightMissing) return Number(leftMissing) - Number(rightMissing);
    const difference = typeof left === 'number' && typeof right === 'number'
      ? left - right : sortText.compare(left, right);
    return difference * direction;
  }
  return evaluatedMaps.filter(map =>
    [map.name, map.reward, map.rewardType, map.rewardBase, map.rewardCategory].join(' ').toLowerCase().includes(search) &&
    (max === Infinity || (map.score !== null && map.score <= max)) &&
    (budget === Infinity || (map.cost !== null && map.cost <= budget)) &&
    (!hideVoid || !map.voided) && (!profitable || map.profit > 0) &&
    (!hasExclusions || !map.details.some(excludes)) &&
    (!minListings || map.listingCount >= minListings) &&
    (!gamble || (map.gamble ?? 'Unknown') === gamble)
  ).sort((a, b) => compare(a, b) || sortText.compare(a.name, b.name));
}
