import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localesDir = path.resolve(__dirname, '../src/i18n/locales');
const languages = ['en', 'zh-TW', 'ja'];

const flatten = (obj, prefix = '') => {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flatten(value, fullKey));
    } else {
      result[fullKey] = value;
    }
  }
  return result;
};

const extractPlaceholders = (text) => {
  if (typeof text !== 'string') return [];
  const matches = text.match(/\{\{\s*[\w.]+\s*\}\}/g) ?? [];
  return matches.map((m) => m.replace(/[\s{}]/g, '')).sort();
};

const dictionaries = {};
for (const lang of languages) {
  const filePath = path.join(localesDir, `${lang}.json`);
  const raw = fs.readFileSync(filePath, 'utf8');
  dictionaries[lang] = flatten(JSON.parse(raw));
}

const baseKeys = Object.keys(dictionaries.en).sort();
let hasError = false;

for (const lang of languages.slice(1)) {
  const targetKeys = Object.keys(dictionaries[lang]).sort();
  const missing = baseKeys.filter((k) => !targetKeys.includes(k));
  const extra = targetKeys.filter((k) => !baseKeys.includes(k));

  if (missing.length > 0) {
    console.error(`[i18n] ${lang}.json is missing keys:`, missing);
    hasError = true;
  }
  if (extra.length > 0) {
    console.error(`[i18n] ${lang}.json has extra keys:`, extra);
    hasError = true;
  }

  for (const key of baseKeys) {
    if (!targetKeys.includes(key)) continue;
    const baseVars = extractPlaceholders(dictionaries.en[key]);
    const targetVars = extractPlaceholders(dictionaries[lang][key]);
    if (JSON.stringify(baseVars) !== JSON.stringify(targetVars)) {
      console.error(`[i18n] Placeholder mismatch for "${key}" in ${lang}.json: expected [${baseVars}], got [${targetVars}]`);
      hasError = true;
    }
  }
}

if (hasError) {
  process.exit(1);
}

console.log(`[i18n] All ${baseKeys.length} keys and interpolation placeholders match across ${languages.join(', ')}.`);
