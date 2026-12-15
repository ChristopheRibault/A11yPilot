import {
  createMemoryArtifactStore,
  loadRgaaReferential,
  openSqliteAuditRepository,
  type AuditRepository,
  AuditStateError,
  type CriterionVerdict,
  type Finding,
  type SampleAudit,
} from '@a11y-auditor/core/store';
import { reportInfoFixture, sampleAuditFixture } from '@a11y-auditor/core/testing/unit';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testContext } from '../testing.ts';
import type { ReviewFormFields } from './review-form.ts';
import {
  FINAL_STATUS_LABELS,
  REVIEW_INTENTS,
  ReviewNotFoundError,
  findingGroups,
  getCriterionScreen,
  getPageGrid,
  nonConformityFromGroup,
  parseGridFilters,
  plainText,
  prefillReview,
  proposalDraft,
  readReviewIntent,
  reviewPaths,
  saveCriterionReview,
  takeFinding,
  takeProposal,
  type GridFilters,
} from './review.ts';
import { AuditNotFoundError } from './audits.ts';
import { findingDetailGroups, type FindingDetailGroup } from './evidence.ts';

// Grille de saisie préremplie (spec 5.3) : fonctions pures, puis services sur une base en mémoire.

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const DRAFT_ID = '00000000-0000-4000-8000-000000000001';
const NO_FILTER: GridFilters = { final: 'tous', proposed: 'toutes' };

/** Verdict d'une page de la fixture de 4.3. */
function fixtureVerdict(pageId: string, criterion: string): CriterionVerdict {
  const page = sampleAuditFixture(referential).pages.find((p) => p.id === pageId);
  if (page?.audit.ok !== true) throw new Error(`page ${pageId} non auditable`);
  const verdict = page.audit.aggregation.verdicts.find((v) => v.criterion === criterion);
  if (verdict === undefined) throw new Error(`critère ${criterion} absent`);
  return verdict;
}

const finding = (overrides: Partial<Finding> & Pick<Finding, 'level'>): Finding => ({
  criterion: '1.1',
  detector: 'axe',
  ruleId: 'image-alt',
  message: 'Image sans alternative',
  evidence: [{ kind: 'element', selector: '#a' }],
  ...overrides,
});

const verdictWith = (
  findings: Finding[],
  proposedStatus: CriterionVerdict['proposedStatus'] = 'non_conforme',
): CriterionVerdict => ({
  criterion: '1.1',
  proposedStatus,
  findings,
  coveredBy: ['axe'],
  failedDetectors: [],
  notApplicableBy: [],
});

/** Formulaire tel que saisi (valeurs par défaut : non testé, rien de saisi). */
const fields = (overrides: Partial<ReviewFormFields> = {}): ReviewFormFields => ({
  status: 'NT',
  reason: '',
  comment: '',
  revision: '0',
  origin: '',
  nonConformities: [],
  ...overrides,
});

const ncFields = (overrides: Partial<ReviewFormFields['nonConformities'][number]> = {}) => ({
  description: 'Saisie de l’auditrice.',
  recommendation: '',
  impact: '',
  quickWin: false,
  source: '',
  ...overrides,
});

