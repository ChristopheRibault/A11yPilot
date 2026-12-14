import {
  createMemoryArtifactStore,
  loadRgaaReferential,
  openSqliteAuditRepository,
  type AuditRepository,
} from '@a11y-auditor/core/store';
import {
  rateExampleStatuses,
  recordStatuses,
  reportInfoFixture,
  sampleAuditFixture,
  sampleAuditSubset,
} from '@a11y-auditor/core/testing/unit';
import { describe, expect, it, onTestFinished } from 'vitest';
import { testContext } from '../testing.ts';
import { AuditNotFoundError, getAuditOverview, listAudits } from './audits.ts';
import { AuditActionError, createAudit } from './drafts.ts';
import { finishAudit, reopenAudit } from './finish.ts';

// Fin d'audit (spec 5.5, §4, §5.1, §5.3 et §6) : actions, section « Fin d'audit », colonne « Taux ».

const referential = loadRgaaReferential('4.1.2');
const AUDIT_ID = '6f1c3b9e-1d2a-4c55-9a0e-1f2e3d4c5b6a';
const FAILED_ID = '3c4d5e6f-7081-4923-8b4c-5d6e7f809102';
const UNKNOWN_ID = '00000000-0000-4000-8000-00000000ffff';
/** Espace insécable (avant « % »). */
const NBSP = String.fromCodePoint(0xa0);
const EXAMPLE = rateExampleStatuses(referential);

/** Base en mémoire avec l'audit de fixture « à relire » (page-2 non auditable), horloge réglable. */
async function setup() {
  let current = new Date('2026-12-14T09:00:00.000Z');
  const repository: AuditRepository = openSqliteAuditRepository(':memory:', {
    now: () => current,
  });
  onTestFinished(() => repository.close());
  const ctx = testContext(repository);
  await repository.saveAudit({
    id: AUDIT_ID,
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    audit: sampleAuditFixture(referential),
    info: reportInfoFixture(referential),
    artifacts: createMemoryArtifactStore(),
  });
  const setNow = (iso: string) => void (current = new Date(iso));
  return { ctx, repository, setNow };
}

