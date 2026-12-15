import { formatRate, type ConformityLevel } from '../rate/index.ts';
import type { StatementAudit } from './audit.ts';
import {
  isEmail,
  isWebUrl,
  missingStatementFields,
  type StatementField,
  type StatementFields,
} from './fields.ts';

// Texte de la déclaration (spec 5.6, §6 et §10.1) : une structure, rendue par l'écran et par le fichier.

export type StatementInline =
  | { kind: 'text'; text: string }
  | { kind: 'link'; text: string; href: string }
  /** Champ obligatoire vide : « [À compléter : organisme] ». */
  | { kind: 'missing'; label: string };

export interface StatementItem {
  content: StatementInline[];
  /** Sous-liste : descriptions d'un critère, lignes d'une adresse postale. */
  children: string[];
}

export type StatementBlock =
  | { kind: 'heading'; level: 2 | 3; text: string }
  | { kind: 'paragraph'; content: StatementInline[] }
  | { kind: 'list'; items: StatementItem[] };

export interface Statement {
  /** Titre de niveau 1. */
  title: string;
  /** Titre du document : « Déclaration d’accessibilité : <site> ». */
  documentTitle: string;
  blocks: StatementBlock[];
}

/** Espace insécable, avant « : » et dans « n° 2005-102 ». */
const NBSP = '\u00a0';

/** « [À compléter : organisme] ». */
export const missingMark = (label: string): string => `[À compléter${NBSP}: ${label}]`;

const TITLE = 'Déclaration d’accessibilité';

const LEVEL_WORDS: Readonly<Record<ConformityLevel, string>> = {
  totale: 'totalement conforme',
  partielle: 'partiellement conforme',
  non_conforme: 'non conforme',
};

/** « 15 décembre 2026 », « 1er janvier 2027 » pour un jour `AAAA-MM-JJ`. */
export function formatCalendarDay(day: string): string {
  const formatted = new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
  return formatted.replace(/^1 /, '1er ');
}

const text = (value: string): StatementInline => ({ kind: 'text', text: value });

/** Lien si l'adresse est en `http` ou `https`, sinon son texte : rien d'autre ne devient un lien. */
const link = (label: string, href: string): StatementInline =>
  isWebUrl(href) ? { kind: 'link', text: label, href } : text(label);

const heading = (level: 2 | 3, value: string): StatementBlock => ({
  kind: 'heading',
  level,
  text: value,
});

const paragraph = (...content: StatementInline[]): StatementBlock => ({
  kind: 'paragraph',
  content,
});

const item = (content: StatementInline[], children: string[] = []): StatementItem => ({
  content,
  children,
});

const list = (items: StatementItem[]): StatementBlock => ({ kind: 'list', items });

const textList = (values: readonly string[]): StatementBlock =>
  list(values.map((value) => item([text(value)])));

/** Valeur d'un champ, ou sa marque « [À compléter : … ] » s'il manque. */
type Fill = (field: StatementField, filled: () => StatementInline) => StatementInline;

function fillFor(fields: StatementFields): Fill {
  const missing = new Map(missingStatementFields(fields).map(({ field, label }) => [field, label]));
  return (field, filled) => {
    const label = missing.get(field);
    return label === undefined ? filled() : { kind: 'missing', label };
  };
}

function commitment(fields: StatementFields, fill: Fill): StatementBlock[] {
  const actions = [
    ['Schéma pluriannuel de mise en accessibilité', fields.strategyUrl],
    ['Bilan des actions réalisées', fields.achievementsUrl],
    ['Plan d’action de l’année en cours', fields.actionPlanUrl],
  ].filter(([, url]) => url !== '');
  return [
    paragraph(
      fill('organisation', () => text(fields.organisation)),
      text(
        ` s’engage à rendre son site internet accessible conformément à l’article 47 de la loi n°${NBSP}2005-102 du 11 février 2005.`,
      ),
    ),
    ...(actions.length === 0
      ? []
      : [
          paragraph(
            text(`À cette fin, il met en œuvre la stratégie et les actions suivantes${NBSP}:`),
          ),
          list(actions.map(([label = '', url = '']) => item([link(label, url)]))),
        ]),
    paragraph(
      text('Cette déclaration d’accessibilité s’applique à '),
      fill('siteName', () => text(fields.siteName)),
      text(' ('),
      fill('siteUrl', () => link(fields.siteUrl, fields.siteUrl)),
      text(').'),
    ),
  ];
}

function auditedBy(fields: StatementFields, fill: Fill): StatementInline[] {
  if (fields.auditedBy === 'internal') return [text('en interne')];
  if (fields.auditedBy === 'external') {
    return [text('par '), fill('auditCompany', () => text(fields.auditCompany))];
  }
  return [fill('auditedBy', () => text(''))];
}

function conformity(fields: StatementFields, audit: StatementAudit, fill: Fill): StatementBlock[] {
  const results = [`${formatRate(audit.globalRate)} des critères RGAA sont respectés.`];
  if (audit.averageRate !== null) {
    results.push(
      `Le taux moyen de conformité du service en ligne s’élève à ${formatRate(audit.averageRate)}.`,
    );
  }
  return [
    heading(2, 'État de conformité'),
    paragraph(
      fill('siteName', () => text(fields.siteName)),
      text(
        ` est ${LEVEL_WORDS[audit.level]} avec le référentiel général d’amélioration de l’accessibilité (RGAA), version ${audit.rgaaVersion}.`,
      ),
    ),
    heading(3, 'Résultat des tests'),
    paragraph(
      text('L’audit de conformité réalisé '),
      ...auditedBy(fields, fill),
      text(` révèle que${NBSP}:`),
    ),
    textList(results),
  ];
}