describe('plainText : intitulés et tests sans Markdown (spec 5.3, §6.2)', () => {
  it('liens remplacés par leur texte, accents graves retirés, espaces insécables gardées', () => {
    expect(plainText(referential.get('1.1').title)).toBe(
      'Chaque image porteuse d’information a-t-elle une alternative textuelle ?',
    );
    expect(plainText('Chaque image (balise `<img>`) [porteuse](#image) ?')).toBe(
      'Chaque image (balise <img>) porteuse ?',
    );
    expect(plainText('Sans lien.')).toBe('Sans lien.');
  });

  it('aucun intitulé ni test du référentiel ne garde de crochet, de lien ou d’accent grave', () => {
    for (const criterion of referential.criteria) {
      const texts = [criterion.title, ...criterion.tests.flatMap((test) => test.text)];
      for (const text of texts) expect(plainText(text)).not.toMatch(/[[\]`]|\(#/);
    }
  });
});

describe('parseGridFilters (spec 5.3, §6.2)', () => {
  it('valeurs connues reprises ; absentes, inconnues ou répétées : pas de filtre', () => {
    expect(parseGridFilters({})).toEqual(NO_FILTER);
    expect(parseGridFilters({ statut: 'NT', proposition: 'non_conforme' })).toEqual({
      final: 'NT',
      proposed: 'non_conforme',
    });
    for (const statut of ['C', 'NC', 'NA', 'tous']) {
      expect(parseGridFilters({ statut }).final).toBe(statut);
    }
    expect(parseGridFilters({ statut: 'conforme', proposition: 'peut-etre' })).toEqual(NO_FILTER);
    expect(parseGridFilters({ statut: ['C', 'NC'], proposition: ['a_verifier'] })).toEqual(
      NO_FILTER,
    );
  });
});

describe('findingGroups : constats regroupés par règle (spec 5.3, §3.2)', () => {
  it('fixture, critère 1.1 : un groupe, deux constats, recommandation du premier', () => {
    expect(findingGroups(fixtureVerdict('page-1', '1.1'))).toEqual([
      {
        source: 'axe/image-alt',
        detector: 'axe',
        ruleId: 'image-alt',
        level: 'certain',
        message: 'Image sans alternative',
        recommendation: 'Ajouter un attribut alt.',
        count: 2,
        selectors: ['img.logo', '#x'],
      },
    ]);
  });

  it('ordre d’apparition ; niveau « certain » s’il y en a un ; sélecteurs sans doublon ; mesure sans sélecteur', () => {
    const groups = findingGroups(
      verdictWith([
        finding({ level: 'review', ruleId: 'r1', message: 'Premier' }),
        finding({ level: 'review', detector: 'html-checks', ruleId: 'r2', message: 'Autre' }),
        finding({
          level: 'certain',
          ruleId: 'r1',
          recommendation: 'Corriger.',
          evidence: [{ kind: 'element', selector: '#b' }],
        }),
        finding({ level: 'review', ruleId: 'r1' }),
        finding({
          level: 'review',
          ruleId: 'r3',
          evidence: [{ kind: 'measure', name: 'écart', value: 120, unit: 'px' }],
        }),
      ]),
    );
    expect(groups.map((g) => [g.source, g.level, g.count, g.selectors, g.recommendation])).toEqual([
      ['axe/r1', 'certain', 3, ['#a', '#b'], 'Corriger.'],
      ['html-checks/r2', 'review', 1, ['#a'], null],
      ['axe/r3', 'review', 1, [], null],
    ]);
    expect(groups[0]?.message).toBe('Premier');
  });

  it('aucun constat : aucun groupe', () => {
    expect(findingGroups(fixtureVerdict('page-1', '8.2'))).toEqual([]);
  });
});

describe('nonConformityFromGroup : non-conformité rédigée (spec 5.3, §3.2)', () => {
  it('plusieurs éléments : message, « (n éléments) », un sélecteur par ligne ; impact vide', () => {
    const [group] = findingGroups(fixtureVerdict('page-1', '1.1'));
    expect(nonConformityFromGroup(group!)).toEqual({
      description: 'Image sans alternative (2 éléments)\nimg.logo\n#x',
      recommendation: 'Ajouter un attribut alt.',
      impact: null,
      quickWin: false,
      source: 'axe/image-alt',
    });
  });

  it('un seul élément : pas de décompte ; sans sélecteur : message seul', () => {
    const [trap] = findingGroups(fixtureVerdict('page-1', '12.9'));
    expect(nonConformityFromGroup(trap!)).toMatchObject({
      description: 'Piège au clavier\n#piege',
      recommendation: null,
      source: 'keyboard/keyboard-trap',
    });
    const [moved] = findingGroups(fixtureVerdict('page-1', '12.2'));
    expect(nonConformityFromGroup(moved!).description).toBe('Menu déplacé');
  });

  it('5 sélecteurs au plus ; décompte de tous les constats', () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      finding({ level: 'certain', evidence: [{ kind: 'element', selector: `#e${i}` }] }),
    );
    const [group] = findingGroups(verdictWith(many));
    expect(nonConformityFromGroup(group!).description).toBe(
      'Image sans alternative (8 éléments)\n#e0\n#e1\n#e2\n#e3\n#e4',
    );
  });

  it('description et recommandation coupées aux limites de la saisie (2 000 caractères)', () => {
    const [group] = findingGroups(
      verdictWith([
        finding({ level: 'certain', message: 'm'.repeat(2500), recommendation: 'r'.repeat(2500) }),
      ]),
    );
    const draft = nonConformityFromGroup(group!);
    expect(draft.description.length).toBeLessThanOrEqual(2000);
    expect(draft.recommendation?.length).toBeLessThanOrEqual(2000);
  });
});

describe('proposalDraft : reprise de la proposition (spec 5.3, §3.1)', () => {
  it('non conforme : NC, une non-conformité par règle ayant un constat certain', () => {
    const draft = proposalDraft(
      verdictWith([
        finding({ level: 'certain', ruleId: 'r1' }),
        finding({ level: 'review', ruleId: 'r2' }),
        finding({ level: 'ai', detector: 'ai-image-alt', ruleId: 'r3' }),
        finding({ level: 'certain', detector: 'html-checks', ruleId: 'r4' }),
      ]),
    );
    expect(draft?.status).toBe('NC');
    expect(draft?.nonConformities.map((n) => n.source)).toEqual(['axe/r1', 'html-checks/r4']);
  });

  it('fixture 1.1 : NC et la non-conformité rédigée du groupe', () => {
    const verdict = fixtureVerdict('page-1', '1.1');
    expect(proposalDraft(verdict)).toEqual({
      status: 'NC',
      nonConformities: [nonConformityFromGroup(findingGroups(verdict)[0]!)],
    });
  });

  it('non applicable : NA, aucune non-conformité', () => {
    expect(proposalDraft(fixtureVerdict('page-1', '5.1'))).toEqual({
      status: 'NA',
      nonConformities: [],
    });
  });

  it.each([
    ['à vérifier', '3.2'],
    ['à vérifier (IA)', '6.1'],
    ['aucun problème détecté : jamais « Conforme »', '8.2'],
    ['non évalué', '10.11'],
  ])('%s : pas de reprise (null)', (_, criterion) => {
    expect(proposalDraft(fixtureVerdict('page-1', criterion))).toBeNull();
  });
});

describe('takeProposal et takeFinding : formulaire prérempli (spec 5.3, §6.3 et §9)', () => {
  const verdict11 = fixtureVerdict('page-1', '1.1');
  /** Non-conformité rédigée du 1.1, telle qu'elle apparaît dans le formulaire. */
  const drafted = () => {
    const draft = nonConformityFromGroup(findingGroups(verdict11)[0]!);
    return {
      description: draft.description,
      recommendation: draft.recommendation ?? '',
      impact: '',
      quickWin: false,
      source: draft.source ?? '',
    };
  };

  it('reprise : statut et origine repris, non-conformité ajoutée, saisies gardées', () => {
    const result = takeProposal(
      fields({ comment: 'Gardé.', reason: 'Motif.', nonConformities: [ncFields()] }),
      verdict11,
    );
    expect(result).toEqual(
      fields({
        status: 'NC',
        origin: 'proposition',
        comment: 'Gardé.',
        reason: 'Motif.',
        nonConformities: [ncFields(), drafted()],
      }),
    );
  });

  it('reprise : lignes vides retirées ; source déjà présente non reprise', () => {
    const blank = ncFields({ description: '' });
    expect(takeProposal(fields({ nonConformities: [blank] }), verdict11).nonConformities).toEqual([
      drafted(),
    ]);
    const already = ncFields({ description: 'Réécrite.', source: 'axe/image-alt' });
    expect(takeProposal(fields({ nonConformities: [already] }), verdict11).nonConformities).toEqual(
      [already],
    );
  });

  it('reprise d’une proposition « non applicable » : NA, non-conformités saisies gardées', () => {
    const result = takeProposal(
      fields({ nonConformities: [ncFields()] }),
      fixtureVerdict('page-1', '5.1'),
    );
    expect(result).toMatchObject({ status: 'NA', origin: 'proposition' });
    expect(result.nonConformities).toEqual([ncFields()]);
  });

  it('reprise impossible (proposition sans statut repris) : formulaire inchangé', () => {
    const before = fields({ status: 'C', comment: 'x' });
    expect(takeProposal(before, fixtureVerdict('page-1', '8.2'))).toEqual(before);
  });

  it('reprise d’un constat : ajouté à la suite, statut et origine inchangés ; source inconnue ou déjà là : rien', () => {
    const verdict = fixtureVerdict('page-1', '6.1');
    const result = takeFinding(fields({ status: 'C' }), verdict, 'ai-link/ai-link-not-explicit');
    expect(result.status).toBe('C');
    expect(result.origin).toBe('');
    expect(result.nonConformities).toEqual([
      expect.objectContaining({
        source: 'ai-link/ai-link-not-explicit',
        recommendation: 'Proposition de l’IA : « Lire l’article »',
      }),
    ]);
    expect(takeFinding(result, verdict, 'ai-link/ai-link-not-explicit')).toEqual(result);
    expect(takeFinding(result, verdict, 'axe/inconnue')).toEqual(result);
  });
});

describe('readReviewIntent (spec 5.3, §6.3)', () => {
  const form = (intent?: string) => {
    const data = new FormData();
    if (intent !== undefined) data.set('intent', intent);
    return data;
  };

  it('boutons du formulaire', () => {
    expect(readReviewIntent(form(REVIEW_INTENTS.save))).toEqual({ kind: 'save', next: false });
    expect(readReviewIntent(form(REVIEW_INTENTS.saveNext))).toEqual({ kind: 'save', next: true });
    expect(readReviewIntent(form(REVIEW_INTENTS.add))).toEqual({ kind: 'add-non-conformity' });
    expect(readReviewIntent(form(REVIEW_INTENTS.takeProposal))).toEqual({
      kind: 'take-proposal',
    });
    expect(readReviewIntent(form('reprendre-constat:axe/image-alt'))).toEqual({
      kind: 'take-finding',
      source: 'axe/image-alt',
    });
    // Spec UI.6, §5.1.
    expect(readReviewIntent(form(`${REVIEW_INTENTS.remove}2`))).toEqual({
      kind: 'remove-non-conformity',
      index: 2,
    });
  });

  it('absente, inconnue ou constat sans source : enregistrer (touche Entrée)', () => {
    for (const intent of [
      undefined,
      'autre',
      'reprendre-constat:',
      REVIEW_INTENTS.remove,
      `${REVIEW_INTENTS.remove}-1`,
      `${REVIEW_INTENTS.remove}x`,
    ]) {
      expect(readReviewIntent(form(intent))).toEqual({ kind: 'save', next: false });
    }
  });
});

// --- Services sur une base ---

/**
 * Fixture dont l'exécution axe de page-1 a d'autres constats. Les constats d'un verdict sont relus
 * depuis les exécutions ; le statut proposé enregistré (non conforme pour 1.1) ne change pas.
 */
function auditWithAxeFindings(change: (findings: Finding[]) => Finding[]): SampleAudit {
  const audit = sampleAuditFixture(referential);
  const page = audit.pages[0]?.audit;
  const run = page?.ok === true ? page.runs[0] : undefined;
  if (run?.outcome !== 'succeeded') throw new Error('exécution axe de page-1 attendue');
  run.result.findings = change(run.result.findings);
  return audit;
}

function setup() {
  let current = new Date('2026-12-14T09:00:00.000Z');
  const repository: AuditRepository = openSqliteAuditRepository(':memory:', {
    now: () => current,
  });
  onTestFinished(() => repository.close());
  const ctx = testContext(repository);
  const saveFixture = () =>
    repository.saveAudit({
      id: AUDIT_ID,
      name: 'Médiathèque des Tilleuls',
      auditor: 'Camille',
      audit: sampleAuditFixture(referential),
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
  const setNow = (iso: string) => void (current = new Date(iso));
  return { ctx, repository, saveFixture, setNow };
}

describe('getPageGrid : grille d’une page (spec 5.3, §6.2)', () => {
  it('en-tête : audit, page (libellé), adresse, critères décidés, saisie possible', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    expect(getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER)).toMatchObject({
      auditId: AUDIT_ID,
      auditTitle: 'Médiathèque des Tilleuls',
      auditHref: `/audits/${AUDIT_ID}`,
      // Spec UI.4 et UI.5, §5.1 : titre de carte et type de la page ; avancement chiffré (était
      // `decidedLabel`).
      page: {
        id: 'page-1',
        title: 'Accueil',
        url: 'https://exemple.fr/',
        heading: 'Page 1 · Accueil',
        typeLabel: 'Accueil',
      },
      progress: { decided: 0, total: 106, label: '0 critère décidé sur 106' },
      editable: true,
      filters: NO_FILTER,
      shownCount: 106,
    });
    // Sans libellé ni titre : l'adresse demandée.
    expect(getPageGrid(ctx, AUDIT_ID, 'page-3', NO_FILTER).page).toEqual({
      id: 'page-3',
      title: 'https://exemple.fr/contact?x=1',
      url: 'https://exemple.fr/contact?x=1',
      heading: 'Page 3',
      typeLabel: 'Contact',
    });
  });

  it('13 thématiques dans l’ordre, critères dans l’ordre du référentiel, lignes complètes', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    const grid = getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER);
    expect(grid.themes.map((t) => [t.number, t.title])).toEqual(
      referential.themes.map((t) => [t.number, t.title]),
    );
    expect(grid.themes.flatMap((t) => t.rows.map((r) => r.criterion))).toEqual(
      referential.criteria.map((c) => c.id),
    );
    const row = (id: string) => grid.themes.flatMap((t) => t.rows).find((r) => r.criterion === id);
    expect(row('1.1')).toEqual({
      criterion: '1.1',
      title: plainText(referential.get('1.1').title),
      href: reviewPaths.criterion(AUDIT_ID, 'page-1', '1.1'),
      proposedStatus: 'non_conforme',
      findingsLabel: '2 certains',
      finalStatus: null,
      finalLabel: 'Non testé',
      attachmentCount: 0, // Depuis 5.4.
      attachmentLabel: null, // Spec UI.5, §5.1.
    });
    expect(row('12.9')?.findingsLabel).toBe('1 certain');
    expect(row('3.2')?.findingsLabel).toBe('1 à vérifier');
    expect(row('6.1')?.findingsLabel).toBe('1 de l’IA');
    expect(row('8.2')?.findingsLabel).toBe('Aucun');
  });

  it('décompte mêlé : « 2 certains, 1 à vérifier, 2 de l’IA »', async () => {
    const { ctx, repository } = setup();
    const audit = auditWithAxeFindings((findings) => [
      ...findings,
      finding({ level: 'review', ruleId: 'r2' }),
      finding({ level: 'ai', ruleId: 'r3' }),
      finding({ level: 'ai', ruleId: 'r3' }),
    ]);
    await repository.saveAudit({
      id: AUDIT_ID,
      audit,
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
    const row = getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER)
      .themes.flatMap((t) => t.rows)
      .find((r) => r.criterion === '1.1');
    expect(row?.findingsLabel).toBe('2 certains, 1 à vérifier, 2 de l’IA');
  });

  it('statuts finaux et critères décidés après saisie', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    const save = (criterion: string, status: 'C' | 'NC' | 'NA') =>
      repository.saveReview({
        auditId: AUDIT_ID,
        pageId: 'page-1',
        criterion,
        revision: 0,
        status,
        origin: 'manual',
        comment: null,
        nonConformities: [],
      });
    save('1.1', 'NC');
    save('1.2', 'C');
    const grid = getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER);
    const rows = grid.themes.flatMap((t) => t.rows);
    expect(rows.find((r) => r.criterion === '1.1')).toMatchObject({
      finalStatus: 'NC',
      finalLabel: 'Non conforme',
    });
    expect(rows.find((r) => r.criterion === '1.2')?.finalLabel).toBe('Conforme');
    expect(grid.progress).toEqual({ decided: 2, total: 106, label: '2 critères décidés sur 106' });
  });

  it('filtres : statut final, proposition, les deux ; thématiques vides omises', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    repository.saveReview({
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '1.1',
      revision: 0,
      status: 'NC',
      origin: 'manual',
      comment: null,
      nonConformities: [],
    });
    const shown = (filters: GridFilters) => {
      const grid = getPageGrid(ctx, AUDIT_ID, 'page-1', filters);
      const ids = grid.themes.flatMap((t) => t.rows.map((r) => r.criterion));
      expect(grid.shownCount).toBe(ids.length);
      expect(grid.themes.every((t) => t.rows.length > 0)).toBe(true);
      expect(grid.filters).toEqual(filters);
      return ids;
    };
    expect(shown({ final: 'NC', proposed: 'toutes' })).toEqual(['1.1']);
    expect(shown({ final: 'C', proposed: 'toutes' })).toEqual([]);
    expect(shown({ final: 'tous', proposed: 'non_conforme' })).toEqual(['1.1', '12.9']);
    expect(shown({ final: 'NT', proposed: 'non_conforme' })).toEqual(['12.9']);
    expect(shown({ final: 'tous', proposed: 'non_applicable' })).toEqual(['5.1', '5.2']);
    expect(shown({ final: 'NT', proposed: 'toutes' })).toHaveLength(105);
    const grid = getPageGrid(ctx, AUDIT_ID, 'page-1', { final: 'NC', proposed: 'toutes' });
    expect(grid.themes.map((t) => t.number)).toEqual([1]);
  });

  it('audit inconnu : AuditNotFoundError ; page non auditable ou inconnue : ReviewNotFoundError', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    expect(() => getPageGrid(ctx, 'inconnu', 'page-1', NO_FILTER)).toThrow(AuditNotFoundError);
    expect(() => getPageGrid(ctx, AUDIT_ID, 'page-2', NO_FILTER)).toThrow(ReviewNotFoundError);
    expect(() => getPageGrid(ctx, AUDIT_ID, 'page-9', NO_FILTER)).toThrow(ReviewNotFoundError);
  });

  it('brouillon (aucune page auditée) : ReviewNotFoundError', () => {
    const { ctx, repository } = setup();
    repository.createDraft({
      id: DRAFT_ID,
      name: 'Brouillon',
      plan: { pages: [{ url: 'https://exemple.fr/' }] },
      useAi: false,
      info: reportInfoFixture(referential),
    });
    expect(() => getPageGrid(ctx, DRAFT_ID, 'page-1', NO_FILTER)).toThrow(ReviewNotFoundError);
  });
});

