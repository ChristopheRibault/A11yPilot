import {
  EMPTY_STATEMENT_FIELDS,
  createMemoryArtifactStore,
  loadRgaaReferential,
  openSqliteAuditRepository,
  statementToHtml,
} from '@allytandem/core/store';
import {
  rateExampleStatuses,
  recordStatuses,
  reportInfoFixture,
  requiredFieldsFixture,
  sampleAuditFixture,
  sampleAuditSubset,
  statementFieldsFixture,
} from '@allytandem/core/testing/unit';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testContext } from '../testing.ts';
import { AuditNotFoundError } from './audits.ts';
import { AuditActionError, createAudit } from './drafts.ts';
import {
  STATEMENT_FIELD_IDS,
  getStatementFile,
  getStatementForm,
  getStatementScreen,
  parseStatementForm,
  readStatementForm,
  saveStatementForm,
  type StatementFormFields,
} from './statement.ts';

// Déclaration d'accessibilité (spec 5.6) : formulaire, aperçu, fichier.

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const NEXT_ID = '3c4d5e6f-7081-4923-8b4c-5d6e7f809102';
const UNKNOWN_ID = '00000000-0000-4000-8000-00000000ffff';

/** Deux audits de fixture ; le premier terminé le 14 décembre à 23 h 30 UTC, soit le 15 à Paris. */
async function setup() {
  let current = new Date('2026-12-14T23:30:00.000Z');
  const repository = openSqliteAuditRepository(':memory:', { now: () => current });
  onTestFinished(() => repository.close());
  const ctx = testContext(repository, {
    engine: { name: '@allytandem/core', version: '2.0.0' },
  });
  const finished = async (id: string, audit = sampleAuditFixture(referential)) => {
    await repository.saveAudit({
      id,
      name: 'Médiathèque des Tilleuls',
      auditor: 'Camille',
      audit,
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
    recordStatuses(repository, id, rateExampleStatuses(referential));
    repository.finishAudit(id);
  };
  await finished(AUDIT_ID);
  return { ctx, repository, finished, setNow: (iso: string) => void (current = new Date(iso)) };
}

const formData = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

const blankForm = (overrides: Partial<StatementFormFields> = {}): StatementFormFields => ({
  ...readStatementForm(new FormData()),
  ...overrides,
});

describe('readStatementForm et parseStatementForm (spec 5.6, §4 et §10.2)', () => {
  it('formulaire vide : tout vide, révision 0, accepté', () => {
    const form = readStatementForm(new FormData());
    expect(form.revision).toBe(0);
    expect(
      new Set(Object.keys(STATEMENT_FIELD_IDS).map((key) => form[key as 'organisation'])),
    ).toEqual(new Set(['']));
    expect(parseStatementForm(form)).toEqual({ ok: true, fields: EMPTY_STATEMENT_FIELDS });
  });

  it('valeurs nettoyées : espaces autour, une ligne par élément, lignes vides ignorées', () => {
    const form = readStatementForm(
      formData({
        organisme: '  La Ville des Tilleuls ',
        'site-adresse': ' https://exemple.fr/ ',
        'audit-realise': 'externe',
        'audit-entite': 'l’association Accès Pluriel',
        technologies: 'HTML5\r\n\r\n  CSS  \n',
        revision: '3',
      }),
    );
    expect(form.revision).toBe(3);
    const parsed = parseStatementForm(form);
    if (!parsed.ok) throw new Error('saisie acceptée attendue');
    expect(parsed.fields).toEqual({
      ...EMPTY_STATEMENT_FIELDS,
      organisation: 'La Ville des Tilleuls',
      siteUrl: 'https://exemple.fr/',
      auditedBy: 'external',
      auditCompany: 'l’association Accès Pluriel',
      technologies: ['HTML5', 'CSS'],
    });
  });

  it('valeurs fausses : erreurs reliées aux champs du formulaire, dans l’ordre', () => {
    const parsed = parseStatementForm(
      blankForm({ siteUrl: 'javascript:alert(1)', contactEmail: 'camille' }),
    );
    expect(parsed).toMatchObject({
      ok: false,
      errors: [{ fieldId: 'site-adresse' }, { fieldId: 'contact-courriel' }],
    });
  });

  it('réalisation de l’audit inconnue, révision illisible : ignorées', () => {
    const form = readStatementForm(formData({ 'audit-realise': 'autre', revision: 'x' }));
    expect(form.revision).toBe(0);
    expect(parseStatementForm(form)).toMatchObject({ ok: true, fields: { auditedBy: null } });
  });
});

describe('getStatementForm : valeurs proposées (spec 5.6, §3.2, §5.1 et §10.2)', () => {
  it('premier passage : adresse d’accueil, date de fin d’audit à Paris, outil ; rien d’autre', async () => {
    const { ctx } = await setup();
    const form = getStatementForm(ctx, AUDIT_ID);
    expect(form).toMatchObject({ title: 'Médiathèque des Tilleuls', unavailable: null });
    expect(form.fields).toEqual(
      blankForm({
        siteUrl: 'https://exemple.fr/',
        establishedOn: '2026-12-15',
        tools: 'AllyTandem 0.0.0',
      }),
    );
    // Jamais prérempli : déclarer un navigateur que personne n'a utilisé serait faux.
    expect(form.fields.testEnvironments).toBe('');
    expect(form.sourceNote).toBe(
      'Adresse, date et outil sont proposés d’après l’audit : vérifiez-les avant d’enregistrer.',
    );
  });

  it('échantillon sans page d’accueil : racine du site de la première page auditée', async () => {
    const { ctx, repository } = await setup();
    const subset = sampleAuditSubset(referential, ['page-3']);
    await repository.saveAudit({
      id: NEXT_ID,
      name: 'Jardin botanique',
      audit: subset,
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
    recordStatuses(repository, NEXT_ID, { 'page-3': rateExampleStatuses(referential)['page-3'] });
    repository.finishAudit(NEXT_ID);
    expect(getStatementForm(ctx, NEXT_ID).fields.siteUrl).toBe('https://exemple.fr/');
  });

  it('saisie enregistrée : relue telle quelle, sans note', async () => {
    const { ctx, repository } = await setup();
    repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields: statementFieldsFixture() });
    const form = getStatementForm(ctx, AUDIT_ID);
    expect(form.sourceNote).toBeNull();
    expect(form.fields).toMatchObject({
      organisation: 'La Ville des Tilleuls',
      auditedBy: 'externe',
      establishedOn: '2026-12-15',
      updatedOn: '2027-01-01',
      testEnvironments: 'Firefox et NVDA\nSafari et VoiceOver',
      revision: 1,
    });
  });

  it('autre audit du même site : saisie reprise sauf les dates, outil à la version de l’audit', async () => {
    const { ctx, repository, finished, setNow } = await setup();
    repository.saveStatement({
      auditId: AUDIT_ID,
      revision: 0,
      fields: statementFieldsFixture({ tools: ['Inspecteur de code', 'AllyTandem 1.2.3'] }),
    });
    setNow('2027-03-02T10:00:00.000Z');
    await finished(NEXT_ID);
    const form = getStatementForm(ctx, NEXT_ID);
    expect(form.fields).toMatchObject({
      organisation: 'La Ville des Tilleuls',
      testEnvironments: 'Firefox et NVDA\nSafari et VoiceOver',
      establishedOn: '2027-03-02',
      updatedOn: '',
      tools: 'Inspecteur de code\nAllyTandem 0.0.0',
      revision: 0,
    });
    expect(form.sourceNote).toBe(
      'Saisie reprise de la dernière déclaration de ce site, sauf les dates : vérifiez-la avant d’enregistrer.',
    );
    // Rien n'est enregistré avant « Enregistrer ».
    expect(repository.getStatement(NEXT_ID)).toBeNull();
  });

  it.each([
    'A11Y Auditor',
    // Nom du 15 au 16 décembre 2026.
    'A11yPilot',
  ])(
    'saisie enregistrée sous l’ancien nom « %s » : ligne remplacée, pas doublée',
    async (former) => {
      const { ctx, repository, finished } = await setup();
      repository.saveStatement({
        auditId: AUDIT_ID,
        revision: 0,
        fields: statementFieldsFixture({ tools: [`${former} 0.0.0`, 'Inspecteur de code'] }),
      });
      await finished(NEXT_ID);
      expect(getStatementForm(ctx, NEXT_ID).fields.tools).toBe(
        'AllyTandem 0.0.0\nInspecteur de code',
      );
    },
  );

  it('audit inconnu ou brouillon : AuditNotFoundError', async () => {
    const { ctx } = await setup();
    const draft = createAudit(ctx, {
      name: 'Piscine municipale',
      auditor: '',
      noAi: true,
      pages: [{ url: 'https://exemple.fr/piscine', label: '', type: 'autre' }],
    });
    if (!draft.ok) throw new Error('brouillon attendu');
    for (const id of [UNKNOWN_ID, draft.id]) {
      expect(() => getStatementForm(ctx, id)).toThrow(AuditNotFoundError);
      expect(() => getStatementScreen(ctx, id)).toThrow(AuditNotFoundError);
    }
  });
});

describe('getStatementScreen : aperçu (spec 5.6, §4 et §5)', () => {
  it('rien d’enregistré : aperçu à trous, champs manquants reliés au formulaire, pas de fichier', async () => {
    const { ctx } = await setup();
    const screen = getStatementScreen(ctx, AUDIT_ID);
    expect(screen).toMatchObject({
      title: 'Médiathèque des Tilleuls',
      unavailable: null,
      downloadable: false,
      validityNote: null,
    });
    expect(screen.statement).not.toBeNull();
    const edit = `/audits/${AUDIT_ID}/declaration/modifier`;
    expect(screen.missing).toHaveLength(8);
    expect(screen.missing[0]).toEqual({ label: 'organisme', href: `${edit}#organisme` });
    expect(screen.missing.at(-1)).toEqual({ label: 'contact', href: `${edit}#contact-courriel` });
    expect(getStatementFile(ctx, AUDIT_ID)).toBeNull();
  });

  it('saisie suffisante : fichier identique à l’aperçu, rappel des 3 ans', async () => {
    const { ctx, repository } = await setup();
    repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields: requiredFieldsFixture() });
    const screen = getStatementScreen(ctx, AUDIT_ID);
    expect(screen).toMatchObject({ missing: [], downloadable: true });
    expect(screen.validityNote).toBe(
      'Déclaration à mettre à jour au plus tard le 15 décembre 2029, après une refonte du site, ou dans les 18 mois qui suivent une nouvelle version du RGAA.',
    );
    if (screen.statement === null) throw new Error('aperçu attendu');
    expect(getStatementFile(ctx, AUDIT_ID)).toBe(statementToHtml(screen.statement));
  });

  it('validité comptée depuis la mise à jour', async () => {
    const { ctx, repository } = await setup();
    repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields: statementFieldsFixture() });
    expect(getStatementScreen(ctx, AUDIT_ID).validityNote).toContain('le 1er janvier 2030,');
  });

  it('avertissements : critères sans description, page non auditable', async () => {
    const { ctx } = await setup();
    expect(getStatementScreen(ctx, AUDIT_ID).warnings).toEqual([
      '13 critères non conformes n’ont pas de description : la déclaration n’en donne que l’intitulé.',
      'Échantillon incomplet : 1 page n’a pas pu être auditée (Page 2 · Absente). Elle n’est pas listée dans la déclaration.',
    ]);
  });

  it('relecture reprise : indisponible, saisie gardée ; de nouveau disponible après la fin', async () => {
    const { ctx, repository } = await setup();
    repository.saveStatement({ auditId: AUDIT_ID, revision: 0, fields: requiredFieldsFixture() });
    repository.reopenAudit(AUDIT_ID);
    const message =
      'La déclaration se prépare à partir d’un audit terminé. Celui-ci est en relecture.';
    expect(getStatementScreen(ctx, AUDIT_ID)).toMatchObject({
      unavailable: message,
      statement: null,
      downloadable: false,
    });
    expect(getStatementForm(ctx, AUDIT_ID).unavailable).toBe(message);
    expect(getStatementFile(ctx, AUDIT_ID)).toBeNull();
    repository.finishAudit(AUDIT_ID);
    expect(getStatementScreen(ctx, AUDIT_ID)).toMatchObject({
      unavailable: null,
      downloadable: true,
    });
  });

  it('terminé mais incomplet, ou tout non applicable : indisponible, raison dite', async () => {
    const { ctx, repository } = await setup();
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-1', criterion: '1.1', to: null });
    expect(getStatementScreen(ctx, AUDIT_ID).unavailable).toBe(
      'Des critères restent à décider : reprenez la relecture, puis terminez l’audit.',
    );
    const notYet = (pageId: string) =>
      Object.fromEntries(
        (repository.getAuditReport(AUDIT_ID)?.pages ?? []).flatMap((page) =>
          page.audited && page.id === pageId
            ? page.criteria
                .filter((row) => row.finalStatus !== 'NA')
                .map((row) => [row.criterion, 'NA' as const])
            : [],
        ),
      );
    recordStatuses(repository, AUDIT_ID, {
      'page-1': notYet('page-1'),
      'page-3': notYet('page-3'),
    });
    expect(getStatementScreen(ctx, AUDIT_ID).unavailable).toBe(
      'Tous les critères sont non applicables : sans taux de conformité, pas de déclaration.',
    );
  });
});

