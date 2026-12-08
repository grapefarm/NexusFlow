import fs from 'node:fs';
import path from 'node:path';

const TARGET_DIRS = ['src/pages', 'src/components'];
const EXTENSIONS = new Set(['.ts', '.tsx']);

const RULES = [
  { name: 'hex literal', regex: /#[0-9a-fA-F]{3,8}\b/g },
  { name: 'rgb/rgba literal', regex: /\brgba?\s*\(/gi },
  { name: 'hsl/hsla literal', regex: /\bhsla?\s*\(/gi },
  { name: 'fontFamily property', regex: /\bfontFamily\b/g },
  { name: 'monospace string literal', regex: /['"]monospace['"]/g },
  { name: 'fontWeight 600 literal', regex: /\bfontWeight\s*[:=]\s*\{?\s*['"`]?600['"`]?\s*\}?/g },
  { name: '600 string literal', regex: /['"`]600['"`]/g },
  { name: 'semibold literal', regex: /\bsemibold\b/gi },
];

const walk = (dir) => {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(full));
    } else if (EXTENSIONS.has(path.extname(entry.name))) {
      files.push(full);
    }
  }
  return files;
};

const violations = [];
for (const dir of TARGET_DIRS) {
  for (const file of walk(dir)) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      for (const rule of RULES) {
        rule.regex.lastIndex = 0;
        const matches = line.match(rule.regex);
        if (matches) {
          for (const match of matches) {
            violations.push(`${file}:${idx + 1} [${rule.name}] ${match}`);
          }
        }
      }
    });
  }
}

if (violations.length > 0) {
  console.error(`[lint:tokens] Found ${violations.length} disallowed token literal(s):`);
  for (const v of violations) {
    console.error(`  ${v}`);
  }
  process.exit(1);
}

console.log('[lint:tokens] Clean: 0 hardcoded color or fontFamily/monospace literals in src/pages and src/components.');
