import { additionalGroups, defaultWeights, evaluate, isVoidModifier, isWeight, modifierCatalog, modifierWeight, rankEvaluated, unrecognized } from './model.mjs';

const $ = id => document.getElementById(id);
const snapshot = $('market-snapshot') ? JSON.parse($('market-snapshot').textContent) : null;
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const demo = [
  { name: 'The Gilded Citadel', reward: 'Mageblood', rewardType: 'Belt', gamble: 'Roll-sensitive', gambleReason: 'Number of flasks affected', cost: 92, value: 130, listingCount: 3, mods: ['Area contains The Feared', 'Players cannot Regenerate Life, Mana or Energy Shield'] },
  { name: 'The Forgotten Docks', reward: "Watcher's Eye", rewardType: 'Jewel', gamble: 'Gamble', gambleReason: 'Random aura modifiers', cost: 0.5, value: 1, listingCount: 8, mods: ['Rare Monsters each have 1 additional Modifier'] },
  { name: 'The Void Gate', reward: 'Nimis', rewardType: 'Ring', gamble: 'Unflagged', cost: 34, value: 83, listingCount: 2, mods: ['Players who die in area are sent to the Void'] },
  { name: 'The Ashen Ruins', reward: 'Progenesis', rewardType: 'Utility Flask', gamble: 'Unflagged', cost: 25, value: 23, listingCount: 1, mods: ['Area contains Sirus’ Deatomisation Storms', 'Players’ Travel Skills are disabled'] },
];
const storageKey = 'valdo-observatoire-records-v1';
let saved = [];
try { saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); } catch {}
if (!Array.isArray(saved)) saved = [];
let rows = demo;
let mode = 'demo';
let displayedLeague = null;
let revision = 0;
const limits = { budget: Infinity, max: Infinity };
const budgetStops = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  15, 20, 25, 30, 35, 40, 45, 50,
  60, 70, 80, 90, 100,
];
let rewardProfiles = {};

function element(tag, text) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  return node;
}

function divines(value) {
  return value == null ? '—' : number.format(value) + ' div';
}

function link(title, url) {
  const anchor = element('a', title);
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener';
  return anchor;
}

function mapName(map) {
  const content = document.createDocumentFragment();
  const name = element('strong', map.name);
  name.className = 'map-name';
  attachPreview(name, body => renderMapPreview(body, map));
  content.append(name);
  if (map.manual) {
    const source = element('small');
    if (map.link) source.append(link('Trade listing', map.link));
    else source.textContent = 'Manual entry';
    content.append(' ', source);
  }
  return content;
}