describe('getPageGrid : sommaire, filtres, pages voisines (spec UI.5, §5.1)', () => {
  const saveStatus = (repository: AuditRepository, criterion: string) =>
    repository.saveReview({
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion,
      revision: 0,
      status: 'C',
      origin: 'manual',
      comment: null,
      nonConformities: [],
    });

  it('thématiques : ancre et critères décidés sur l’ensemble de la thématique, filtre compris', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    saveStatus(repository, '1.2');
    saveStatus(repository, '1.3');
    const grid = getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER);
    expect(grid.themes[0]).toMatchObject({
      number: 1,
      anchor: 'thematique-1',
      decided: 2,
      total: 9,
      progressLabel: '2 / 9 décidés',
    });
    expect(grid.themes[1]).toMatchObject({ anchor: 'thematique-2', progressLabel: '0 / 2 décidé' });
    // Filtre : seul le 1.1 est affiché, l'avancement reste celui des 9 critères.
    const filtered = getPageGrid(ctx, AUDIT_ID, 'page-1', {
      final: 'NT',
      proposed: 'non_conforme',
    });
    expect(filtered.themes[0]).toMatchObject({ decided: 2, total: 9 });
    expect(filtered.themes[0]?.rows.map((r) => r.criterion)).toEqual(['1.1']);
  });

  it('filtre actif et adresse « Tout afficher »', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    const all = getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER);
    expect(all.filtered).toBe(false);
    expect(all.resetHref).toBe(reviewPaths.grid(AUDIT_ID, 'page-1'));
    expect(getPageGrid(ctx, AUDIT_ID, 'page-1', { final: 'NC', proposed: 'toutes' }).filtered).toBe(
      true,
    );
    expect(
      getPageGrid(ctx, AUDIT_ID, 'page-1', { final: 'tous', proposed: 'a_verifier' }).filtered,
    ).toBe(true);
  });

  it('pages voisines : pages auditées seulement, dans l’ordre du plan', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    // page-2 n'est pas auditable : la page suivante de page-1 est page-3.
    expect(getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER)).toMatchObject({
      previousPage: null,
      nextPage: { heading: 'Page 3', href: reviewPaths.grid(AUDIT_ID, 'page-3') },
    });
    expect(getPageGrid(ctx, AUDIT_ID, 'page-3', NO_FILTER)).toMatchObject({
      previousPage: { heading: 'Page 1 · Accueil', href: reviewPaths.grid(AUDIT_ID, 'page-1') },
      nextPage: null,
    });
  });
});