describe('saveStatementForm (spec 5.6, §4)', () => {
  it('saisie incomplète : enregistrée', async () => {
    const { ctx, repository } = await setup();
    const form = blankForm({ organisation: 'La Ville des Tilleuls' });
    expect(saveStatementForm(ctx, AUDIT_ID, form)).toEqual({ ok: true });
    expect(repository.getStatement(AUDIT_ID)?.fields.organisation).toBe('La Ville des Tilleuls');
  });

  it('valeur fausse : refusée, rien d’enregistré', async () => {
    const { ctx, repository } = await setup();
    expect(saveStatementForm(ctx, AUDIT_ID, blankForm({ establishedOn: 'x' }))).toEqual({
      ok: false,
      errors: [{ fieldId: 'date-etablissement', message: 'Date invalide.' }],
      conflict: false,
    });
    expect(repository.getStatement(AUDIT_ID)).toBeNull();
  });

  it('modifiée entre-temps : conflit, version enregistrée gardée', async () => {
    const { ctx, repository } = await setup();
    saveStatementForm(ctx, AUDIT_ID, blankForm({ organisation: 'Premier' }));
    expect(saveStatementForm(ctx, AUDIT_ID, blankForm({ organisation: 'Second' }))).toEqual({
      ok: false,
      errors: [],
      conflict: true,
    });
    expect(repository.getStatement(AUDIT_ID)?.fields.organisation).toBe('Premier');
  });

  it('audit en relecture : AuditActionError ; audit inconnu : AuditNotFoundError', async () => {
    const { ctx, repository } = await setup();
    repository.reopenAudit(AUDIT_ID);
    expect(() => saveStatementForm(ctx, AUDIT_ID, blankForm())).toThrow(
      new AuditActionError('Cet audit n’est pas terminé.'),
    );
    expect(() => saveStatementForm(ctx, UNKNOWN_ID, blankForm())).toThrow(AuditNotFoundError);
  });
});