function rewardName(map) {
  const key = map.reward.trim().toLowerCase();
  const profile = Object.hasOwn(rewardProfiles, key) ? rewardProfiles[key] : null;
  const content = element('span');
  content.className = 'reward-name';
  const icon = element('span');
  icon.className = 'reward-icon';
  if (map.rewardCategory === 'Weapon') icon.classList.add('weapon-icon');
  if (map.rewardType) {
    icon.title = map.rewardType;
    icon.setAttribute('role', 'img');
    icon.setAttribute('aria-label', map.rewardType);
  } else {
    icon.setAttribute('aria-hidden', 'true');
  }
  if (map.rewardIcon) {
    const image = element('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('error', () => image.remove(), { once: true });
    image.src = map.rewardIcon;
    icon.append(image);
  }
  content.append(icon, element('span', map.reward || 'Unknown'));
  if (profile) attachPreview(content, body => renderRewardPreview(body, profile));
  return content;
}

const previewPanel = $('item-preview');
const previewBody = $('item-preview-content');
let previewAnchor = null;
let previewPointer = null;

function attachPreview(anchor, renderContent) {
  anchor.tabIndex = 0;
  const close = () => {
    if (previewAnchor === anchor) closePreview();
  };
  const followPointer = event => {
    if (event.pointerType !== 'touch') showPreview(anchor, renderContent, { x: event.clientX, y: event.clientY });
  };
  anchor.addEventListener('pointerenter', followPointer);
  anchor.addEventListener('pointermove', followPointer);
  anchor.addEventListener('pointerleave', close);
  anchor.addEventListener('pointercancel', close);
  anchor.addEventListener('focus', () => {
    if (anchor.matches(':focus-visible')) showPreview(anchor, renderContent);
  });
  anchor.addEventListener('blur', close);
}

function closePreview() {
  if (!previewAnchor) return;
  previewAnchor.removeAttribute('aria-describedby');
  previewAnchor = null;
  previewPointer = null;
  previewPanel.hidePopover();
}

function positionPreview() {
  if (previewAnchor) positionCard(previewPanel, previewAnchor, previewPointer);
}

function positionCard(panel, anchor, pointer = null) {
  const gutter = 10;
  const viewport = window.visualViewport;
  const viewportWidth = viewport?.width ?? document.documentElement.clientWidth;
  const viewportHeight = viewport?.height ?? document.documentElement.clientHeight;
  const minLeft = (viewport?.offsetLeft ?? 0) + gutter;
  const minTop = (viewport?.offsetTop ?? 0) + gutter;
  const availableWidth = Math.max(0, viewportWidth - 2 * gutter);
  const availableHeight = Math.max(0, viewportHeight - 2 * gutter);
  panel.style.maxWidth = availableWidth + 'px';
  panel.style.maxHeight = availableHeight + 'px';
  const { width, height } = panel.getBoundingClientRect();
  const maxLeft = minLeft + Math.max(0, availableWidth - width);
  const maxTop = minTop + Math.max(0, availableHeight - height);

  let left = pointer?.x;
  let top = pointer?.y;
  if (!pointer) {
    const bounds = anchor.getBoundingClientRect();
    left = bounds.right;
    top = bounds.top;
    if (left > maxLeft) {
      left = bounds.left - width;
      if (left < minLeft) {
        left = bounds.left;
        top = bounds.bottom <= maxTop ? bounds.bottom : bounds.top - height;
      }
    }
  }
  panel.style.left = Math.max(minLeft, Math.min(left, maxLeft)) + 'px';
  panel.style.top = Math.max(minTop, Math.min(top, maxTop)) + 'px';
}

function showPreview(anchor, renderContent, pointer = null) {
  if (difficultyAnchor) return;
  if (previewAnchor === anchor) {
    if (pointer) {
      previewPointer = pointer;
      positionPreview();
    }
    return;
  }
  closePreview();
  previewAnchor = anchor;
  previewPointer = pointer;
  previewBody.replaceChildren();
  renderContent(previewBody);
  anchor.setAttribute('aria-describedby', previewPanel.id);
  previewPanel.showPopover();
  previewPanel.scrollTop = 0;
  positionPreview();
}

function previewHeader(name, subtitle, imageUrl) {
  const header = element('div');
  header.className = 'preview-header';
  if (imageUrl) {
    const art = element('img');
    art.src = imageUrl;
    art.alt = '';
    art.referrerPolicy = 'no-referrer';
    art.addEventListener('error', () => { art.remove(); positionPreview(); }, { once: true });
    header.append(art);
  }
  const identity = element('div');
  identity.className = 'preview-identity';
  identity.append(element('h2', name));
  if (subtitle) identity.append(element('p', subtitle));
  header.append(identity);
  return header;
}

function appendPreviewModifiers(body, lines, { label, highlight } = {}) {
  const group = element('div');
  group.className = 'preview-stat-group';
  if (label) group.append(element('h3', label));
  const list = element('ul');
  for (const line of lines) {
    const mod = element('li', line);
    if (highlight?.(line)) mod.className = 'bad';
    list.append(mod);
  }
  group.append(list);
  body.append(group);
}

function appendPreviewNote(body, text) {
  const note = element('p', text);
  note.className = 'preview-meta';
  body.append(note);
}

function renderMapPreview(body, map) {
  body.append(previewHeader(map.name, map.mapTier ? 'Tier ' + map.mapTier + ' Map' : 'Map', map.mapIcon));
  if (map.mods.length) appendPreviewModifiers(body, map.mods, { highlight: isVoidModifier });
  else appendPreviewNote(body, 'No modifier data available.');
}

function renderRewardPreview(body, item) {
  const subtitle = [...new Set([item.baseType, item.itemType].filter(Boolean))].join(' · ');
  body.append(previewHeader(item.name, subtitle, item.art));
  const qualifiers = [
    item.requiredLevel ? 'Requires level ' + item.requiredLevel : null,
    item.variant ? 'Reference variant ' + item.variant : null,
  ].filter(Boolean);
  if (qualifiers.length) appendPreviewNote(body, qualifiers.join(' · '));
  if (item.implicit.length) appendPreviewModifiers(body, item.implicit);
  if (item.explicit.length) appendPreviewModifiers(body, item.explicit);
  if (item.mutated.length) appendPreviewModifiers(body, item.mutated, { label: 'Mutated modifiers' });
  if (item.optional.length) {
    const examples = item.optional.slice(0, 3);
    const label = item.optional.length > examples.length
      ? 'Possible rolls · ' + examples.length + ' of ' + item.optional.length : 'Possible rolls';
    appendPreviewModifiers(body, examples, { label });
  }
  if (!item.implicit.length && !item.explicit.length && !item.mutated.length && !item.optional.length) {
    appendPreviewNote(body, 'No modifier data available.');
  }
}

const difficultyPanel = $('difficulty-details');
let difficultyAnchor = null;
let difficultyCloseTimer;

function positionOpenCards() {
  positionPreview();
  if (difficultyAnchor) positionCard(difficultyPanel, difficultyAnchor);
}

window.addEventListener('resize', positionOpenCards);
window.addEventListener('scroll', positionOpenCards, { capture: true, passive: true });
window.visualViewport?.addEventListener('resize', positionOpenCards);
window.visualViewport?.addEventListener('scroll', positionOpenCards, { passive: true });

difficultyPanel.addEventListener('beforetoggle', event => {
  if (event.newState === 'closed' && difficultyAnchor) {
    window.clearTimeout(difficultyCloseTimer);
    difficultyAnchor.setAttribute('aria-expanded', 'false');
    difficultyAnchor = null;
  }
});
$('difficulty-close').addEventListener('click', () => difficultyPanel.hidePopover());
difficultyPanel.addEventListener('pointerenter', () => window.clearTimeout(difficultyCloseTimer));
difficultyPanel.addEventListener('pointerleave', scheduleDifficultyClose);
difficultyPanel.addEventListener('focusout', scheduleDifficultyClose);

function scheduleDifficultyClose(event) {
  if (event.pointerType === 'touch') return;
  window.clearTimeout(difficultyCloseTimer);
  difficultyCloseTimer = window.setTimeout(() => {
    if (difficultyAnchor && !difficultyAnchor.matches(':hover') && !difficultyPanel.matches(':hover, :focus-within')) {
      difficultyPanel.hidePopover();
    }
  }, 180);
}

function showDifficulty(button, map) {
  window.clearTimeout(difficultyCloseTimer);
  if (difficultyAnchor === button) return;
  if (difficultyAnchor) difficultyPanel.hidePopover();
  closePreview();
  $('difficulty-title').textContent = map.name;
  $('difficulty-mods').replaceChildren(...map.details.map(mod => {
    const item = element('li', mod.label === 'Void' ? mod.mod : mod.mod + ' (+' + mod.points + ')');
    if (mod.label === 'Void') item.className = 'bad';
    return item;
  }));
  difficultyAnchor = button;
  button.setAttribute('aria-expanded', 'true');
  difficultyPanel.showPopover({ source: button });
  positionCard(difficultyPanel, button);
  difficultyPanel.scrollTop = 0;
}

function difficultyDetails(map) {
  if (map.score === null) return 'Unknown';
  const button = element('button', map.score + ' pts' + (map.voided ? ' · Void' : ''));
  button.type = 'button';
  button.className = map.voided ? 'difficulty-trigger bad' : 'difficulty-trigger';
  button.setAttribute('popovertarget', difficultyPanel.id);
  button.setAttribute('aria-controls', difficultyPanel.id);
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'touch') showDifficulty(button, map);
  });
  button.addEventListener('pointerleave', event => {
    if (difficultyAnchor === button) scheduleDifficultyClose(event);
  });
  button.addEventListener('click', event => {
    event.preventDefault();
    if (event.pointerType === 'mouse' && event.detail > 0) return;
    if (difficultyAnchor === button) {
      difficultyPanel.hidePopover();
      return;
    }
    showDifficulty(button, map);
    difficultyPanel.focus({ preventScroll: true });
  });
  return button;
}