/** Ce que le détail ajoute à un groupe de constats. */
const pick = (group: FindingDetailGroup | undefined) => ({
  help: group?.help,
  findings: group?.findings,
});

describe('getCriterionScreen : écran d’un critère (spec 5.3, §6.3)', () => {
  it('critère : thématique, intitulé et tests sans Markdown', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    const screen = getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.1');
    expect(screen.criterion).toEqual({
      id: '1.1',
      themeNumber: 1,
      themeTitle: 'Images',
      title: plainText(referential.get('1.1').title),
      tests: referential.get('1.1').tests.map((test) => ({
        id: test.id,
        lines: test.text.map(plainText),
      })),
    });
    expect(screen).toMatchObject({
      auditId: AUDIT_ID,
      auditTitle: 'Médiathèque des Tilleuls',
      auditHref: `/audits/${AUDIT_ID}`,
      editable: true,
      page: {
        id: 'page-1',
        title: 'Accueil',
        url: 'https://exemple.fr/',
        href: reviewPaths.grid(AUDIT_ID, 'page-1'),
        heading: 'Page 1 · Accueil',
      },
      saveHref: reviewPaths.save(AUDIT_ID, 'page-1', '1.1'),
    });
  });

  it('proposition : statut, détecteurs, groupes (3 sélecteurs au plus), statut repris', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    expect(getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.1').proposal).toEqual({
      status: 'non_conforme',
      coveredBy: ['axe'],
      failedDetectors: [],
      notApplicableBy: [],
      // Depuis 5.4 : chaque groupe porte le détail de ses constats.
      groups: findingGroups(fixtureVerdict('page-1', '1.1')).map((group) => ({
        ...group,
        // Spec UI.7, §3.3 : documentation sur la règle, constats sans répétition.
        ...pick(
          findingDetailGroups(fixtureVerdict('page-1', '1.1').findings, AUDIT_ID).find(
            (detail) => detail.source === group.source,
          ),
        ),
      })),
      proposedFinal: 'NC',
    });
    expect(getCriterionScreen(ctx, AUDIT_ID, 'page-1', '10.11').proposal).toMatchObject({
      status: 'non_evalue',
      failedDetectors: ['reflow'],
      groups: [],
      proposedFinal: null,
    });
    expect(getCriterionScreen(ctx, AUDIT_ID, 'page-1', '5.1').proposal).toMatchObject({
      notApplicableBy: ['dom-inventory'],
      proposedFinal: 'NA',
    });
  });

  it('groupe de plus de 3 éléments : 3 sélecteurs affichés, décompte complet', async () => {
    const { ctx, repository } = setup();
    const audit = auditWithAxeFindings((findings) => [
      ...findings.filter((f) => f.criterion !== '1.1'),
      ...Array.from({ length: 5 }, (_, i) =>
        finding({ level: 'certain', evidence: [{ kind: 'element', selector: `#e${i}` }] }),
      ),
    ]);
    await repository.saveAudit({
      id: AUDIT_ID,
      audit,
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
    const [group] = getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.1').proposal.groups;
    expect(group).toMatchObject({ count: 5, selectors: ['#e0', '#e1', '#e2'] });
  });

  it('saisie enregistrée dans le formulaire ; journal plus récent d’abord, libellés', async () => {
    const { ctx, repository, saveFixture, setNow } = setup();
    await saveFixture();
    const base = {
      auditId: AUDIT_ID,
      pageId: 'page-1',
      criterion: '1.1',
      comment: 'Deux logos.',
      nonConformities: [
        {
          description: 'Logo.',
          recommendation: 'Ajouter alt.',
          impact: 'majeur' as const,
          quickWin: true,
          source: 'axe/image-alt',
        },
      ],
    };
    repository.saveReview({ ...base, revision: 0, status: 'NC', origin: 'proposal' });
    setNow('2026-12-14T10:30:00.000Z');
    repository.saveReview({
      ...base,
      revision: 1,
      status: 'C',
      origin: 'manual',
      reason: 'Logos décoratifs en fait.',
    });
    const screen = getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.1');
    expect(screen.form).toEqual({
      status: 'C',
      reason: '',
      comment: 'Deux logos.',
      revision: '2',
      origin: '',
      nonConformities: [
        {
          description: 'Logo.',
          recommendation: 'Ajouter alt.',
          impact: 'majeur',
          quickWin: true,
          source: 'axe/image-alt',
        },
      ],
    });
    expect(screen.revision).toBe(2);
    // Spec UI.6, §3.9 : décision enregistrée, prête à afficher (lecture seule, conflit).
    expect(screen.stored).toEqual({
      finalStatus: 'C',
      comment: 'Deux logos.',
      nonConformities: [
        {
          description: 'Logo.',
          recommendation: 'Ajouter alt.',
          impactLabel: 'Majeur',
          quickWin: true,
        },
      ],
    });
    // Statut « Conforme » : la non-conformité enregistrée ne compte pas.
    expect(screen.ignoredNonConformities).toBe(1);
    expect(screen.decisions).toEqual([
      {
        dateLabel: '14 décembre 2026 à 11:30',
        fromLabel: 'Non conforme',
        toLabel: 'Conforme',
        originLabel: 'Saisie',
        reason: 'Logos décoratifs en fait.',
      },
      {
        dateLabel: '14 décembre 2026 à 10:00',
        fromLabel: 'Non testé',
        toLabel: 'Non conforme',
        originLabel: 'Reprise de la proposition',
        reason: null,
      },
    ]);
  });

  it('critère non saisi : formulaire vierge (non testé, révision 0), journal vide', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    const screen = getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.2');
    expect(screen.form).toEqual(fields());
    expect(screen).toMatchObject({ revision: 0, ignoredNonConformities: 0, decisions: [] });
    expect(screen.stored).toEqual({ finalStatus: null, comment: null, nonConformities: [] });
  });

  it('précédent et suivant dans l’ordre du référentiel ; aucun avant 1.1 ni après 13.12', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    const path = (criterion: string) => reviewPaths.criterion(AUDIT_ID, 'page-1', criterion);
    expect(getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.1')).toMatchObject({
      previousHref: null,
      nextHref: path('1.2'),
    });
    expect(getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.9')).toMatchObject({
      previousHref: path('1.8'),
      nextHref: path('2.1'),
    });
    expect(getCriterionScreen(ctx, AUDIT_ID, 'page-1', '13.12')).toMatchObject({
      previousHref: path('13.11'),
      nextHref: null,
    });
  });

  it('introuvable : audit (AuditNotFoundError) ; page, critère « ? » ou hors référentiel (ReviewNotFoundError)', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    expect(() => getCriterionScreen(ctx, 'inconnu', 'page-1', '1.1')).toThrow(AuditNotFoundError);
    for (const [pageId, criterion] of [
      ['page-2', '1.1'],
      ['page-1', '?'],
      ['page-1', '14.1'],
      ['page-1', 'abc'],
    ] as const) {
      expect(() => getCriterionScreen(ctx, AUDIT_ID, pageId, criterion)).toThrow(
        ReviewNotFoundError,
      );
    }
  });

  it('libellés des statuts finaux', () => {
    expect(FINAL_STATUS_LABELS).toEqual({
      C: 'Conforme',
      NC: 'Non conforme',
      NA: 'Non applicable',
      NT: 'Non testé',
    });
  });
});

