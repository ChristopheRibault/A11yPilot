import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] =>
  readdirSync(fileURLToPath(new URL(dir, import.meta.url)), { recursive: true, encoding: 'utf8' });

const base = readFileSync(new URL('./base.css', import.meta.url), 'utf8');

/** Sélecteurs de la couche `base` de `base.css` (la remise à zéro ne compte pas). */
const baseLayer = base.slice(base.indexOf('@layer base')).replace(/\/\*[\s\S]*?\*\//g, '');
const selectors = new Set(
  [...baseLayer.matchAll(/([^{}]+)\{/g)].flatMap(([, list]) =>
    (list ?? '')
      .split(',')
      .map((selector) => selector.trim())
      .filter((selector) => selector !== ''),
  ),
);

describe('aucun élément aux styles du navigateur (spec UI.0, §2 et §5.2)', () => {
  it.each([
    'button',
    'input',
    'select',
    'textarea',
    'fieldset',
    'legend',
    'details',
    'summary',
    'h3',
    'h4',
    'ul',
    'ol',
    '.field',
    '.field-error',
    // Spec UI.2, §5.2 : aide d'un champ.
    '.field-hint',
  ])('base.css : règle pour %s', (selector) => {
    const matching = [...selectors].filter(
      (s) => s === selector || s.startsWith(`${selector}:`) || s.startsWith(`${selector}[`),
    );
    expect(matching, `${selector} sans règle`).not.toEqual([]);
  });

  it('variantes des boutons par data-variant', () => {
    for (const variant of ['primary', 'danger']) {
      expect(base).toContain(`[data-variant='${variant}']`);
    }
  });
});

describe('le style vit dans ui/ (spec 5.1, §6.4)', () => {
  it('aucune feuille de style sous app/', () => {
    expect(files('../app/').filter((file) => file.endsWith('.css'))).toEqual([]);
  });

  it('un module CSS par composant', () => {
    const ui = files('./');
    const components = ui.filter((file) => /^[A-Z]\w+\.tsx$/.test(file));
    // Spec UI.1 : PageHeader, ProgressBar, SecondaryLine ; UI.2 : FormSection, FieldGroup,
    // ErrorSummary, FormActions, IconButton (21 au lieu de 13) ; UI.4 : CardGrid, StatusCounts,
    // KeyFigure (24) ; UI.5 : FinalStatusTag, InlineFields, ColumnList (27) ; RowLink (28) ;
    // UI.6 : SplitLayout, ChoiceGroup, ConditionalFields (31) ; UI.7 : SeparatedList,
    // LabelledValue (33).
    expect(components.length).toBe(33);
    // StatusTag n'a pas de style propre : il compose Tag (spec UI.0, §5.3).
    const missing = components.filter(
      (file) => file !== 'StatusTag.tsx' && !ui.includes(file.replace(/\.tsx$/, '.module.css')),
    );
    expect(missing).toEqual([]);
  });
});