function gambleFlag(map) {
  const flag = element('span', map.gamble ?? 'Unknown');
  flag.className = map.gamble === 'Gamble' ? 'bad' : map.gamble === 'Roll-sensitive' ? 'caution' : '';
  if (map.gambleReason) flag.title = map.gambleReason;
  return flag;
}

function percent(value) {
  return value == null ? null : number.format(value) + '%';
}

function observedVariants(map) {
  return map.variants?.join(', ') || null;
}

function rangeHigh(map) {
  return map.value != null && map.priceHigh > map.value ? map.priceHigh : null;
}

function valueBasis(map) {
  if (map.value == null) return map.rewardPriceBasis ?? null;
  if (map.manual) return 'Manual foil price';
  return mode === 'live' ? map.rewardPriceBasis ?? 'Regular unique estimate' : 'Demo price';
}

const columns = [
  { id: 'map', label: 'Map', show: true, read: mapName, sortValue: map => map.name },
  { id: 'reward', label: 'Reward', show: true, read: rewardName },
  { id: 'gamble', label: 'Reward risk', show: true, read: gambleFlag },
  { id: 'cost', label: 'Map cost', show: true, read: map => divines(map.cost) },
  { id: 'value', label: 'Reward value', show: true, descending: true, read: map => {
    const value = element('span', divines(map.value));
    const checked = map.rewardPriceCheckedAt ? 'Checked ' + new Date(map.rewardPriceCheckedAt).toLocaleString('en-US') : null;
    const basis = [valueBasis(map), map.referenceVariant, checked].filter(Boolean).join(' · ');
    if (basis) value.title = basis;
    return value;
  } },
  { id: 'profit', label: 'Profit', show: true, descending: true, read: map => {
    const value = element('span', divines(map.profit));
    value.className = map.profit > 0 ? 'good' : map.profit < 0 ? 'bad' : '';
    return value;
  } },
  { id: 'roi', label: 'ROI', show: true, descending: true, read: map => percent(map.roi) },
  { id: 'difficulty', label: 'Difficulty', show: true, read: difficultyDetails, sortValue: map => map.score },
  { id: 'listingCount', label: 'Map listings', show: true, descending: true },
  { id: 'rewardBase', label: 'Item base' },
  { id: 'rewardCategory', label: 'Item category' },
  { id: 'rewardFinish', label: 'Reward finish' },
  { id: 'requiredLevel', label: 'Required character level' },
  { id: 'gambleReason', label: 'Risk reason' },
  { id: 'variants', label: 'Observed variants', read: observedVariants, sortValue: observedVariants },
  { id: 'referenceVariant', label: 'Priced variant' },
  { id: 'priceRange', label: 'Observed reward price range', descending: true, sortValue: rangeHigh,
    read: map => rangeHigh(map) == null ? null : number.format(map.value) + '–' + divines(map.priceHigh) },
  { id: 'rewardListings', label: 'Reward listings', descending: true, read: map => map.rewardListingCount,
    sortValue: map => map.rewardListingCount },
  { id: 'rewardObservations', label: 'Reward observations', descending: true },
  { id: 'rewardWeek', label: 'Reward 7d change', descending: true, read: map => percent(map.rewardWeek) },
  { id: 'mapObservations', label: 'Map observations', descending: true },
  { id: 'mapWeek', label: 'Map 7d change', descending: true, read: map => percent(map.mapWeek) },
  { id: 'chaosCost', label: 'Map cost (chaos)' },
  { id: 'voided', label: 'Void', descending: true, read: map => map.score === null ? 'Unknown' : map.voided ? 'Detected' : 'Not detected',
    sortValue: map => map.score === null ? null : Number(map.voided) },
  { id: 'modCount', label: 'Known mods', read: map => map.score === null ? null : map.mods.length,
    sortValue: map => map.score === null ? null : map.mods.length },
  { id: 'valueBasis', label: 'Reward price basis', read: valueBasis, sortValue: valueBasis },
];

