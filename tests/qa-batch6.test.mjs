import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import * as L from '../js/logic.js'; import * as Pn from '../js/pantry.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/recipes.json'), 'utf8'));
const R = L.normalize(raw);
const by = Object.fromEntries(R.map(r => [r.id, r]));
const rawBy = Object.fromEntries(raw.recipes.map(r => [r.id, r]));
const NEW = {
  'dailybis-protein-shakshuka-cottage': "שקשוקה עשירה בחלבון עם קוטג'",
  'dailybis-tuna-tomato-arugula-pasta': 'פסטה מקמח מלא עם טונה, עגבניות שרי ורוקט',
  'dailybis-cottage-rice-cakes-zaatar': "פריכיות עם קוטג', עגבנייה וזעתר",
  'today-banana-date-pb-protein-shake': 'שייק חלבון בננה, תמר וחמאת בוטנים',
  'today-chocolate-banana-protein-pancakes': 'פנקייק שוקולד־בננה חלבון',
  'proteins-coffee-protein-shake': 'שייק חלבון קפה (התרנגול)',
  'avivit-chicken-breast-vegetable-stirfry': 'חזה עוף מוקפץ עם ירקות',
  'nutrola-chicken-spinach-feta-pan': 'מחבת עוף, תרד ופטה',
  'passi-chicken-rice-one-pot': 'חזה עוף עם אורז בסיר אחד',
  'matkonit-ninja-grill-salmon': "סלמון בנינג'ה גריל כמו במסעדות",
};
const NULL_PROTEIN = ['proteins-coffee-protein-shake', 'passi-chicken-rice-one-pot'];
const NULL_ACTIVE = ['today-banana-date-pb-protein-shake', 'proteins-coffee-protein-shake'];
// Mirrors app.js protText (not exported): null protein must not stringify to "null".
const protText = r => r.protein_g == null ? 'לא ידוע' : (r.proteinCalculated ? '≈' : '') + r.protein_g;

test('batch 6: 89 recipes, sources include batch 6, unique ids, names and urls', () => {
  assert.equal(raw.count, 89); assert.equal(raw.recipes.length, 89); assert.equal(R.length, 89);
  assert.ok(raw.sources.includes('recipes-batch6.json'));
  assert.equal(new Set(raw.recipes.map(r => r.id)).size, 89);
  assert.equal(new Set(raw.recipes.map(r => r.name)).size, 89);
  const urls = raw.recipes.map(r => decodeURI(String(r.url || '')).replace(/\/$/, '').toLowerCase());
  assert.equal(new Set(urls).size, 89);
});

test('batch 6: all 10 recipes present and normalize with title, ingredients, steps, labels', () => {
  for (const [id, title] of Object.entries(NEW)) {
    const r = by[id]; assert.ok(r, 'missing ' + id);
    assert.equal(r.title, title);
    assert.ok(r.ingredients.length, id + ' no ingredients after normalize');
    assert.ok(r.steps.length, id + ' no steps');
    assert.equal(typeof L.deviceText(r), 'string');
    assert.match(L.proteinLabel(r), /חלבון:/);
    assert.equal(r.ingredients.length, rawBy[id].ingredients.length, id + ' lost ingredients in normalize');
  }
});

test('batch 6: two recipes keep protein_g null by design; labels do not show null/NaN', () => {
  for (const id of NULL_PROTEIN) {
    assert.equal(rawBy[id].protein_g, null, id + ' raw protein_g');
    assert.equal(by[id].protein_g, null, id + ' normalized protein_g');
    assert.equal(L.proteinLabel(by[id]), 'חלבון: לא ידוע');
    assert.equal(protText(by[id]), 'לא ידוע');
  }
});

test('batch 6: two shakes have null active time; null protein/time render without null/NaN', () => {
  for (const id of NULL_ACTIVE) {
    assert.equal(rawBy[id].active_minutes, null, id + ' raw active_minutes');
    assert.equal(by[id].prepMinutes, null, id + ' normalized prepMinutes');
  }
  const unk = L.unknownPrep(R, { maxPrep: 20 }).map(r => r.id);
  for (const id of NULL_ACTIVE) assert.ok(unk.includes(id), id + ' missing from unknownPrep');
  for (const r of R) {
    const prep = r.prepMinutes == null ? 'לא ידוע' : r.prepMinutes + '′';
    const total = r.totalMinutes == null ? 'לא ידוע' : r.totalMinutes + '′';
    for (const s of [L.proteinLabel(r), String(protText(r)), prep, total, L.deviceText(r)]) {
      assert.doesNotMatch(String(s), /null|NaN/, r.id + ' display ' + s);
    }
  }
});

