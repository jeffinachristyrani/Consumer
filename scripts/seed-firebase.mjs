/**
 * SMART CART — Seed Firestore with Configurable Mission/Scoring Rules & Private Answer Key
 *
 * Reads:
 *   - src/data/config.default.json           -> Firestore /config/default
 *   - src/data/products.public.json          -> Firestore /private/answerKey (publicCatalog map)
 *   - scripts/private/products.answer-key.json -> Firestore /private/answerKey (products map)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');

const config = JSON.parse(fs.readFileSync(path.join(root, 'src/data/config.default.json'), 'utf8'));
const publicProducts = JSON.parse(fs.readFileSync(path.join(root, 'src/data/products.public.json'), 'utf8'));
const answerKey = JSON.parse(fs.readFileSync(path.join(root, 'scripts/private/products.answer-key.json'), 'utf8'));

const publicCatalog = {};
for (const item of publicProducts) {
  publicCatalog[item.sku] = item;
}

initializeApp({ credential: applicationDefault() });
const db = getFirestore();

await db.doc('config/default').set({
  gameDate: config.gameDate,
  title: config.defaultMission.title,
  description: config.defaultMission.description,
  budget: config.defaultMission.budget,
  requiredCategories: config.defaultMission.requiredCategories,
  scoring: {
    ...config.scoring,
    onBudgetBonus: 0,
    extraCategoryPenalty: 0,
  },
  allowedEmailDomain: config.allowedEmailDomain,
  updatedAt: new Date().toISOString(),
});

await db.doc('private/answerKey').set({
  products: answerKey,
  publicCatalog,
  updatedAt: new Date().toISOString(),
});

console.log(`Seeded /config/default (budget=₹${config.defaultMission.budget}, ${config.defaultMission.requiredCategories.length} categories).`);
console.log(`Seeded /private/answerKey (${Object.keys(answerKey).length} protected items).`);