function inaccessible(fields: StatementFields, audit: StatementAudit): StatementBlock[] {
  const { failures } = audit;
  const exemptions = [
    ['Dérogations pour charge disproportionnée', fields.disproportionateBurden],
    ['Contenus non soumis à l’obligation d’accessibilité', fields.outOfScope],
  ] as const;
  const filled = exemptions.filter(([, items]) => items.length > 0);
  return [
    heading(2, 'Contenus non accessibles'),
    ...(failures.length + filled.length === 0
      ? []
      : [
          paragraph(
            text(
              'Les contenus listés ci-dessous ne sont pas accessibles pour les raisons suivantes.',
            ),
          ),
        ]),
    heading(3, 'Non conformité'),
    failures.length === 0
      ? paragraph(text('Aucune non-conformité n’a été relevée sur les pages vérifiées.'))
      : list(
          failures.map(({ criterion, title, descriptions }) =>
            item([text(`Critère ${criterion}${NBSP}: ${title}`)], descriptions),
          ),
        ),
    ...filled.flatMap(([title, items]) => [heading(3, title), textList(items)]),
  ];
}

function establishment(
  fields: StatementFields,
  audit: StatementAudit,
  fill: Fill,
): StatementBlock[] {
  const updated =
    fields.updatedOn === ''
      ? ''
      : ` Elle a été mise à jour le ${formatCalendarDay(fields.updatedOn)}.`;
  /** Liste obligatoire : ses éléments, ou un seul élément marqué « À compléter ». */
  const required = (field: 'technologies' | 'testEnvironments') => {
    const marked = fill(field, () => text(''));
    return marked.kind === 'missing' ? list([item([marked])]) : textList(fields[field]);
  };
  return [
    heading(2, 'Établissement de cette déclaration d’accessibilité'),
    paragraph(
      text('Cette déclaration a été établie le '),
      fill('establishedOn', () => text(formatCalendarDay(fields.establishedOn))),
      text(`.${updated}`),
    ),
    heading(3, 'Technologies utilisées pour la réalisation du site web'),
    required('technologies'),
    heading(3, 'Environnement de test'),
    paragraph(
      text(
        `Agents utilisateurs, technologies d’assistance et outils utilisés pour vérifier l’accessibilité${NBSP}:`,
      ),
    ),
    required('testEnvironments'),
    ...(fields.tools.length === 0
      ? []
      : [heading(3, 'Les outils utilisés lors de l’évaluation'), textList(fields.tools)]),
    heading(3, 'Pages du site ayant fait l’objet de la vérification de conformité'),
    list(
      audit.pages.map(({ title, url }) =>
        item(title === null ? [link(url, url)] : [link(title, url), text(` (${url})`)]),
      ),
    ),
  ];
}

function contact(fields: StatementFields, fill: Fill): StatementBlock[] {
  const { contactEmail, contactFormUrl } = fields;
  const marked = fill('contactEmail', () => text(''));
  const items = marked.kind === 'missing' ? [item([marked])] : [];
  if (contactFormUrl !== '') items.push(item([link('Envoyer un message', contactFormUrl)]));
  if (contactEmail !== '') {
    items.push(
      item([
        text('Contacter '),
        fill('organisation', () => text(fields.organisation)),
        text(`${NBSP}: `),
        isEmail(contactEmail)
          ? { kind: 'link', text: contactEmail, href: `mailto:${contactEmail}` }
          : text(contactEmail),
      ]),
    );
  }
  return [
    heading(2, 'Retour d’information et contact'),
    paragraph(
      text(
        'Si vous n’arrivez pas à accéder à un contenu ou à un service, vous pouvez contacter le responsable du site internet pour être orienté vers une alternative accessible ou obtenir le contenu sous une autre forme.',
      ),
    ),
    list(items),
  ];
}

const RECOURSE: readonly StatementBlock[] = [
  heading(2, 'Voies de recours'),
  paragraph(text('Cette procédure est à utiliser dans le cas suivant.')),
  paragraph(
    text(
      'Vous avez signalé au responsable du site internet un défaut d’accessibilité qui vous empêche d’accéder à un contenu ou à un des services du portail et vous n’avez pas obtenu de réponse satisfaisante.',
    ),
  ),
  list([
    item([
      link(
        'Écrire un message au Défenseur des droits',
        'https://www.defenseurdesdroits.fr/nous-contacter-355',
      ),
    ]),
    item([
      link(
        'Contacter le délégué du Défenseur des droits près de chez vous',
        'https://www.defenseurdesdroits.fr/carte-des-delegues',
      ),
    ]),
    item(
      [text(`Envoyer un courrier par la poste (gratuit, ne pas mettre de timbre)${NBSP}:`)],
      ['Défenseur des droits', 'Libre réponse 71120', '75342 Paris CEDEX 07'],
    ),
  ]),
];

/** Déclaration complète, champs manquants marqués ; toujours calculée, jamais stockée. */
export function buildStatement(fields: StatementFields, audit: StatementAudit): Statement {
  const fill = fillFor(fields);
  return {
    title: TITLE,
    documentTitle: fields.siteName === '' ? TITLE : `${TITLE}${NBSP}: ${fields.siteName}`,
    blocks: [
      ...commitment(fields, fill),
      ...conformity(fields, audit, fill),
      ...inaccessible(fields, audit),
      ...establishment(fields, audit, fill),
      ...contact(fields, fill),
      ...RECOURSE,
    ],
  };
}
