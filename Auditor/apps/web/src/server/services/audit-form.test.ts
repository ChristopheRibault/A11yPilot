import { loadRgaaReferential, openSqliteAuditRepository, engine } from '@a11y-auditor/core/store';
import { describe, expect, it, onTestFinished } from 'vitest';
import {
  INITIAL_PAGE_ROWS,
  applyRowAction,
  parseRowIntent,
  auditFormFrom,
  emptyAuditForm,
  formRows,
  parseAuditForm,
  readAuditForm,
  type AuditFormFields,
  type AuditFormPage,
} from './audit-form.ts';

const page = (url: string, label = '', type = 'autre'): AuditFormPage => ({ url, label, type });
const blank = (): AuditFormPage => page('');

function fields(overrides: Partial<AuditFormFields> = {}): AuditFormFields {
  return {
    name: 'Médiathèque des Tilleuls',
    auditor: 'Camille',
    noAi: false,
    pages: [page('https://exemple.fr/', 'Accueil', 'accueil'), blank(), blank()],
    ...overrides,
  };
}

describe('emptyAuditForm, formRows (spec 5.2, §6.1)', () => {
  // Spec UI.2, §4 : 3 lignes vides au départ (5 avant).
  it('formulaire vierge : 3 lignes vides de type « autre »', () => {
    expect(INITIAL_PAGE_ROWS).toBe(3);
    expect(emptyAuditForm()).toEqual({
      name: '',
      auditor: '',
      noAi: false,
      pages: [blank(), blank(), blank()],
    });
  });

  it('saisies gardées à leur place, lignes complétées jusqu’à 3', () => {
    const rows = formRows(fields({ pages: [blank(), page('https://exemple.fr/b')] }));
    expect(rows).toEqual([blank(), page('https://exemple.fr/b'), blank()]);
  });

  it('« Ajouter une page » : une ligne de plus, 50 au plus', () => {
    const six = Array.from({ length: 6 }, (_, i) => page(`https://exemple.fr/${i}`));
    expect(formRows(fields({ pages: six }), { addPage: true })).toHaveLength(7);
    expect(formRows(fields({ pages: [] }), { addPage: true })).toHaveLength(4);
    const fifty = Array.from({ length: 50 }, (_, i) => page(`https://exemple.fr/${i}`));
    expect(formRows(fields({ pages: fifty }), { addPage: true })).toHaveLength(50);
  });
});

describe('readAuditForm', () => {
  it('champs nommés, lignes dans l’ordre des numéros, case cochée', () => {
    const data = new FormData();
    data.set('name', ' Site ');
    data.set('auditor', 'Camille');
    data.set('noAi', 'on');
    data.set('page-1-url', 'https://exemple.fr/b');
    data.set('page-1-label', 'B');
    data.set('page-1-type', 'contact');
    data.set('page-0-url', 'https://exemple.fr/a');
    data.set('page-0-type', 'accueil');
    expect(readAuditForm(data)).toEqual({
      name: ' Site ',
      auditor: 'Camille',
      noAi: true,
      pages: [
        page('https://exemple.fr/a', '', 'accueil'),
        page('https://exemple.fr/b', 'B', 'contact'),
      ],
    });
  });

  it('champs absents : vides ; case non cochée ; numéros au-delà de 49 ignorés', () => {
    const data = new FormData();
    data.set('page-2-url', 'https://exemple.fr/c');
    data.set('page-50-url', 'https://exemple.fr/trop');
    expect(readAuditForm(data)).toEqual({
      name: '',
      auditor: '',
      noAi: false,
      pages: [blank(), blank(), page('https://exemple.fr/c')],
    });
  });
});

describe('parseAuditForm : formulaire valide', () => {
  it('brouillon : nom et auditeur coupés, lignes vides ignorées, IA permise', () => {
    const result = parseAuditForm(
      fields({
        name: '  Médiathèque des Tilleuls ',
        auditor: ' Camille ',
        pages: [
          blank(),
          page(' https://exemple.fr/ ', ' Accueil ', 'accueil'),
          blank(),
          page('https://exemple.fr/contact', '', 'contact'),
        ],
      }),
    );
    expect(result).toEqual({
      ok: true,
      draft: {
        name: 'Médiathèque des Tilleuls',
        auditor: 'Camille',
        useAi: true,
        plan: {
          pages: [
            { url: 'https://exemple.fr/', label: 'Accueil', type: 'accueil' },
            { url: 'https://exemple.fr/contact', type: 'contact' },
          ],
        },
      },
    });
  });

  it('auditeur vide : absent ; case cochée : IA non permise', () => {
    const result = parseAuditForm(fields({ auditor: '  ', noAi: true }));
    expect(result).toMatchObject({ ok: true, draft: { useAi: false } });
    expect(result.ok && 'auditor' in result.draft).toBe(false);
  });
});