describe('saveCriterionReview : enregistrement (spec 5.3, §5.2 et §7)', () => {
  it('saisie valide : enregistrée, décision écrite, critère suivant indiqué', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    const result = saveCriterionReview(
      ctx,
      AUDIT_ID,
      'page-1',
      '1.1',
      fields({
        status: 'NC',
        reason: '  Confirmé.  ',
        comment: '  Deux images.  ',
        nonConformities: [ncFields({ impact: 'bloquant', quickWin: true })],
      }),
    );
    expect(result).toEqual({
      ok: true,
      decision: true,
      nextHref: reviewPaths.criterion(AUDIT_ID, 'page-1', '1.2'),
    });
    expect(repository.getCriterionReview(AUDIT_ID, 'page-1', '1.1')).toMatchObject({
      finalStatus: 'NC',
      comment: 'Deux images.',
      revision: 1,
      nonConformities: [
        {
          description: 'Saisie de l’auditrice.',
          recommendation: null,
          impact: 'bloquant',
          quickWin: true,
          source: null,
        },
      ],
      decisions: [{ reason: 'Confirmé.', author: 'Camille', origin: 'manual' }],
    });
  });

  it('reprise enregistrée telle quelle : origine « proposition » dans le journal', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    const prefilled = takeProposal(fields(), fixtureVerdict('page-1', '1.1'));
    expect(saveCriterionReview(ctx, AUDIT_ID, 'page-1', '1.1', prefilled)).toMatchObject({
      ok: true,
      decision: true,
    });
    expect(repository.listDecisions(AUDIT_ID)[0]?.origin).toBe('proposal');
  });

  it('reprise puis statut changé par l’auditeur : origine manuelle', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    const prefilled = takeProposal(fields(), fixtureVerdict('page-1', '1.1'));
    saveCriterionReview(ctx, AUDIT_ID, 'page-1', '1.1', { ...prefilled, status: 'C' });
    expect(repository.listDecisions(AUDIT_ID)[0]).toMatchObject({ to: 'C', origin: 'manual' });
  });

  it('statut inchangé : enregistré sans décision', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    expect(
      saveCriterionReview(ctx, AUDIT_ID, 'page-1', '1.1', fields({ comment: 'Note.' })),
    ).toMatchObject({ ok: true, decision: false });
  });

  it('dernier critère : pas de suivant', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    expect(saveCriterionReview(ctx, AUDIT_ID, 'page-1', '13.12', fields())).toMatchObject({
      ok: true,
      nextHref: null,
    });
  });

  it('formulaire invalide : erreurs par champ, rien d’enregistré', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    const result = saveCriterionReview(
      ctx,
      AUDIT_ID,
      'page-1',
      '1.1',
      fields({
        status: 'NC',
        nonConformities: [ncFields({ description: '', recommendation: 'x' })],
      }),
    );
    expect(result).toEqual({
      ok: false,
      errors: [{ fieldId: 'nc-0-description', message: 'Décrivez cette non-conformité.' }],
      conflict: null,
    });
    expect(repository.listDecisions(AUDIT_ID)).toEqual([]);
  });

  it('autre onglet : conflit, révision actuelle rendue, message, rien d’écrasé', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    saveCriterionReview(ctx, AUDIT_ID, 'page-1', '1.1', fields({ comment: 'Premier onglet.' }));
    const result = saveCriterionReview(
      ctx,
      AUDIT_ID,
      'page-1',
      '1.1',
      fields({ status: 'C', comment: 'Second onglet.' }),
    );
    expect(result).toEqual({
      ok: false,
      errors: [
        {
          fieldId: 'statut-C',
          message:
            'Ce critère a été modifié dans un autre onglet. Comparez avec la version enregistrée, puis enregistrez de nouveau.',
        },
      ],
      conflict: { revision: 1 },
    });
    expect(repository.getCriterionReview(AUDIT_ID, 'page-1', '1.1')?.comment).toBe(
      'Premier onglet.',
    );
  });

  it('audit qui n’est plus « à relire » (refus du dépôt) : erreur, rien d’enregistré', async () => {
    const { repository, saveFixture } = setup();
    await saveFixture();
    // L'état « terminé » n'est pas encore atteignable (5.5) : refus simulé par le dépôt.
    const ctx = testContext({
      ...repository,
      saveReview: () => {
        throw new AuditStateError(AUDIT_ID, 'done', 'saisir');
      },
    });
    expect(saveCriterionReview(ctx, AUDIT_ID, 'page-1', '1.1', fields())).toEqual({
      ok: false,
      errors: [{ fieldId: 'statut-C', message: 'Saisie impossible : l’audit n’est pas à relire.' }],
      conflict: null,
    });
  });

  it('introuvable : AuditNotFoundError ; page ou critère : ReviewNotFoundError', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    expect(() => saveCriterionReview(ctx, 'inconnu', 'page-1', '1.1', fields())).toThrow(
      AuditNotFoundError,
    );
    expect(() => saveCriterionReview(ctx, AUDIT_ID, 'page-2', '1.1', fields())).toThrow(
      ReviewNotFoundError,
    );
    expect(() => saveCriterionReview(ctx, AUDIT_ID, 'page-1', '?', fields())).toThrow(
      ReviewNotFoundError,
    );
  });
});

