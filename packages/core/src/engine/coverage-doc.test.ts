import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { AXE_RULE_CRITERIA } from '../detectors/static/axe/index.ts';
import { createFakeLlmClient, createLlmBudget, createLlmGateway } from '../llm/index.ts';
import { loadRgaaReferential } from '../referential/index.ts';
import { createStandardDetectors, createStandardSampleDetectors } from './detectors.ts';

// Documentation de la couverture : `docs/couverture.md` (un critère par ligne) et le tableau du README
// (une thématique par ligne) disent la même chose que les détecteurs. Un détecteur ajouté ou modifié
// fait échouer ces tests tant que les deux tableaux ne sont pas mis à jour.

const root = new URL('../../../../', import.meta.url);
const read = (path: string) => readFile(new URL(path, root), 'utf8');

const budget = createLlmBudget(1);
const gateway = createLlmGateway(createFakeLlmClient({ model: 'mini', responses: [] }), {
  budget,
  pricing: { mini: { inputPerMTok: 0, outputPerMTok: 0 } },
});
const pageDetectors = createStandardDetectors({ kind: 'enabled', gateway, budget, cacheDir: null });
const sampleDetectors = createStandardSampleDetectors();
const referential = loadRgaaReferential('4.1.2');
const criteria = referential.criteria.map((criterion) => criterion.id);

/** Détecteurs qui couvrent le critère. */
const coveringIds = (criterion: string) =>
  [...pageDetectors, ...sampleDetectors]
    .filter((detector) => detector.criteria.some((id) => id === criterion))
    .map((detector) => detector.id)
    .sort();

/** Détecteurs qui signalent des défauts d'un critère sans le couvrir : règles axe indicatives, et deux contrôles. */
const hintIds = (criterion: string) =>
  [
    ...(Object.values(AXE_RULE_CRITERIA)
      .flat()
      .some((target) => target.criterion === criterion && target.indicative === true)
      ? ['axe']
      : []),
    ...(criterion === '7.3' ? ['keyboard'] : []),
    ...(criterion === '11.1' ? ['html-checks'] : []),
  ].sort();

/** Cellules des lignes de tableau dont la première cellule convient. */
const tableRows = (markdown: string, first: RegExp) =>
  markdown
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    )
    .filter(([cell]) => cell !== undefined && first.test(cell));

describe('docs/couverture.md : un critère par ligne', () => {
  it('les 106 critères, dans l’ordre du référentiel', async () => {
    const rows = tableRows(await read('docs/couverture.md'), /^\d+\.\d+$/);
    expect(rows.map(([id]) => id)).toEqual(criteria);
  });

  it('mêmes détecteurs que le moteur, constats seuls à part', async () => {
    const rows = tableRows(await read('docs/couverture.md'), /^\d+\.\d+$/);
    const documented = rows.map(([id, , cell = '']) => {
      const names = [...cell.matchAll(/`([a-z-]+)`( \*\(constats seuls\)\*)?/g)];
      const pick = (hint: boolean) =>
        names
          .filter((match) => (match[2] !== undefined) === hint)
          .map((match) => match[1])
          .sort();
      return { id, covering: pick(false), hints: pick(true) };
    });
    expect(documented).toEqual(
      criteria.map((id) => ({ id, covering: coveringIds(id), hints: hintIds(id) })),
    );
  });

  it('chaque détecteur est présenté', async () => {
    const presented = tableRows(await read('docs/couverture.md'), /^`[a-z-]+`$/).map(([id]) => id);
    expect(presented.sort()).toEqual(
      [...pageDetectors, ...sampleDetectors].map((detector) => `\`${detector.id}\``).sort(),
    );
  });
});

describe('README : une thématique par ligne', () => {
  it('chaque critère dans sa colonne : automatique, IA, comparaison des pages, à la main', async () => {
    const rows = tableRows(await read('README.md'), /^\d+\. /);
    const ids = (cell = '') => cell.match(/\d+\.\d+/g) ?? [];
    const covered = (detectors: readonly { criteria: readonly string[] }[], id: string) =>
      detectors.some((detector) => detector.criteria.includes(id));
    const automatic = pageDetectors.filter((detector) => detector.kind !== 'ai');
    const ai = pageDetectors.filter((detector) => detector.kind === 'ai');
    const themes = [...new Set(criteria.map((id) => id.split('.')[0]))];
    expect(rows.map(([, ...cells]) => cells.map((cell) => ids(cell)))).toEqual(
      themes.map((theme) => {
        const own = criteria.filter((id) => id.split('.')[0] === theme);
        return [
          own.filter((id) => covered(automatic, id)),
          own.filter((id) => covered(ai, id)),
          own.filter((id) => covered(sampleDetectors, id)),
          own.filter((id) => coveringIds(id).length === 0),
        ];
      }),
    );
  });

  it('nombre de critères couverts à jour', async () => {
    const total = criteria.filter((id) => coveringIds(id).length > 0).length;
    expect(await read('README.md')).toContain(`**${total} critères sur 106**`);
    expect(await read('docs/couverture.md')).toContain(`**${total} critères sur 106**`);
  });
});
