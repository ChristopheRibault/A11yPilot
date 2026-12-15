import { describe, expect, it } from 'vitest';
import {
  EMPTY_STATEMENT_FIELDS,
  buildStatement,
  type Statement,
  type StatementInline,
} from './index.ts';
import {
  requiredFieldsFixture,
  statementAuditFixture,
  statementFieldsFixture,
} from './statement.fixture.ts';

const inlineText = (content: readonly StatementInline[]) =>
  content
    .map((part) => (part.kind === 'missing' ? `[À compléter : ${part.label}]` : part.text))
    .join('');

/**
 * Texte de la déclaration, une ligne par bloc : « ## » et « ### » titres, « - » éléments, « -- »
 * sous-éléments ; espaces insécables ramenées à des espaces simples.
 */
function lines(statement: Statement): string[] {
  return statement.blocks
    .flatMap((block) => {
      if (block.kind === 'heading') return [`${'#'.repeat(block.level)} ${block.text}`];
      if (block.kind === 'paragraph') return [inlineText(block.content)];
      return block.items.flatMap((item) => [
        `- ${inlineText(item.content)}`,
        ...item.children.map((child) => `-- ${child}`),
      ]);
    })
    .map((line) => line.replaceAll(' ', ' '));
}

const linksOf = (statement: Statement) =>
  statement.blocks
    .flatMap((block) => {
      if (block.kind === 'heading') return [];
      return block.kind === 'paragraph'
        ? block.content
        : block.items.flatMap((item) => item.content);
    })
    .flatMap((part) => (part.kind === 'link' ? [[part.text, part.href]] : []));

const RECOURSE = [
  '## Voies de recours',
  'Cette procédure est à utiliser dans le cas suivant.',
  'Vous avez signalé au responsable du site internet un défaut d’accessibilité qui vous empêche d’accéder à un contenu ou à un des services du portail et vous n’avez pas obtenu de réponse satisfaisante.',
  '- Écrire un message au Défenseur des droits',
  '- Contacter le délégué du Défenseur des droits près de chez vous',
  '- Envoyer un courrier par la poste (gratuit, ne pas mettre de timbre) :',
  '-- Défenseur des droits',
  '-- Libre réponse 71120',
  '-- 75342 Paris CEDEX 07',
];

const CONTACT =
  'Si vous n’arrivez pas à accéder à un contenu ou à un service, vous pouvez contacter le responsable du site internet pour être orienté vers une alternative accessible ou obtenir le contenu sous une autre forme.';