test('servings never contains the word מנות (UI appends it)', () => {
  const bad = raw.recipes.filter(r => String(r.servings ?? '').includes('מנות')).map(r => r.id);
  assert.deepEqual(bad, []);
});

test('ninja grill salmon maps to grill or ninja_foodi; bake-adaptation banner stays off', () => {
  const s = rawBy['matkonit-ninja-grill-salmon'];
  assert.deepEqual(s.equipment, []);
  assert.deepEqual(s.equipment_any, [['grill', 'ninja_foodi']]);
  assert.equal(s.ninja_bake_adaptation, false);
  const n = by['matkonit-ninja-grill-salmon'];
  assert.equal(L.deviceText(n), "גריל או נינג'ה פודי");
  assert.ok(L.usesDevice(n, 'ninja_foodi'));
  assert.equal(L.filterRecipes([n], { device: 'ninja_foodi' }).length, 1);
});

test('OR ingredient lines use canon_any and empty canon_all', () => {
  const cases = [
    ['dailybis-protein-shakshuka-cottage', '4 עגבניות בשלות', ['עגבנייה', 'עגבניות מרוסקות בקופסה']],
    ['today-banana-date-pb-protein-shake', 'כוס חלב פרה', ['חלב', 'תחליף חלב', 'חלב סויה', 'חלב שקדים']],
    ['avivit-chicken-breast-vegetable-stirfry', 'שמן זית / שמן קנולה', ['שמן זית', 'שמן']],
    ['passi-chicken-rice-one-pot', 'מים רותחים או ציר עוף', ['מים', 'ציר עוף']],
  ];
  for (const [id, needle, any] of cases) {
    const line = rawBy[id].ingredients.find(i => i.text.includes(needle));
    assert.ok(line, id + ' missing line ' + needle);
    assert.deepEqual(line.canon_all, []);
    assert.deepEqual([...line.canon_any].sort(), [...any].sort());
  }
});

test('new canons כרוב, פריכיות אורז, רוקט are in aliases and pantry vocab', () => {
  const aliases = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ingredient-aliases.json'), 'utf8'));
  for (const c of ['כרוב', 'פריכיות אורז', 'רוקט']) {
    assert.equal(aliases.aliases[c], c);
  }
  const A = Pn.loadAliases(aliases);
  assert.ok(Pn.needs(by['dailybis-tuna-tomato-arugula-pasta'], A).flatMap(x => x.alts).includes('רוקט'));
  assert.ok(Pn.needs(by['dailybis-cottage-rice-cakes-zaatar'], A).flatMap(x => x.alts).includes('פריכיות אורז'));
  assert.ok(Pn.needs(by['avivit-chicken-breast-vegetable-stirfry'], A).flatMap(x => x.alts).includes('כרוב'));
  const vocab = new Set(Pn.vocabulary(R, A).map(v => v.name));
  for (const c of ['כרוב', 'פריכיות אורז', 'רוקט']) assert.ok(vocab.has(c), c + ' missing from pantry vocab');
  const health = '/workspace/health/canon_ingredients.json';
  if (fs.existsSync(health)) {
    const canon = new Set(JSON.parse(fs.readFileSync(health, 'utf8')).map(e => e.canon));
    const missing = [];
    for (const rec of raw.recipes) {
      for (const g of rec.ingredients || []) {
        const names = [g.canon, ...(g.canon_all || []), ...(g.canon_any || [])].filter(n => typeof n === 'string' && n.trim());
        for (const n of names) if (!canon.has(n.trim())) missing.push(rec.id + ':' + n);
      }
    }
    assert.deepEqual(missing, []);
  }
});

test('batch 6 QA fix: pancake protein is per pancake (5.6), not whole recipe', () => {
  const r = rawBy['today-chocolate-banana-protein-pancakes'];
  assert.equal(r.protein_g, 5.6);
  assert.equal(r.servings, '8 פנקייקים');
  assert.ok(!/לכל המתכון/.test(r.protein_note));
  assert.equal(by['today-chocolate-banana-protein-pancakes'].protein_g, 5.6);
});

test('no recipe states whole-recipe protein unless servings is 1', () => {
  for (const r of raw.recipes) {
    if (r.protein_note && /לכל המתכון/.test(r.protein_note)) {
      assert.match(String(r.servings ?? ''), /^1$/, r.id + ': protein_note says whole recipe but servings is ' + r.servings);
    }
  }
});