describe('parseAuditForm : erreurs par champ', () => {
  it.each<[string, Partial<AuditFormFields>, { fieldId: string; message: string }[]]>([
    ['nom vide', { name: '   ' }, [{ fieldId: 'name', message: 'Indiquez le nom de l’audit.' }]],
    [
      'nom trop long',
      { name: 'a'.repeat(201) },
      [{ fieldId: 'name', message: 'Le nom de l’audit ne doit pas dépasser 200 caractères.' }],
    ],
    [
      'auditeur trop long',
      { auditor: 'a'.repeat(101) },
      [
        {
          fieldId: 'auditor',
          message: 'Le nom de l’auditeur ou de l’auditrice ne doit pas dépasser 100 caractères.',
        },
      ],
    ],
    [
      'aucune page',
      { pages: [blank(), blank()] },
      [{ fieldId: 'page-0-url', message: 'Indiquez l’adresse d’au moins une page.' }],
    ],
    [
      'libellé sans adresse',
      { pages: [blank(), page('', 'Contact')] },
      [{ fieldId: 'page-1-url', message: 'Indiquez l’adresse de cette page.' }],
    ],
    [
      'adresse sans protocole',
      { pages: [page('exemple.fr')] },
      [
        {
          fieldId: 'page-0-url',
          message:
            'Adresse invalide : saisissez une adresse complète, commençant par https:// ou http://.',
        },
      ],
    ],
    [
      'protocole refusé',
      { pages: [page('ftp://exemple.fr/')] },
      [
        {
          fieldId: 'page-0-url',
          message:
            'Adresse invalide : saisissez une adresse complète, commençant par https:// ou http://.',
        },
      ],
    ],
    [
      'protocole javascript',
      { pages: [page('javascript:alert(1)')] },
      [
        {
          fieldId: 'page-0-url',
          message:
            'Adresse invalide : saisissez une adresse complète, commençant par https:// ou http://.',
        },
      ],
    ],
    [
      'protocole mailto',
      { pages: [page('mailto:contact@exemple.fr')] },
      [
        {
          fieldId: 'page-0-url',
          message:
            'Adresse invalide : saisissez une adresse complète, commençant par https:// ou http://.',
        },
      ],
    ],
    [
      'même adresse deux fois (numéro de la ligne)',
      { pages: [blank(), page('https://exemple.fr/'), page('https://exemple.fr/')] },
      [{ fieldId: 'page-2-url', message: 'Adresse déjà présente (page 2).' }],
    ],
    [
      'libellé trop long',
      { pages: [page('https://exemple.fr/', 'a'.repeat(201))] },
      [{ fieldId: 'page-0-label', message: 'Le libellé ne doit pas dépasser 200 caractères.' }],
    ],
    [
      'type inconnu',
      { pages: [page('https://exemple.fr/', '', 'blog')] },
      [{ fieldId: 'page-0-type', message: 'Type de page inconnu.' }],
    ],
  ])('%s', (_, overrides, errors) => {
    expect(parseAuditForm(fields(overrides))).toEqual({ ok: false, errors });
  });

  it('plusieurs erreurs : toutes, dans l’ordre du formulaire', () => {
    const result = parseAuditForm(
      fields({ name: '', pages: [page('pas une adresse'), page('https://exemple.fr/', '', 'x')] }),
    );
    expect(result.ok === false && result.errors.map((e) => e.fieldId)).toEqual([
      'name',
      'page-0-url',
      'page-1-type',
    ]);
  });

  it('plus de 50 pages : une seule erreur, sur la 51e', () => {
    const many = Array.from({ length: 52 }, (_, i) => page(`https://exemple.fr/${i}`));
    expect(parseAuditForm(fields({ pages: many }))).toEqual({
      ok: false,
      errors: [{ fieldId: 'page-50-url', message: '50 pages au plus.' }],
    });
  });
});