let sortColumn = columns.find(column => column.id === 'profit');
const difficultyColumn = columns.find(column => column.id === 'difficulty');
let ascending = !sortColumn.descending;

const defaultColumns = columns.filter(column => column.show).map(column => column.id);
const columnKey = 'valdo-observatory-columns-v1';
let visibleColumns = new Set(defaultColumns);
try {
  const stored = JSON.parse(localStorage.getItem(columnKey));
  if (Array.isArray(stored)) visibleColumns = new Set(['map', ...stored]);
} catch {}

function columnOptions() {
  $('column-options').replaceChildren(...columns.filter(column => column.id !== 'map').map(column => {
    const label = element('label');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = visibleColumns.has(column.id);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) visibleColumns.add(column.id);
      else visibleColumns.delete(column.id);
      saveColumns();
    });
    label.append(checkbox, column.label);
    return label;
  }));
}

function saveColumns() {
  try { localStorage.setItem(columnKey, JSON.stringify([...visibleColumns])); } catch {}
  render();
}

columnOptions();
$('reset-columns').addEventListener('click', () => {
  visibleColumns = new Set(defaultColumns);
  columnOptions();
  saveColumns();
});

function updateLimitControl(id, end, position, units) {
  const slider = $(id);
  const exact = $(id + '-limit');
  const limit = limits[id];
  slider.max = end;
  slider.value = position;
  slider.setAttribute('aria-valuetext', limit === Infinity ? 'No limit' : `${limit} ${units}`);
  const fill = 100 * (position - Number(slider.min)) / (end - Number(slider.min));
  slider.style.setProperty('--range-fill', fill + '%');
  if (document.activeElement !== exact) exact.value = limit === Infinity ? '' : String(limit);
}

