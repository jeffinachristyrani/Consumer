/**
 * Generates supabase/seed-scoring.sql from the private answer key + public catalog.
 * Output file (supabase/seed-scoring.sql) is gitignored so answers stay private!
 *
 * Run:
 *   node scripts/generate-supabase-seed.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const cfg = JSON.parse(fs.readFileSync(path.join(root, 'src/data/config.default.json'), 'utf8'));
const pub = JSON.parse(fs.readFileSync(path.join(root, 'src/data/products.public.json'), 'utf8'));
const ak = JSON.parse(fs.readFileSync(path.join(root, 'scripts/private/products.answer-key.json'), 'utf8'));

function sqlText(val) {
  if (val === null || val === undefined) return 'null';
  return `'${String(val).replace(/'/g, "''")}'`;
}

const rows = pub.map((p) => {
  const k = ak[p.sku];
  if (!k) throw new Error(`Missing answer key for SKU ${p.sku}`);
  const mrp = p.mrpPerPack === null || p.mrpPerPack === undefined ? 'null' : p.mrpPerPack;
  const bestBefore = p.bestBefore ? sqlText(p.bestBefore) : 'null';
  return `  (${sqlText(p.sku)}, ${sqlText(p.categoryKey)}, ${sqlText(p.categoryLabel)}, ${sqlText(p.brand)}, ${sqlText(p.productName)}, ${p.packSize}, ${sqlText(p.unit)}, ${mrp}, ${p.sellingPricePerPack}, ${sqlText(p.offerText)}, ${p.packsInOffer}, ${p.totalPaidForOffer}, ${bestBefore}, ${sqlText(k.rating)}, ${k.points}, ${sqlText(k.alertType)}, ${sqlText(k.reason)})`;
});

const sql = [
  '-- SMART CART — Seed Game Config & Product Scoring Table (PRIVATE — DO NOT COMMIT)',
  '-- Run AFTER supabase/schema.sql in Supabase Dashboard -> SQL Editor.',
  '',
  'insert into public.game_config (id, budget, game_date, required_categories, scoring_rules, updated_at)',
  'values (',
  `  'default', ${cfg.defaultMission.budget}, ${sqlText(cfg.gameDate)},`,
  `  ${sqlText(JSON.stringify(cfg.defaultMission.requiredCategories))}::jsonb,`,
  `  ${sqlText(JSON.stringify(cfg.scoring))}::jsonb,`,
  '  now()',
  ')',
  'on conflict (id) do update set',
  '  budget = excluded.budget,',
  '  game_date = excluded.game_date,',
  '  required_categories = excluded.required_categories,',
  '  scoring_rules = excluded.scoring_rules,',
  '  updated_at = now();',
  '',
  'insert into public.product_scoring (',
  '  sku, category_key, category_label, brand, product_name, pack_size, unit,',
  '  mrp_per_pack, selling_price_per_pack, offer_text, packs_in_offer, total_paid_for_offer,',
  '  best_before, rating, points, alert_type, reason',
  ') values',
  rows.join(',\n'),
  'on conflict (sku) do update set',
  '  category_key = excluded.category_key,',
  '  category_label = excluded.category_label,',
  '  brand = excluded.brand,',
  '  product_name = excluded.product_name,',
  '  pack_size = excluded.pack_size,',
  '  unit = excluded.unit,',
  '  mrp_per_pack = excluded.mrp_per_pack,',
  '  selling_price_per_pack = excluded.selling_price_per_pack,',
  '  offer_text = excluded.offer_text,',
  '  packs_in_offer = excluded.packs_in_offer,',
  '  total_paid_for_offer = excluded.total_paid_for_offer,',
  '  best_before = excluded.best_before,',
  '  rating = excluded.rating,',
  '  points = excluded.points,',
  '  alert_type = excluded.alert_type,',
  '  reason = excluded.reason;',
  '',
].join('\n');

const outPath = path.join(root, 'supabase', 'seed-scoring.sql');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, sql, 'utf8');
console.log(`Generated ${outPath} with ${rows.length} product scoring rows.`);
