import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokens } from '../theme/tokens';

const jsonPath = path.resolve(process.cwd(), '../docs/design-tokens.json');
const designTokens = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

describe('design tokens single source of truth', () => {
  it('matches docs/design-tokens.json colors, typography, spacing, radius, layout, density, and motion', () => {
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

    expect(tokens.typography.fontStack).toEqual(designTokens.typography.fontStack);
    expect(tokens.typography.monoStack).toBe(designTokens.typography.monoStack);
    expect(tokens.typography.numericFeatures).toBe(designTokens.typography.numericFeatures);
    expect(tokens.typography.scale).toEqual(designTokens.typography.scale);
  });
});