const weightsKey = 'valdo-difficulty-weights-v1';
const weights = { defaults: new Map(), modifiers: new Map(), excludedGroups: new Set(), excludedModifiers: new Set() };
try {
  const stored = JSON.parse(localStorage.getItem(weightsKey));
  for (const kind of ['defaults', 'modifiers']) {
    if (!Array.isArray(stored?.[kind])) continue;
    for (const entry of stored[kind]) {
      if (Array.isArray(entry) && typeof entry[0] === 'string' && isWeight(entry[1])) {
        weights[kind].set(entry[0], entry[1]);
      }
    }
  }
  for (const kind of ['excludedGroups', 'excludedModifiers']) {
    if (!Array.isArray(stored?.[kind])) continue;
    for (const key of stored[kind]) {
      if (typeof key === 'string' && key) weights[kind].add(key);
    }
  }
  if ((stored?.version ?? 1) < 2) {
    const previousDefault = weights.defaults.get(unrecognized);
    for (const group of additionalGroups) {
      if (previousDefault !== undefined && !weights.defaults.has(group)) weights.defaults.set(group, previousDefault);
      if (weights.excludedGroups.has(unrecognized)) weights.excludedGroups.add(group);
    }
  }
} catch {}

function saveWeights({ resort = false } = {}) {
  if (resort && sortColumn !== difficultyColumn) {
    sortColumn = difficultyColumn;
    ascending = true;
  }
  try {
    const settings = Object.fromEntries(Object.entries(weights).map(([key, values]) => [key, [...values]]));
    localStorage.setItem(weightsKey, JSON.stringify({ version: 2, ...settings }));
    $('weight-status').textContent = 'Difficulty settings saved in this browser.';
  } catch {
    $('weight-status').textContent = 'Weights updated for this session. Browser storage is unavailable.';
  }
  renderRanking();
}

function setExclusion(exclusions, key, checked) {
  if (checked) exclusions.add(key);
  else exclusions.delete(key);
  saveWeights();
}

function renderDefaultWeights() {
  $('weight-defaults').replaceChildren(...[...defaultWeights].map(([group, points]) => {
    const label = element('label', group);
    const input = element('input');
    input.type = 'number';
    input.min = '0';
    input.max = '10';
    input.step = '1';
    input.required = true;
    input.value = weights.defaults.get(group) ?? points;
    input.addEventListener('input', () => {
      const value = input.valueAsNumber;
      if (!isWeight(value)) return;
      if (value === points) weights.defaults.delete(group);
      else weights.defaults.set(group, value);
      saveWeights({ resort: true });
      renderModifierRows();
    });
    input.addEventListener('blur', () => {
      if (isWeight(input.valueAsNumber)) return;
      input.value = weights.defaults.get(group) ?? points;
      $('weight-status').textContent = 'Enter a whole number from 0 to 10.';
    });
    label.append(input);
    const exclude = element('input');
    exclude.type = 'checkbox';
    exclude.checked = weights.excludedGroups.has(group);
    exclude.setAttribute('aria-label', 'Hide maps with ' + group);
    exclude.addEventListener('change', () => {
      setExclusion(weights.excludedGroups, group, exclude.checked);
      renderModifierRows();
    });
    const hideLabel = element('label');
    hideLabel.className = 'weight-hide';
    hideLabel.append(exclude, 'Hide maps');
    const field = element('div');
    field.append(label, hideLabel);
    return field;
  }));
}

