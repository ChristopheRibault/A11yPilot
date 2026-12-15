import { describe, expect, it } from 'vitest';
import {
  EMPTY_STATEMENT_FIELDS,
  STATEMENT_LIMITS,
  checkStatementFields,
  missingStatementFields,
  type StatementField,
  type StatementFields,
} from './index.ts';
import { requiredFieldsFixture, statementFieldsFixture } from './statement.fixture.ts';

const INVALID_URL =
  'Adresse invalide : saisissez une adresse complète, commençant par https:// ou http://.';

const refused = (overrides: Partial<StatementFields>) =>
  checkStatementFields(statementFieldsFixture(overrides));

describe('checkStatementFields : valeurs fausses refusées (spec 5.6, §4 et §10.2)', () => {
  it('saisie complète, saisie obligatoire seule, saisie vide : acceptées', () => {
    expect(checkStatementFields(statementFieldsFixture())).toEqual([]);
    expect(checkStatementFields(requiredFieldsFixture())).toEqual([]);
    expect(checkStatementFields(EMPTY_STATEMENT_FIELDS)).toEqual([]);
  });

  it.each<StatementField>([
    'siteUrl',
    'strategyUrl',
    'achievementsUrl',
    'actionPlanUrl',
    'contactFormUrl',
  ])('%s : adresse http ou https seulement', (field) => {
    for (const value of [
      'javascript:alert(1)',
      'data:text/html,x',
      'ftp://exemple.fr',
      'exemple',
    ]) {
      expect(refused({ [field]: value }), value).toEqual([{ field, message: INVALID_URL }]);
    }
    expect(refused({ [field]: 'http://exemple.fr/page' })).toEqual([]);
  });

  it.each([
    'accessibilite',
    'a@',
    '@exemple.fr',
    'a b@exemple.fr',
    'a@exemple.fr?bcc=b@exemple.fr',
  ])('adresse électronique refusée : %s', (contactEmail) => {
    expect(refused({ contactEmail })).toEqual([
      {
        field: 'contactEmail',
        message: 'Adresse électronique invalide : saisissez une adresse comme nom@exemple.fr.',
      },
    ]);
  });

  it.each(['15/12/2026', '2026-02-30', '2026-13-01', '2026-1-5'])('date refusée : %s', (value) => {
    expect(refused({ establishedOn: value, updatedOn: '' })).toEqual([
      { field: 'establishedOn', message: 'Date invalide.' },
    ]);
  });

  it('mise à jour avant l’établissement : refusée ; le même jour : acceptée', () => {
    expect(refused({ establishedOn: '2026-12-15', updatedOn: '2026-12-14' })).toEqual([
      {
        field: 'updatedOn',
        message: 'La date de mise à jour précède la date d’établissement.',
      },
    ]);
    expect(refused({ establishedOn: '2026-12-15', updatedOn: '2026-12-15' })).toEqual([]);
  });

  it('textes, éléments et listes trop longs', () => {
    const { text, item, items } = STATEMENT_LIMITS;
    expect(refused({ organisation: 'a'.repeat(text) })).toEqual([]);
    expect(refused({ organisation: 'a'.repeat(text + 1) })).toEqual([
      { field: 'organisation', message: `${text} caractères au plus.` },
    ]);
    expect(refused({ technologies: ['HTML5', 'a'.repeat(item + 1)] })).toEqual([
      { field: 'technologies', message: `Ligne 2 : ${item} caractères au plus.` },
    ]);
    expect(refused({ outOfScope: Array<string>(items + 1).fill('Carte') })).toEqual([
      { field: 'outOfScope', message: `${items} lignes au plus.` },
    ]);
  });

  it('plusieurs erreurs : dans l’ordre du formulaire', () => {
    expect(
      refused({ contactEmail: 'x', siteUrl: 'x', establishedOn: 'x', updatedOn: '' }).map(
        (issue) => issue.field,
      ),
    ).toEqual(['siteUrl', 'establishedOn', 'contactEmail']);
  });
});

describe('missingStatementFields : champs obligatoires (spec 5.6, §4, règle 3)', () => {
  it('rien ne manque : saisie complète, ou champs obligatoires seuls', () => {
    expect(missingStatementFields(statementFieldsFixture())).toEqual([]);
    expect(missingStatementFields(requiredFieldsFixture())).toEqual([]);
  });

  it('saisie vide : les huit champs, dans l’ordre du formulaire', () => {
    expect(missingStatementFields(EMPTY_STATEMENT_FIELDS)).toEqual([
      { field: 'organisation', label: 'organisme' },
      { field: 'siteName', label: 'nom du site' },
      { field: 'siteUrl', label: 'adresse du site' },
      { field: 'auditedBy', label: 'entité qui a réalisé l’audit' },
      { field: 'establishedOn', label: 'date d’établissement' },
      { field: 'technologies', label: 'technologies utilisées' },
      { field: 'testEnvironments', label: 'environnement de test' },
      { field: 'contactEmail', label: 'contact' },
    ]);
  });

  it('audit externe sans nom d’entité : manquant', () => {
    expect(
      missingStatementFields(requiredFieldsFixture({ auditedBy: 'external', auditCompany: '' })),
    ).toEqual([{ field: 'auditCompany', label: 'entité qui a réalisé l’audit' }]);
  });

  it('contact : l’adresse électronique ou le formulaire suffit', () => {
    expect(
      missingStatementFields(
        requiredFieldsFixture({ contactEmail: '', contactFormUrl: 'https://exemple.fr/contact' }),
      ),
    ).toEqual([]);
  });

  it('texte fait d’espaces : manquant', () => {
    expect(missingStatementFields(requiredFieldsFixture({ organisation: '  ' }))).toEqual([
      { field: 'organisation', label: 'organisme' },
    ]);
  });
});