describe('buildStatement : texte officiel (spec 5.6, §3 et §10.1)', () => {
  it('toutes les rubriques remplies : texte entier, dans l’ordre', () => {
    const statement = buildStatement(statementFieldsFixture(), statementAuditFixture());
    expect(statement.title).toBe('Déclaration d’accessibilité');
    expect(statement.documentTitle.replaceAll(' ', ' ')).toBe(
      'Déclaration d’accessibilité : Médiathèque des Tilleuls',
    );
    expect(lines(statement)).toEqual([
      'La Ville des Tilleuls s’engage à rendre son site internet accessible conformément à l’article 47 de la loi n° 2005-102 du 11 février 2005.',
      'À cette fin, il met en œuvre la stratégie et les actions suivantes :',
      '- Schéma pluriannuel de mise en accessibilité',
      '- Bilan des actions réalisées',
      '- Plan d’action de l’année en cours',
      'Cette déclaration d’accessibilité s’applique à Médiathèque des Tilleuls (https://exemple.fr/).',
      '## État de conformité',
      'Médiathèque des Tilleuls est partiellement conforme avec le référentiel général d’amélioration de l’accessibilité (RGAA), version 4.1.2.',
      '### Résultat des tests',
      'L’audit de conformité réalisé par l’association Accès Pluriel révèle que :',
      '- 87,5 % des critères RGAA sont respectés.',
      '- Le taux moyen de conformité du service en ligne s’élève à 92,8 %.',
      '## Contenus non accessibles',
      'Les contenus listés ci-dessous ne sont pas accessibles pour les raisons suivantes.',
      '### Non conformité',
      '- Critère 1.1 : Chaque image porteuse d’information a-t-elle une alternative textuelle ?',
      '-- Logo sans alternative textuelle.',
      '-- Plan d’accès sans alternative.',
      '- Critère 8.6 : Pour chaque page web ayant un titre de page, ce titre est-il pertinent ?',
      '### Dérogations pour charge disproportionnée',
      '- Comptes rendus numérisés avant 2010.',
      '### Contenus non soumis à l’obligation d’accessibilité',
      '- Carte du réseau de bus.',
      '- Vidéos publiées avant 2020.',
      '## Établissement de cette déclaration d’accessibilité',
      'Cette déclaration a été établie le 15 décembre 2026. Elle a été mise à jour le 1er janvier 2027.',
      '### Technologies utilisées pour la réalisation du site web',
      '- HTML5',
      '- CSS',
      '### Environnement de test',
      'Agents utilisateurs, technologies d’assistance et outils utilisés pour vérifier l’accessibilité :',
      '- Firefox et NVDA',
      '- Safari et VoiceOver',
      '### Les outils utilisés lors de l’évaluation',
      '- A11Y Auditor 1.2.3',
      '### Pages du site ayant fait l’objet de la vérification de conformité',
      '- Accueil (https://exemple.fr/)',
      '- https://exemple.fr/contact',
      '## Retour d’information et contact',
      CONTACT,
      '- Envoyer un message',
      '- Contacter La Ville des Tilleuls : accessibilite@exemple.fr',
      ...RECOURSE,
    ]);
  });

  it('champs obligatoires seuls : rubriques facultatives omises, audit en interne', () => {
    const text = lines(buildStatement(requiredFieldsFixture(), statementAuditFixture()));
    expect(text).toContain('L’audit de conformité réalisé en interne révèle que :');
    expect(text).toContain('Cette déclaration a été établie le 15 décembre 2026.');
    expect(text.filter((line) => line.startsWith('#'))).toEqual([
      '## État de conformité',
      '### Résultat des tests',
      '## Contenus non accessibles',
      '### Non conformité',
      '## Établissement de cette déclaration d’accessibilité',
      '### Technologies utilisées pour la réalisation du site web',
      '### Environnement de test',
      '### Pages du site ayant fait l’objet de la vérification de conformité',
      '## Retour d’information et contact',
      '## Voies de recours',
    ]);
    expect(text.join('\n')).not.toContain('À cette fin');
    expect(text).not.toContain('- Envoyer un message');
  });

  it('liens : adresses saisies, pages, contact, Défenseur des droits', () => {
    const statement = buildStatement(statementFieldsFixture(), statementAuditFixture());
    expect(linksOf(statement)).toEqual([
      ['Schéma pluriannuel de mise en accessibilité', 'https://exemple.fr/schema'],
      ['Bilan des actions réalisées', 'https://exemple.fr/bilan'],
      ['Plan d’action de l’année en cours', 'https://exemple.fr/plan-action'],
      ['https://exemple.fr/', 'https://exemple.fr/'],
      ['Accueil', 'https://exemple.fr/'],
      ['https://exemple.fr/contact', 'https://exemple.fr/contact'],
      ['Envoyer un message', 'https://exemple.fr/contact'],
      ['accessibilite@exemple.fr', 'mailto:accessibilite@exemple.fr'],
      [
        'Écrire un message au Défenseur des droits',
        'https://www.defenseurdesdroits.fr/nous-contacter-355',
      ],
      [
        'Contacter le délégué du Défenseur des droits près de chez vous',
        'https://www.defenseurdesdroits.fr/carte-des-delegues',
      ],
    ]);
  });

  it.each([
    ['totale', 'totalement conforme'],
    ['partielle', 'partiellement conforme'],
    ['non_conforme', 'non conforme'],
  ] as const)('niveau %s : « %s »', (level, words) => {
    const text = lines(buildStatement(requiredFieldsFixture(), statementAuditFixture({ level })));
    expect(text).toContain(
      `Médiathèque des Tilleuls est ${words} avec le référentiel général d’amélioration de l’accessibilité (RGAA), version 4.1.2.`,
    );
  });

  it('version du référentiel : celle de l’audit', () => {
    const audit = statementAuditFixture({ rgaaVersion: '9.9' });
    expect(lines(buildStatement(requiredFieldsFixture(), audit)).join('\n')).toContain(
      '(RGAA), version 9.9.',
    );
  });

  it('conformité totale : aucune non-conformité, dit explicitement', () => {
    const audit = statementAuditFixture({ level: 'totale', globalRate: 1, failures: [] });
    const text = lines(buildStatement(requiredFieldsFixture(), audit));
    const at = text.indexOf('## Contenus non accessibles');
    expect(text.slice(at, at + 3)).toEqual([
      '## Contenus non accessibles',
      '### Non conformité',
      'Aucune non-conformité n’a été relevée sur les pages vérifiées.',
    ]);
    expect(text).toContain('- 100 % des critères RGAA sont respectés.');
  });

  it('conformité totale avec une dérogation : la phrase d’introduction revient', () => {
    const audit = statementAuditFixture({ level: 'totale', globalRate: 1, failures: [] });
    const fields = requiredFieldsFixture({ disproportionateBurden: ['Archives.'] });
    expect(lines(buildStatement(fields, audit))).toContain(
      'Les contenus listés ci-dessous ne sont pas accessibles pour les raisons suivantes.',
    );
  });

  it('sans taux moyen : une seule ligne de résultat', () => {
    const audit = statementAuditFixture({ averageRate: null });
    expect(lines(buildStatement(requiredFieldsFixture(), audit)).join('\n')).not.toContain(
      'taux moyen',
    );
  });

  it('saisie vide : chaque champ obligatoire marqué « [À compléter : … ] »', () => {
    const text = lines(buildStatement(EMPTY_STATEMENT_FIELDS, statementAuditFixture()));
    expect(text).toEqual(
      expect.arrayContaining([
        '[À compléter : organisme] s’engage à rendre son site internet accessible conformément à l’article 47 de la loi n° 2005-102 du 11 février 2005.',
        'Cette déclaration d’accessibilité s’applique à [À compléter : nom du site] ([À compléter : adresse du site]).',
        'L’audit de conformité réalisé [À compléter : entité qui a réalisé l’audit] révèle que :',
        'Cette déclaration a été établie le [À compléter : date d’établissement].',
        '- [À compléter : technologies utilisées]',
        '- [À compléter : environnement de test]',
        '- [À compléter : contact]',
      ]),
    );
  });

  it('adresse dangereuse arrivée jusqu’ici : texte, jamais un lien', () => {
    const statement = buildStatement(
      statementFieldsFixture({
        siteUrl: 'javascript:alert(1)',
        strategyUrl: 'javascript:alert(2)',
        contactFormUrl: 'data:text/html,x',
      }),
      statementAuditFixture({ pages: [{ title: 'Accueil', url: 'javascript:alert(3)' }] }),
    );
    for (const [, href] of linksOf(statement)) expect(href).toMatch(/^(https?:|mailto:)/);
  });
});