const weightSettings = $('weight-settings');
const modifierGroup = $('weight-group');
const customizedOnly = $('weight-customized');
let modifierIndex = [];

function modifierRow({ key, mod, group, count }) {
  const row = element('li');
  const name = element('div');
  const text = element('strong', mod);
  const groupHidden = weights.excludedGroups.has(group);
  const metadata = element('small', `${group} · ${count} ${count === 1 ? 'map' : 'maps'}${groupHidden ? ' · Group hidden' : ''}`);
  name.append(text, metadata);

  const points = element('input');
  points.type = 'number';
  points.min = '0';
  points.max = '10';
  points.step = '1';
  points.required = true;
  points.value = modifierWeight(mod, weights).points;
  points.setAttribute('aria-label', 'Points for ' + mod);
  const pointsLabel = element('label', 'Points');
  pointsLabel.append(points);

  const exclude = element('input');
  exclude.type = 'checkbox';
  exclude.checked = weights.excludedModifiers.has(key);
  exclude.setAttribute('aria-label', 'Hide maps with ' + mod);
  const excludeLabel = element('label');
  excludeLabel.className = 'weight-hide';
  excludeLabel.append(exclude, 'Hide maps');

  const reset = element('button', 'Use default');
  reset.type = 'button';
  reset.disabled = !weights.modifiers.has(key);
  reset.setAttribute('aria-label', 'Use default points for ' + mod);
  points.addEventListener('input', () => {
    if (!isWeight(points.valueAsNumber)) return;
    weights.modifiers.set(key, points.valueAsNumber);
    reset.disabled = false;
    saveWeights({ resort: true });
  });
  points.addEventListener('blur', () => {
    if (isWeight(points.valueAsNumber)) return;
    points.value = modifierWeight(mod, weights).points;
    $('weight-status').textContent = 'Enter a whole number from 0 to 10.';
  });
  exclude.addEventListener('change', () => {
    setExclusion(weights.excludedModifiers, key, exclude.checked);
    if (customizedOnly.checked && !exclude.checked && !weights.modifiers.has(key)) renderModifierRows();
  });
  reset.addEventListener('click', () => {
    weights.modifiers.delete(key);
    points.value = modifierWeight(mod, weights).points;
    reset.disabled = true;
    saveWeights({ resort: true });
    if (customizedOnly.checked && !exclude.checked) renderModifierRows();
  });
  const controls = element('div');
  controls.className = 'modifier-row-controls';
  controls.append(pointsLabel, excludeLabel, reset);
  row.append(name, controls);
  return row;
}

const modifierSearchText = text => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function renderModifierRows() {
  const search = modifierSearchText($('weight-search').value).split(' ').filter(Boolean);
  const selectedGroup = modifierGroup.value;
  const matches = modifierIndex.filter(({ key, mod, group }) => {
    if (selectedGroup && group !== selectedGroup) return false;
    if (customizedOnly.checked && !weights.modifiers.has(key) && !weights.excludedModifiers.has(key)) return false;
    const text = modifierSearchText(mod + ' ' + group);
    return search.every(term => text.includes(term));
  });
  $('weight-modifiers').replaceChildren(...matches.map(modifierRow));
  $('weight-count').textContent = matches.length
    ? `${matches.length} of ${modifierIndex.length} modifiers`
    : modifierIndex.length ? 'No matching modifiers.' : 'No modifier data available for these maps.';
}

function updateModifierCatalog(maps) {
  modifierIndex = modifierCatalog(maps);
  const selectedGroup = modifierGroup.value;
  const groups = [...new Set(modifierIndex.map(({ group }) => group))].sort();
  modifierGroup.replaceChildren(new Option('All groups', ''), ...groups.map(group => new Option(group, group)));
  if (groups.includes(selectedGroup)) modifierGroup.value = selectedGroup;
  renderModifierRows();
}

weightSettings.addEventListener('toggle', () => {
  if (weightSettings.open) updateModifierCatalog(currentMaps());
});
$('weight-search').addEventListener('input', renderModifierRows);
modifierGroup.addEventListener('change', renderModifierRows);
customizedOnly.addEventListener('change', renderModifierRows);
$('reset-weights').addEventListener('click', () => {
  for (const settings of Object.values(weights)) settings.clear();
  renderDefaultWeights();
  saveWeights({ resort: true });
  renderModifierRows();
});
renderDefaultWeights();