describe('auditFormFrom', () => {
  // Spec UI.2, §4 : lignes complétées jusqu'à 3 (5 avant).
  it('formulaire prérempli depuis un brouillon (lignes complétées jusqu’à 3)', () => {
    const repository = openSqliteAuditRepository(':memory:');
    onTestFinished(() => repository.close());
    repository.createDraft({
      id: '1d2e3f4a-5b6c-4d7e-8f90-a1b2c3d4e5f6',
      name: 'Site',
      plan: {
        pages: [
          { url: 'https://exemple.fr/', label: 'Accueil', type: 'accueil' },
          { url: 'https://exemple.fr/b' },
        ],
      },
      useAi: false,
      info: { engine, referential: loadRgaaReferential('4.1.2') },
    });
    const audit = repository.getAudit('1d2e3f4a-5b6c-4d7e-8f90-a1b2c3d4e5f6');
    if (audit === null) throw new Error('brouillon absent');
    expect(auditFormFrom(audit)).toEqual({
      name: 'Site',
      auditor: '',
      noAi: true,
      pages: [
        page('https://exemple.fr/', 'Accueil', 'accueil'),
        page('https://exemple.fr/b'),
        blank(),
      ],
    });
  });
});

describe('actions sur les lignes de pages (spec UI.2, §9.3)', () => {
  const a = page('https://exemple.fr/a');
  const b = page('https://exemple.fr/b');
  const c = page('https://exemple.fr/c');

  it.each([
    ['retirer:1', { kind: 'remove', index: 1 }],
    ['monter:0', { kind: 'up', index: 0 }],
    ['descendre:12', { kind: 'down', index: 12 }],
  ] as const)('intention %s', (value, expected) => {
    expect(parseRowIntent(value)).toEqual(expected);
  });

  it.each([
    null,
    '',
    'ajouter-page',
    'retirer:',
    'retirer:-1',
    'retirer:1.5',
    'monter:x',
    'effacer:1',
  ])('intention invalide %s : aucune action', (value) => {
    expect(parseRowIntent(value)).toBeNull();
  });

  it('retirer : les lignes suivantes remontent ; focus sur la ligne qui prend la place', () => {
    expect(applyRowAction(fields({ pages: [a, b, c] }), { kind: 'remove', index: 1 })).toEqual({
      fields: fields({ pages: [a, c] }),
      focusRow: 1,
    });
  });

  it('retirer la dernière ligne : focus sur la précédente', () => {
    expect(applyRowAction(fields({ pages: [a, b, c] }), { kind: 'remove', index: 2 })).toEqual({
      fields: fields({ pages: [a, b] }),
      focusRow: 1,
    });
  });

  it('monter et descendre : lignes échangées ; focus sur la ligne déplacée', () => {
    expect(applyRowAction(fields({ pages: [a, b, c] }), { kind: 'up', index: 2 })).toEqual({
      fields: fields({ pages: [a, c, b] }),
      focusRow: 1,
    });
    expect(applyRowAction(fields({ pages: [a, b, c] }), { kind: 'down', index: 0 })).toEqual({
      fields: fields({ pages: [b, a, c] }),
      focusRow: 1,
    });
  });

  it.each([
    ['première ligne qui monte', { kind: 'up', index: 0 }],
    ['dernière ligne qui descend', { kind: 'down', index: 2 }],
    ['ligne inconnue', { kind: 'remove', index: 7 }],
  ] as const)('%s : sans effet', (_name, action) => {
    expect(applyRowAction(fields({ pages: [a, b, c] }), action)).toEqual({
      fields: fields({ pages: [a, b, c] }),
      focusRow: null,
    });
  });

  it('dernière ligne restante : jamais retirée', () => {
    expect(applyRowAction(fields({ pages: [a] }), { kind: 'remove', index: 0 })).toEqual({
      fields: fields({ pages: [a] }),
      focusRow: null,
    });
  });

  it('formRows sans complément : lignes telles quelles', () => {
    expect(formRows(fields({ pages: [a] }), { pad: false })).toEqual([a]);
    expect(formRows(fields({ pages: [a] }))).toHaveLength(3);
  });
});
