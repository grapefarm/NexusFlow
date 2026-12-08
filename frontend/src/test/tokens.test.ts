import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokens } from '../theme/tokens';

const jsonPath = path.resolve(process.cwd(), '../docs/design-tokens.json');
const designTokens = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

describe('design tokens single source of truth', () => {
  it('matches docs/design-tokens.json colors, spacing, radius, layout, density, and motion', () => {
    expect(tokens.color.neutral).toEqual(designTokens.color.neutral);
    expect(tokens.color.accent).toEqual(designTokens.color.accent);

    for (const key of ['success', 'warning', 'danger', 'info'] as const) {
      const { text, bg, border, solid } = designTokens.color.semantic[key];
      expect(tokens.color.semantic[key]).toEqual({ text, bg, border, solid });
    }

    expect(tokens.spacing.base).toBe(designTokens.spacing.base);
    expect(tokens.spacing.muiSpacingUnit).toBe(designTokens.spacing.muiSpacingUnit);
    expect(tokens.radius).toEqual(designTokens.radius);
    expect(tokens.elevation.overlay).toBe(designTokens.elevation.overlay);
    expect(tokens.layout).toEqual(designTokens.layout);
    expect(tokens.density).toEqual(designTokens.density);
    expect(tokens.motion.duration).toEqual(designTokens.motion.duration);
    expect(tokens.motion.easing.standard).toBe(designTokens.motion.easing.standard);
    expect(tokens.typography.numericFeatures).toBe(designTokens.typography.numericFeatures);

    // Typography sizes & lineHeights match JSON; weights map 600 -> 500 and 650 -> 700 for 400/500/700 CJK fonts
    expect(tokens.typography.scale.h1.size).toBe(designTokens.typography.scale.h1.size);
    expect(tokens.typography.scale.h1.lineHeight).toBe(designTokens.typography.scale.h1.lineHeight);
    expect(tokens.typography.scale.h2.size).toBe(designTokens.typography.scale.h2.size);
    expect(tokens.typography.scale.h2.lineHeight).toBe(designTokens.typography.scale.h2.lineHeight);
    expect(tokens.typography.scale.h3.size).toBe(designTokens.typography.scale.h3.size);
    expect(tokens.typography.scale.h3.lineHeight).toBe(designTokens.typography.scale.h3.lineHeight);
    expect(tokens.typography.scale.subtitle1.size).toBe(designTokens.typography.scale.subtitle1.size);
    expect(tokens.typography.scale.subtitle1.lineHeight).toBe(designTokens.typography.scale.subtitle1.lineHeight);
    expect(tokens.typography.scale.body1).toEqual(designTokens.typography.scale.body1);
    expect(tokens.typography.scale.body2).toEqual(designTokens.typography.scale.body2);
    expect(tokens.typography.scale.caption).toEqual(designTokens.typography.scale.caption);
    expect(tokens.typography.scale.button.textTransform).toBe(designTokens.typography.scale.button.textTransform);
  });
});