function currentMaps() {
  const scope = mode === 'demo' ? 'manual' : $('league').value;
  const records = saved.filter(row => row.scope === scope);
  const overridden = new Set(records.map(row => row.name.toLowerCase()));
  return [...rows.filter(row => !overridden.has(row.name.toLowerCase())), ...records];
}

function render() {
  const maps = currentMaps();
  if (weightSettings.open) updateModifierCatalog(maps);
  renderRanking(maps);
}

function renderRanking(maps = currentMaps()) {
  closePreview();
  if (difficultyAnchor) difficultyPanel.hidePopover();
  const evaluatedMaps = maps.map(map => evaluate(map, weights));
  let highestDifficulty = 1;
  for (const map of evaluatedMaps) {
    highestDifficulty = Math.max(highestDifficulty, map.score ?? 1);
  }
  const { budget, max } = limits;
  const budgetPosition = budget === Infinity ? budgetStops.length : budgetStops.findLastIndex(amount => amount <= budget);
  updateLimitControl('budget', budgetStops.length, budgetPosition, 'divines');
  updateLimitControl('max', highestDifficulty + 1, max === Infinity ? highestDifficulty + 1 : Math.min(max, highestDifficulty), 'points');
  const matching = rankEvaluated(evaluatedMaps, {
    query: $('query').value, max, budget,
    hideVoid: $('void').checked, profitable: $('profitable').checked,
    sort: sortColumn.id, sortValue: sortColumn.sortValue, ascending,
    minListings: $('liquid').checked ? 2 : 0, gamble: $('gamble').value,
    weights,
  });
  const active = columns.filter(column => visibleColumns.has(column.id));
  $('headings').replaceChildren(...active.map((column, index) => {
    const heading = element('th');
    heading.scope = 'col';
    if (column === sortColumn) heading.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
    const button = element('button', column.label);
    button.type = 'button';
    button.title = column.id === 'priceRange' ? 'Sort by the upper end of the observed price range' : 'Sort by ' + column.label;
    button.addEventListener('click', () => {
      ascending = column === sortColumn ? !ascending : !column.descending;
      sortColumn = column;
      render();
      $('headings').cells[index].firstElementChild.focus({ preventScroll: true });
    });
    heading.append(button);
    return heading;
  }));
  $('rows').replaceChildren(...matching.slice(0, 150).map(map => {
    const tr = element('tr');
    if (map.voided) tr.className = 'void-map';
    for (const column of active) {
      const cell = element('td');
      const value = column.read ? column.read(map) : map[column.id];
      cell.append(value ?? '—');
      tr.append(cell);
    }
    return tr;
  }));
  $('count').textContent = matching.length ? Math.min(150, matching.length) + ' / ' + matching.length + ' maps shown' : 'No maps match these filters.';
}