describe('finishAudit et reopenAudit : actions (spec 5.5, §6)', () => {
  it('tout décidé : audit terminé ; reprise : à relire', async () => {
    const { ctx, repository } = await setup();
    recordStatuses(repository, AUDIT_ID, EXAMPLE);
    finishAudit(ctx, AUDIT_ID);
    expect(repository.getAudit(AUDIT_ID)?.status).toBe('done');
    reopenAudit(ctx, AUDIT_ID);
    expect(repository.getAudit(AUDIT_ID)?.status).toBe('review');
  });

  it('critères non testés : « Il reste 37 critères à décider. » ; un seul : singulier', async () => {
    const { ctx, repository } = await setup();
    const statuses = rateExampleStatuses(referential);
    for (const criterion of referential.criteria.slice(0, 37)) {
      delete statuses['page-3'][criterion.id];
    }
    recordStatuses(repository, AUDIT_ID, statuses);
    expect(() => finishAudit(ctx, AUDIT_ID)).toThrow(
      new AuditActionError('Il reste 37 critères à décider.'),
    );
    recordStatuses(repository, AUDIT_ID, {
      'page-3': Object.fromEntries(
        referential.criteria.slice(1, 37).map((criterion) => [criterion.id, 'C' as const]),
      ),
    });
    expect(() => finishAudit(ctx, AUDIT_ID)).toThrow(
      new AuditActionError('Il reste 1 critère à décider.'),
    );
    expect(repository.getAudit(AUDIT_ID)?.status).toBe('review');
  });

  it('aucune page auditée : « Aucune page auditée : rien à terminer. »', async () => {
    const { ctx, repository } = await setup();
    await repository.saveAudit({
      id: FAILED_ID,
      name: 'Office de tourisme',
      audit: sampleAuditSubset(referential, ['page-2']),
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
    expect(() => finishAudit(ctx, FAILED_ID)).toThrow(
      new AuditActionError('Aucune page auditée : rien à terminer.'),
    );
  });

  it('état qui ne permet pas l’action : messages en français', async () => {
    const { ctx, repository } = await setup();
    expect(() => reopenAudit(ctx, AUDIT_ID)).toThrow(
      new AuditActionError('Cet audit n’est pas terminé.'),
    );
    recordStatuses(repository, AUDIT_ID, EXAMPLE);
    finishAudit(ctx, AUDIT_ID);
    expect(() => finishAudit(ctx, AUDIT_ID)).toThrow(
      new AuditActionError('Cet audit n’est pas à relire.'),
    );
    const draft = createAudit(ctx, {
      name: 'Jardin botanique',
      auditor: '',
      noAi: true,
      pages: [{ url: 'https://exemple.fr/jardin', label: '', type: 'autre' }],
    });
    if (!draft.ok) throw new Error('brouillon attendu');
    expect(() => finishAudit(ctx, draft.id)).toThrow(
      new AuditActionError('Cet audit n’est pas à relire.'),
    );
  });

  it('audit inconnu : AuditNotFoundError', async () => {
    const { ctx } = await setup();
    expect(() => finishAudit(ctx, UNKNOWN_ID)).toThrow(AuditNotFoundError);
    expect(() => reopenAudit(ctx, UNKNOWN_ID)).toThrow(AuditNotFoundError);
  });
});

describe('vue d’ensemble : section « Fin d’audit » (spec 5.5, §5.1)', () => {
  const links = {
    finishHref: `/audits/${AUDIT_ID}/terminer`,
    reopenHref: `/audits/${AUDIT_ID}/reprendre`,
    reportHref: `/audits/${AUDIT_ID}/rapport`,
  };

  it('à relire, rien de décidé : critères restants sur le total, pas de bouton, pas de taux', async () => {
    const { ctx } = await setup();
    expect(getAuditOverview(ctx, AUDIT_ID).finish).toEqual({
      remainingLabel: 'Il reste 212 critères à décider sur 212.',
      canFinish: false,
      canReopen: false,
      ...links,
      // Spec UI.4, §5.1 : rapport proposé seulement dès qu'un critère est décidé.
      showReport: false,
      finishedLabel: null,
      rate: null,
    });
  });

  it('à relire, tout décidé : « Tous les critères sont décidés. », bouton « Terminer », toujours pas de taux', async () => {
    const { ctx, repository } = await setup();
    recordStatuses(repository, AUDIT_ID, EXAMPLE);
    expect(getAuditOverview(ctx, AUDIT_ID).finish).toMatchObject({
      remainingLabel: 'Tous les critères sont décidés.',
      canFinish: true,
      canReopen: false,
      finishedLabel: null,
      rate: null,
    });
  });

  it('terminé : date de fin (heure de Paris), taux et niveau, reprise possible', async () => {
    const { ctx, repository, setNow } = await setup();
    recordStatuses(repository, AUDIT_ID, EXAMPLE);
    setNow('2026-12-14T17:00:00.000Z');
    finishAudit(ctx, AUDIT_ID);
    expect(getAuditOverview(ctx, AUDIT_ID).finish).toEqual({
      remainingLabel: null,
      canFinish: false,
      canReopen: true,
      ...links,
      showReport: true,
      finishedLabel: 'Terminé le 14 décembre 2026 à 18:00',
      rate: {
        sentence: `86,7${NBSP}% des critères du RGAA version 4.1.2 sont respectés.`,
        globalLabel: `86,7${NBSP}%`,
        levelLabel: 'Conformité partielle',
        averageLabel: `Taux moyen de conformité des pages : 92,8${NBSP}%`,
        counts: { compliant: 85, failed: 13, notApplicable: 8 },
      },
    });
  });

  it('terminé puis un statut retiré par la CLI : pas de taux, critères restants', async () => {
    const { ctx, repository } = await setup();
    recordStatuses(repository, AUDIT_ID, EXAMPLE);
    finishAudit(ctx, AUDIT_ID);
    repository.recordDecision({ auditId: AUDIT_ID, pageId: 'page-1', criterion: '1.1', to: null });
    expect(getAuditOverview(ctx, AUDIT_ID).finish).toMatchObject({
      remainingLabel: 'Il reste 1 critère à décider sur 212.',
      canFinish: false,
      canReopen: true,
      rate: null,
    });
  });

  it('aucune page auditée : rien à terminer', async () => {
    const { ctx, repository } = await setup();
    await repository.saveAudit({
      id: FAILED_ID,
      audit: sampleAuditSubset(referential, ['page-2']),
      info: reportInfoFixture(referential),
      artifacts: createMemoryArtifactStore(),
    });
    expect(getAuditOverview(ctx, FAILED_ID).finish).toMatchObject({
      remainingLabel: 'Aucune page auditée : rien à terminer.',
      canFinish: false,
      rate: null,
    });
  });

  it('brouillon : pas de section', async () => {
    const { ctx } = await setup();
    const draft = createAudit(ctx, {
      name: 'Jardin botanique',
      auditor: '',
      noAi: true,
      pages: [{ url: 'https://exemple.fr/jardin', label: '', type: 'autre' }],
    });
    if (!draft.ok) throw new Error('brouillon attendu');
    expect(getAuditOverview(ctx, draft.id).finish).toBeNull();
  });
});

describe('liste des audits : colonne « Taux » (spec 5.5, §5.3)', () => {
  it('« — » tant que l’audit n’est pas terminé, même tout décidé ; taux une fois terminé', async () => {
    const { ctx, repository } = await setup();
    expect(listAudits(ctx)[0]?.rateLabel).toBe('—');
    recordStatuses(repository, AUDIT_ID, EXAMPLE);
    expect(listAudits(ctx)[0]?.rateLabel).toBe('—');
    finishAudit(ctx, AUDIT_ID);
    expect(listAudits(ctx)[0]?.rateLabel).toBe(`86,7${NBSP}%`);
    reopenAudit(ctx, AUDIT_ID);
    expect(listAudits(ctx)[0]?.rateLabel).toBe('—');
  });

  it('niveau sous le taux : audit terminé seulement (spec UI.1, §5.1)', async () => {
    const { ctx, repository } = await setup();
    recordStatuses(repository, AUDIT_ID, EXAMPLE);
    expect(listAudits(ctx)[0]?.levelLabel).toBeNull();
    finishAudit(ctx, AUDIT_ID);
    expect(listAudits(ctx)[0]?.levelLabel).toBe('Conformité partielle');
  });

  it('audit terminé entièrement non applicable : « Sans objet »', async () => {
    const { ctx, repository } = await setup();
    const na = Object.fromEntries(referential.criteria.map((c) => [c.id, 'NA' as const]));
    recordStatuses(repository, AUDIT_ID, { 'page-1': na, 'page-3': na });
    finishAudit(ctx, AUDIT_ID);
    expect(listAudits(ctx)[0]).toMatchObject({ rateLabel: 'Sans objet', levelLabel: null });
  });
});