describe('prefillReview : boutons de reprise (spec 5.3, §6.3)', () => {
  it('proposition ou constat repris depuis le verdict enregistré ; rien n’est écrit', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    const taken = prefillReview(ctx, AUDIT_ID, 'page-1', '1.1', fields(), {
      kind: 'take-proposal',
    });
    expect(taken).toEqual(takeProposal(fields(), fixtureVerdict('page-1', '1.1')));
    const finding = prefillReview(ctx, AUDIT_ID, 'page-1', '6.1', fields(), {
      kind: 'take-finding',
      source: 'ai-link/ai-link-not-explicit',
    });
    expect(finding.nonConformities).toHaveLength(1);
    expect(repository.getCriterionReview(AUDIT_ID, 'page-1', '1.1')?.revision).toBe(0);
  });

  it('introuvable : AuditNotFoundError ou ReviewNotFoundError', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    const intent = { kind: 'take-proposal' } as const;
    expect(() => prefillReview(ctx, 'inconnu', 'page-1', '1.1', fields(), intent)).toThrow(
      AuditNotFoundError,
    );
    expect(() => prefillReview(ctx, AUDIT_ID, 'page-2', '1.1', fields(), intent)).toThrow(
      ReviewNotFoundError,
    );
  });
});

describe('grille : preuves de la page, constats hors grille, images (spec 5.4, §4.2, §5, §6.4)', () => {
  it('liens vers la capture pleine page et le DOM rendu de la page', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    expect(getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER).evidence).toEqual({
      screenshotHref: `/audits/${AUDIT_ID}/preuves/page-1/snapshot/capture.png`,
      domHref: `/audits/${AUDIT_ID}/preuves/page-1/snapshot/dom.html`,
    });
    expect(getPageGrid(ctx, AUDIT_ID, 'page-3', NO_FILTER).evidence).toEqual({
      screenshotHref: `/audits/${AUDIT_ID}/preuves/page-3/snapshot/capture.png`,
      domHref: `/audits/${AUDIT_ID}/preuves/page-3/snapshot/dom.html`,
    });
  });

  it('constats hors grille : lien avec leur nombre, absent quand il n’y en a pas', async () => {
    const { ctx, saveFixture } = setup();
    await saveFixture();
    expect(getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER).unmapped).toEqual({
      label: 'Constats hors grille (1)',
      href: `/audits/${AUDIT_ID}/pages/page-1/hors-grille`,
    });
    expect(getPageGrid(ctx, AUDIT_ID, 'page-3', NO_FILTER).unmapped).toBeNull();
  });

  it('nombre d’images par ligne, filtres inchangés', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    for (const criterion of ['1.1', '1.1', '3.2']) {
      repository.addAttachment({
        auditId: AUDIT_ID,
        pageId: 'page-1',
        criterion,
        file: `${ctx.newId()}.png`,
        mediaType: 'image/png',
        size: 10,
        caption: 'Capture de l’auditrice.',
      });
    }
    const rows = getPageGrid(ctx, AUDIT_ID, 'page-1', NO_FILTER).themes.flatMap((t) => t.rows);
    expect(rows.find((r) => r.criterion === '1.1')?.attachmentCount).toBe(2);
    expect(rows.find((r) => r.criterion === '3.2')?.attachmentCount).toBe(1);
    expect(rows.find((r) => r.criterion === '6.1')?.attachmentCount).toBe(0);
    // Spec UI.5, §5.1 : mention sous le statut final, seulement s'il y a des images.
    expect(rows.find((r) => r.criterion === '1.1')?.attachmentLabel).toBe('2 images');
    expect(rows.find((r) => r.criterion === '3.2')?.attachmentLabel).toBe('1 image');
    expect(rows.find((r) => r.criterion === '6.1')?.attachmentLabel).toBeNull();
  });
});