async function get(path, method = 'GET') {
  const response = await fetch(path, { method, cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load data');
  return data;
}

async function load({ refresh = false } = {}) {
  const current = ++revision;
  $('refresh').disabled = true;
  $('status').textContent = refresh ? 'Checking for updated prices…' : 'Loading poe.ninja estimates…';
  try {
    if ($('league').disabled) {
      const leagues = await get('/api/leagues');
      if (current !== revision) return;
      if (!leagues.length) throw new Error('No leagues available');
      $('league').replaceChildren(...leagues.map(league => new Option(league.name || league.id, league.id)));
      $('league').disabled = false;
    }
    const league = $('league').value;
    if (mode !== 'live' || displayedLeague !== league) {
      mode = 'live';
      displayedLeague = null;
      rows = [];
      rewardProfiles = {};
      render();
    }
    const data = await get('/api/maps?league=' + encodeURIComponent(league), refresh ? 'POST' : 'GET');
    if (current !== revision) return;
    displayedLeague = league;
    rows = data.maps;
    rewardProfiles = data.rewards ?? {};
    const label = data.stale ? 'Showing saved prices · refresh temporarily unavailable'
      : refresh && data.checked ? 'Checked prices with poe.ninja'
      : refresh && data.checked === false ? 'Showing recently checked prices' : 'poe.ninja estimates';
    marketStatus(data, label, { showNextCheck: data.stale || (refresh && data.checked === false) });
  } catch (error) {
    if (current !== revision) return;
    if ($('league').disabled) {
      mode = 'demo';
      rows = demo;
    }
    const fallback = mode === 'demo' ? ' Demo mode · sample data.' : displayedLeague ? ' Showing the last loaded prices.' : '';
    $('status').textContent = error.message + fallback;
  } finally {
    if (current === revision) {
      $('refresh').disabled = false;
      render();
    }
  }
}

function marketStatus(data, label, { showNextCheck = false } = {}) {
  const incomplete = rows.filter(map => !map.mods.length || map.value == null || map.cost == null).length;
  const tradeUrl = 'https://www.pathofexile.com/trade/search/' + encodeURIComponent($('league').value);
  $('status').textContent = label + ' · ' + new Date(data.fetchedAt).toLocaleString('en-US') +
    (showNextCheck && data.nextRefreshAt > Date.now() ? ' · Next check after ' + new Date(data.nextRefreshAt).toLocaleTimeString('en-US', {
      hour: 'numeric', minute: '2-digit',
    }) : '') +
    (incomplete ? ' · ' + incomplete + ' maps with missing data' : '') +
    (data.categoriesFailed.length ? ' · Some reward categories are unavailable.' : '') + ' · ';
  $('status').append(link('Open Official Trade', tradeUrl));
}

function showSnapshot() {
  mode = 'live';
  rows = snapshot.maps;
  rewardProfiles = snapshot.rewards ?? {};
  $('league').replaceChildren(new Option(snapshot.league.name, snapshot.league.id));
  $('refresh').textContent = 'Show market snapshot';
  marketStatus(snapshot, 'Saved poe.ninja snapshot · prices may have changed');
  render();
}

$('demo').addEventListener('click', () => {
  revision++;
  $('refresh').disabled = false;
  mode = 'demo';
  rows = demo;
  rewardProfiles = {};
  $('status').textContent = 'Demo mode · fictional map names and prices.';
  render();
});
$('refresh').addEventListener('click', () => snapshot ? showSnapshot() : load({ refresh: true }));
$('league').addEventListener('change', () => load());
for (const id of ['budget', 'max']) {
  const slider = $(id);
  const exact = $(id + '-limit');
  slider.addEventListener('input', () => {
    const position = slider.valueAsNumber;
    limits[id] = position === Number(slider.max) ? Infinity : id === 'budget' ? budgetStops[position] : position;
    renderRanking();
  });
  exact.addEventListener('input', () => {
    if (!exact.validity.valid) return;
    limits[id] = exact.value === '' ? Infinity : exact.valueAsNumber;
    renderRanking();
  });
  exact.addEventListener('blur', () => {
    exact.value = limits[id] === Infinity ? '' : String(limits[id]);
  });
}
for (const id of ['query', 'void', 'profitable', 'liquid', 'gamble']) $(id).addEventListener('input', render);

$('entry').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  const fields = new FormData(form);
  const name = fields.get('mapName').trim();
  const reward = fields.get('reward').trim();
  const tradeUrl = fields.get('link').trim();
  if (!name || !reward) {
    $('entry-status').textContent = 'Enter the map name and reward.';
    return;
  }
  if (tradeUrl && !/^https:\/\/www\.pathofexile\.com\/trade\/search\//i.test(tradeUrl)) {
    $('entry-status').textContent = 'Use an official Path of Exile Trade search link.';
    return;
  }
  const scope = mode === 'demo' ? 'manual' : $('league').value;
  const record = { name, reward, scope, manual: true, cost: +fields.get('cost'), value: +fields.get('value'),
    rewardType: fields.get('rewardType').trim() || null, rewardBase: fields.get('rewardBase').trim() || null,
    gamble: fields.get('gamble') || 'Unknown',
    mods: fields.get('mods').split(/\r?\n/).map(mod => mod.trim()).filter(Boolean), link: tradeUrl };
  const next = [...saved.filter(row => row.scope !== scope || row.name.toLowerCase() !== name.toLowerCase()), record];
  try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch {
    $('entry-status').textContent = 'Your browser could not save the entry locally.';
    return;
  }
  saved = next;
  form.reset();
  $('entry-status').textContent = 'Entry saved in this browser.';
  render();
});

if (snapshot) showSnapshot();
else load();

