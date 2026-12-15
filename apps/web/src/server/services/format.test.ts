import { describe, expect, it } from 'vitest';
import { quoted } from './format.ts';

describe('quoted (spec UI.3, §5.1)', () => {
  it('guillemets français, espaces insécables à l’intérieur', () => {
    expect(quoted('Jardin botanique')).toBe('« Jardin botanique »');
  });
});