describe('écran d’un critère : détail des constats et images (spec 5.4, §3 et §6.4)', () => {
  it('chaque groupe porte tous ses constats, au-delà des 3 sélecteurs affichés', async () => {
    const { ctx, repository } = setup();
    const audit = auditWithAxeFindings((findings) => [
      ...findings.filter((f) => f.criterion !== '1.1'),
      ...Array.from({ length: 5 }, (_, i) =>
        finding({ level: 'certain', evidence: [{ kind: 'element', selector: `#e${i}` }] }),
      ),
    ]);
    await repository.saveAudit({
      id: AUDIT_ID,
      audit,
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
    const [group] = getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.1').proposal.groups;
    expect(group?.selectors).toHaveLength(3);
    expect(group?.findings).toHaveLength(5);
    expect(group?.findings.map((f) => f.evidence[0])).toEqual(
      Array.from({ length: 5 }, (_, i) => ({ kind: 'element', selector: `#e${i}`, html: null })),
    );
  });

  it('images : adresse, légende en texte de remplacement, date, suppression nommée', async () => {
    const { ctx, repository, saveFixture, setNow } = setup();
    await saveFixture();
    const add = (caption: string) =>
      repository.addAttachment({
        auditId: AUDIT_ID,
        pageId: 'page-1',
        criterion: '1.1',
        file: `${ctx.newId()}.png`,
        mediaType: 'image/png',
        size: 10,
        caption,
      });
    const first = add('Logo du bandeau.');
    setNow('2026-12-14T10:30:00.000Z');
    const second = add('Pied de page.');
    const screen = getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.1');
    expect(screen.attachments).toEqual([
      {
        id: first.id,
        href: `/audits/${AUDIT_ID}/images/${first.id}`,
        alt: 'Logo du bandeau.',
        dateLabel: 'Ajoutée le 14 décembre 2026 à 10:00',
        deleteHref: `/audits/${AUDIT_ID}/pages/page-1/criteres/1.1/images/${first.id}/supprimer`,
        deleteLabel: 'Supprimer l’image : Logo du bandeau.',
      },
      {
        id: second.id,
        href: `/audits/${AUDIT_ID}/images/${second.id}`,
        alt: 'Pied de page.',
        dateLabel: 'Ajoutée le 14 décembre 2026 à 11:30',
        deleteHref: `/audits/${AUDIT_ID}/pages/page-1/criteres/1.1/images/${second.id}/supprimer`,
        deleteLabel: 'Supprimer l’image : Pied de page.',
      },
    ]);
    expect(screen.addAttachmentHref).toBe(`/audits/${AUDIT_ID}/pages/page-1/criteres/1.1/images`);
    expect(screen.canAddAttachment).toBe(true);
    expect(getCriterionScreen(ctx, AUDIT_ID, 'page-1', '3.2').attachments).toEqual([]);
  });

  it('ajout possible seulement « à relire » et sous 10 images', async () => {
    const { ctx, repository, saveFixture } = setup();
    await saveFixture();
    for (let n = 0; n < 10; n++) {
      repository.addAttachment({
        auditId: AUDIT_ID,
        pageId: 'page-1',
        criterion: '1.1',
        file: `${ctx.newId()}.png`,
        mediaType: 'image/png',
        size: 10,
        caption: `Image ${n + 1}`,
      });
    }
    expect(getCriterionScreen(ctx, AUDIT_ID, 'page-1', '1.1').canAddAttachment).toBe(false);
    expect(getCriterionScreen(ctx, AUDIT_ID, 'page-1', '3.2').canAddAttachment).toBe(true);
    // Audit qui n'est plus « à relire » : lecture seule.
    const done = testContext({
      ...repository,
      getCriterionReview: (...args) => {
        const review = repository.getCriterionReview(...args);
        return review === null ? null : { ...review, auditStatus: 'done' };
      },
    });
    expect(getCriterionScreen(done, AUDIT_ID, 'page-1', '3.2').canAddAttachment).toBe(false);
  });
});
