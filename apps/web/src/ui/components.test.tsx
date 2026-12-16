import { renderToStaticMarkup } from 'react-dom/server';
import { PROPOSED_STATUSES, PROPOSED_STATUS_LABELS, engine } from '@allytandem/core/store';
import { describe, expect, it } from 'vitest';
import {
  Breadcrumb,
  Button,
  ButtonLink,
  Card,
  CardGrid,
  ChoiceGroup,
  ColumnList,
  ConditionalFields,
  DataTable,
  DefaultSubmit,
  Disclosure,
  EmptyState,
  ErrorSummary,
  FieldGroup,
  FinalStatusTag,
  FormActions,
  FormSection,
  IconButton,
  InlineFields,
  KeyFigure,
  LabelledValue,
  MAIN_ID,
  Notice,
  PageHeader,
  PageTitle,
  ProgressBar,
  RowLink,
  SecondaryLine,
  SeparatedList,
  SiteFooter,
  SiteHeader,
  SkipLink,
  SplitLayout,
  StepList,
  StatusCounts,
  StatusTag,
  Tag,
  TagCounts,
  ThumbnailList,
} from './index.ts';

/** Élément `name` (attributs quelconques, dont `attrs` s'ils sont donnés) dont le contenu est `text`. */
function element(name: string, text: string, attrs = ''): RegExp {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const attr = attrs === '' ? '' : `[^>]*${escape(attrs)}`;
  return new RegExp(`<${name}${attr}[^>]*>(?:<[^>]+>)*${escape(text)}(?:<[^>]+>)*</${name}>`);
}

describe('composants du design system (spec 5.1, §6.4)', () => {
  it.each(PROPOSED_STATUSES)('StatusTag %s : libellé en toutes lettres', (status) => {
    const html = renderToStaticMarkup(<StatusTag status={status} />);
    expect(html).toContain(PROPOSED_STATUS_LABELS[status].one);
  });

  it.each([
    ['non_conforme', 'danger'],
    ['a_verifier', 'warning'],
    ['aucun_probleme_detecte', 'success'],
    ['non_applicable', 'neutral'],
    ['non_evalue', 'pending'],
  ] as const)('StatusTag %s : proposition de l’outil en contour, ton %s', (status, tone) => {
    const html = renderToStaticMarkup(<StatusTag status={status} />);
    expect(html).toMatch(/^<span/);
    expect(html).toContain(`data-tone="${tone}"`);
    expect(html).toContain('data-fill="outline"');
  });

  it('Tag : ton et remplissage (plein par défaut), libellé', () => {
    const solid = renderToStaticMarkup(<Tag tone="success">Conforme</Tag>);
    expect(solid).toMatch(element('span', 'Conforme', 'data-tone="success"'));
    expect(solid).toContain('data-fill="solid"');
    expect(
      renderToStaticMarkup(
        <Tag tone="info" fill="outline">
          En cours
        </Tag>,
      ),
    ).toContain('data-fill="outline"');
  });

  it('Button : secondaire par défaut, attributs transmis', () => {
    const html = renderToStaticMarkup(
      <Button type="submit" name="intent" value="filtrer">
        Filtrer
      </Button>,
    );
    expect(html).toMatch(element('button', 'Filtrer', 'type="submit"'));
    expect(html).toContain('data-variant="secondary"');
    expect(html).toContain('name="intent"');
    expect(html).toContain('value="filtrer"');
  });

  it.each(['primary', 'secondary', 'danger'] as const)('Button : variante %s', (variant) => {
    const html = renderToStaticMarkup(
      <Button type="submit" variant={variant}>
        Envoyer
      </Button>,
    );
    expect(html).toContain(`data-variant="${variant}"`);
  });

  it('ButtonLink : un lien (pas de rôle de bouton), à l’apparence d’un bouton', () => {
    const html = renderToStaticMarkup(
      <ButtonLink href="/audits/nouveau" variant="primary">
        Nouvel audit
      </ButtonLink>,
    );
    expect(html).toMatch(element('a', 'Nouvel audit', 'href="/audits/nouveau"'));
    expect(html).toContain('data-variant="primary"');
    expect(html).not.toContain('role=');
    expect(renderToStaticMarkup(<ButtonLink href="/">Audits</ButtonLink>)).toContain(
      'data-variant="secondary"',
    );
  });

  it('Card : bloc qui regroupe son contenu', () => {
    const html = renderToStaticMarkup(
      <Card>
        <h2>Fin d’audit</h2>
      </Card>,
    );
    expect(html).toMatch(/^<div[^>]*><h2>Fin d’audit<\/h2><\/div>$/);
  });

  it('DataTable : légende, en-têtes de colonnes et de lignes avec scope', () => {
    const html = renderToStaticMarkup(
      <DataTable
        caption="Pages de l’échantillon"
        columns={[
          { key: 'id', header: 'Page' },
          { key: 'type', header: 'Type' },
        ]}
        rows={[{ key: 'p1', header: 'page-1', cells: ['Accueil'] }]}
      />,
    );
    expect(html).toMatch(/^<table/);
    expect(html).toMatch(element('caption', 'Pages de l’échantillon'));
    expect(html).toMatch(element('th', 'Page', 'scope="col"'));
    expect(html).toMatch(element('th', 'Type', 'scope="col"'));
    expect(html).toMatch(element('th', 'page-1', 'scope="row"'));
    expect(html).toMatch(element('td', 'Accueil'));
    expect(html).toMatch(/<thead>.*<\/thead><tbody>.*<\/tbody>/);
  });

  it('DataTable : légende obligatoire (typage)', () => {
    // @ts-expect-error la légende est obligatoire
    const table = <DataTable columns={[]} rows={[]} />;
    expect(table).toBeDefined();
  });

  it('Breadcrumb : nav nommée, liste ordonnée, page courante marquée et sans lien', () => {
    const html = renderToStaticMarkup(
      <Breadcrumb items={[{ label: 'Audits', href: '/' }, { label: 'Essai' }]} />,
    );
    expect(html).toMatch(/^<nav[^>]*aria-label="Fil d’Ariane"/);
    expect(html).toContain('<ol');
    expect(html).toMatch(element('a', 'Audits', 'href="/"'));
    expect(html).toMatch(/aria-current="page"[^>]*>Essai</);
    expect(html).not.toMatch(element('a', 'Essai'));
  });

  it('SkipLink : premier lien vers la zone principale', () => {
    expect(MAIN_ID).toBe('contenu');
    const html = renderToStaticMarkup(<SkipLink />);
    expect(html).toMatch(element('a', 'Aller au contenu', 'href="#contenu"'));
  });

  it('PageTitle : titre de niveau 1', () => {
    expect(renderToStaticMarkup(<PageTitle>Audits</PageTitle>)).toMatch(element('h1', 'Audits'));
  });

  it('SiteHeader : en-tête, nom de l’outil lié à l’accueil, slogan, rappel « pré-audit »', () => {
    const html = renderToStaticMarkup(<SiteHeader />);
    // React place avant l'en-tête le préchargement du logo.
    expect(html).toMatch(/^(?:<link rel="preload"[^>]*>)?<header/);
    // Spec UI.0, §9 : le logo remplace le nom écrit ; son texte de remplacement nomme le lien.
    const brand = /<a href="\/"[^>]*>(.*?)<\/a>/.exec(html)?.[1];
    // Spec UI.11, §5 : une version du logo par apparence ; la feuille de style n'en affiche qu'une.
    const logos = brand?.match(/<img[^>]*\/>/g) ?? [];
    expect(logos).toHaveLength(2);
    expect(logos[0]).toContain('src="/logo.png"');
    expect(logos[1]).toContain('src="/logo-sombre.png"');
    for (const logo of logos) expect(logo).toContain('alt="AllyTandem"');
    expect(html).toMatch(element('p', 'L’audit d’accessibilité, à deux avec l’IA.'));
    expect(html).toContain(
      'Pré-audit automatique : propositions à valider par un auditeur, pas un audit officiel.',
    );
  });

  it('SiteHeader : navigation principale (Audits, Nouvel audit)', () => {
    const html = renderToStaticMarkup(<SiteHeader />);
    const nav = /<nav[^>]*aria-label="Navigation principale"[^>]*>(.*?)<\/nav>/.exec(html)?.[1];
    expect(nav).toBeDefined();
    // Spec UI.10, §3 : la liste n'est plus à la racine.
    expect(nav).toMatch(element('a', 'Audits', 'href="/audits"'));
    expect(nav).toMatch(element('a', 'Nouvel audit', 'href="/audits/nouveau"'));
  });

  it('SiteHeader : interrupteur du thème, un texte par thème, dessin décoratif (spec UI.11, §13)', () => {
    const html = renderToStaticMarkup(<SiteHeader />);
    const button = /<button[^>]*type="button"[^>]*>(.*?)<\/button>/.exec(html)?.[1];
    expect(button).toBeDefined();
    expect(html).not.toContain('<select');
    // La feuille de style n'affiche qu'un des deux textes ; le nom commence par le texte visible.
    const text = (button ?? '').replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, '');
    expect(text).toContain('Mode clair (passer en mode sombre)');
    expect(text).toContain('Mode sombre (passer en mode clair)');
    expect(button?.match(/<svg/g)).toHaveLength(1);
    expect(button).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html.indexOf('</nav>')).toBeLessThan(html.indexOf('<button'));
  });

  it('StepList : liste ordonnée, une étape titrée par élément (spec UI.10, §5)', () => {
    const html = renderToStaticMarkup(
      <StepList
        steps={[
          { title: 'Choisir', text: 'Une page.' },
          { title: 'Lancer', text: 'L’analyse.' },
        ]}
      />,
    );
    expect(html).toMatch(/^<ol/);
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toMatch(element('h3', 'Choisir'));
    expect(html).toMatch(element('p', 'L’analyse.'));
  });

  it('SiteFooter : pied de page, version du moteur', () => {
    const html = renderToStaticMarkup(<SiteFooter />);
    expect(html).toMatch(/^<footer/);
    expect(html).toContain(
      `AllyTandem ${engine.version} : outil de pré-audit selon le RGAA 4.1.2.`,
    );
  });

  it('Notice : contenu rendu, information par défaut', () => {
    const html = renderToStaticMarkup(<Notice>Attention</Notice>);
    expect(html).toContain('Attention');
    expect(html).toContain('data-variant="info"');
  });

  it.each(['info', 'success', 'warning', 'error'] as const)('Notice : variante %s', (variant) => {
    expect(renderToStaticMarkup(<Notice variant={variant}>Texte</Notice>)).toContain(
      `data-variant="${variant}"`,
    );
  });

  it('EmptyState : titre de niveau 2 et explication', () => {
    const html = renderToStaticMarkup(
      <EmptyState title="Aucun audit enregistré">
        <p>Lancez un audit.</p>
      </EmptyState>,
    );
    expect(html).toMatch(element('h2', 'Aucun audit enregistré'));
    expect(html).toContain('<p>Lancez un audit.</p>');
  });

  it('DataTable : lignes empilées sur écran étroit, sur demande seulement (spec UI.1, §5.3)', () => {
    const table = (stack?: boolean) =>
      renderToStaticMarkup(
        <DataTable
          caption="Audits"
          columns={[
            { key: 'a', header: 'Audit' },
            { key: 'b', header: 'État' },
          ]}
          rows={[{ key: '1', header: 'Essai', cells: ['À relire'] }]}
          {...(stack === undefined ? {} : { stackOnNarrow: stack })}
        />,
      );
    expect(table()).not.toContain('data-stack');
    expect(table()).not.toContain('data-label');
    const stacked = table(true);
    expect(stacked).toContain('data-stack=""');
    // Nom de la colonne repris par la feuille de style devant chaque cellule.
    expect(stacked).toMatch(element('td', 'À relire', 'data-label="État"'));
    // Aucun rôle explicite : ARIA in HTML les interdit sur les lignes et cellules d'un tableau.
    expect(stacked).not.toContain('role=');
  });

  it('DataTable : colonne sans nom repris devant la cellule empilée (spec UI.5, §8)', () => {
    const html = renderToStaticMarkup(
      <DataTable
        caption="Titre"
        stackOnNarrow
        columns={[
          { key: 'a', header: 'Critère' },
          { key: 'b', header: 'Intitulé', unlabelled: true },
          { key: 'c', header: 'État' },
        ]}
        rows={[{ key: '1', header: '1.1', cells: ['Essai', 'À relire'] }]}
      />,
    );
    expect(html).not.toContain('data-label="Intitulé"');
    expect(html).toContain('data-label="État"');
    // L'en-tête de colonne, lui, reste dans le tableau.
    expect(html).toMatch(element('th', 'Intitulé'));
  });

  it('DataTable : empilement dès la largeur moyenne (spec UI.5, §8.4)', () => {
    const html = renderToStaticMarkup(
      <DataTable
        caption="Titre"
        stackOnNarrow="medium"
        columns={[
          { key: 'a', header: 'Critère' },
          { key: 'b', header: 'État' },
        ]}
        rows={[{ key: '1', header: '1.1', cells: ['À relire'] }]}
      />,
    );
    expect(html).toContain('data-stack="medium"');
    expect(html).toContain('data-label="État"');
  });

  it('RowLink : un vrai lien, au texte complet (spec UI.5, §8)', () => {
    const title = 'Un intitulé long, '.repeat(20).trim();
    const html = renderToStaticMarkup(<RowLink href="/cible">{title}</RowLink>);
    expect(html).toContain('href="/cible"');
    expect(html).toMatch(element('a', title));
    // Ni copie ni nom de remplacement : le texte du lien est son nom.
    expect(html).not.toMatch(/aria-|title=/);
  });

  it('PageHeader : phrase d’accroche sous le titre (spec UI.6, §3.1)', () => {
    const html = renderToStaticMarkup(<PageHeader title="Critère 1.1" lead="Intitulé entier" />);
    expect(html).toMatch(element('p', 'Intitulé entier'));
    expect(renderToStaticMarkup(<PageHeader title="Critère 1.1" />)).not.toContain('<p');
  });

  it('SplitLayout : deux blocs, dans l’ordre du code (spec UI.6, §3.2)', () => {
    const html = renderToStaticMarkup(<SplitLayout start={<p>Gauche</p>} end={<p>Droite</p>} />);
    expect(html.indexOf('Gauche')).toBeLessThan(html.indexOf('Droite'));
  });

  it('ChoiceGroup : fieldset nommé par sa légende (spec UI.6, §3.4)', () => {
    const html = renderToStaticMarkup(<ChoiceGroup legend="Statut">choix</ChoiceGroup>);
    expect(html).toContain('<fieldset');
    expect(html).toMatch(element('legend', 'Statut'));
  });

  it('ConditionalFields : toujours dans la page, ouverts sur demande (spec UI.6, §3.4)', () => {
    const closed = renderToStaticMarkup(<ConditionalFields>champs</ConditionalFields>);
    expect(closed).toContain('champs');
    expect(closed).not.toContain('data-open');
    expect(renderToStaticMarkup(<ConditionalFields open>champs</ConditionalFields>)).toContain(
      'data-open=""',
    );
  });

  it('SeparatedList et LabelledValue : liste numérotée, nom et valeur (spec UI.7, §3.3)', () => {
    const html = renderToStaticMarkup(
      <SeparatedList>
        <li>
          <LabelledValue label="Fichier">logo.png</LabelledValue>
        </li>
      </SeparatedList>,
    );
    expect(html).toContain('<ol');
    // Le nom et la valeur se lisent « Fichier : logo.png ».
    expect(html.replace(/<[^>]+>/g, '')).toBe('Fichier : logo.png');
  });

  it('TagCounts : étiquettes et nombres, zéros omis, rien si tout est à zéro (spec UI.8, §5.2)', () => {
    const html = renderToStaticMarkup(
      <TagCounts
        items={[
          { key: 'a', tag: <Tag tone="danger">Bloquant</Tag>, count: 2 },
          { key: 'b', tag: <Tag tone="warning">Majeur</Tag>, count: 0 },
        ]}
      />,
    );
    expect(html.replace(/<[^>]+>/g, '')).toBe('Bloquant 2');
    expect(
      renderToStaticMarkup(
        <TagCounts items={[{ key: 'b', tag: <Tag tone="warning">Majeur</Tag>, count: 0 }]} />,
      ),
    ).toBe('');
  });

  it('Disclosure : titre de niveau 3 et détail dans le résumé, ouvert sur demande (spec UI.8, §3.5)', () => {
    const block = (open: boolean) =>
      renderToStaticMarkup(
        <Disclosure id="thematique-1" title="1. Images" detail="9 conformes" open={open}>
          <p>Contenu</p>
        </Disclosure>,
      );
    expect(block(false)).toMatch(/^<details id="thematique-1"[^>]*><summary/);
    expect(block(false)).not.toContain('open=""');
    expect(block(true)).toContain('open=""');
    expect(block(false)).toMatch(element('h3', '1. Images'));
    expect(block(false)).toContain('9 conformes');
  });

  it('ThumbnailList : image en lien, légende visible lue une seule fois (spec UI.8, §3.4)', () => {
    const html = renderToStaticMarkup(
      <ThumbnailList images={[{ href: '/images/1', caption: 'Logo' }]} />,
    );
    expect(html).toContain('<a href="/images/1">');
    expect(html).toContain('src="/images/1"');
    expect(html).toContain('alt="Logo"');
    expect(html).toMatch(/aria-hidden="true"[^>]*>Logo</);
  });

  it('EmptyState : ton neutre par défaut, avertissement, erreur (spec UI.1, §5.2)', () => {
    const neutral = renderToStaticMarkup(<EmptyState title="Vide">x</EmptyState>);
    expect(neutral).toContain('data-tone="neutral"');
    expect(
      renderToStaticMarkup(
        <EmptyState title="Vide" tone="warning">
          x
        </EmptyState>,
      ),
    ).toContain('data-tone="warning"');
    expect(
      renderToStaticMarkup(
        <EmptyState title="Vide" tone="error">
          x
        </EmptyState>,
      ),
    ).toContain('data-tone="error"');
  });

  it('EmptyState : sans titre, pas de titre de niveau 2 ni de région (spec UI.9, §3.1)', () => {
    const html = renderToStaticMarkup(<EmptyState>x</EmptyState>);
    expect(html).not.toContain('<h2');
    expect(html).not.toContain('aria-labelledby');
  });

  it('EmptyState : action affichée après l’explication', () => {
    const html = renderToStaticMarkup(
      <EmptyState
        title="Aucun audit enregistré"
        action={
          <ButtonLink href="/audits/nouveau" variant="primary">
            Créer un audit
          </ButtonLink>
        }
      >
        <p>Explication.</p>
      </EmptyState>,
    );
    expect(html.indexOf('Explication.')).toBeLessThan(html.indexOf('Créer un audit'));
    expect(html).toMatch(element('a', 'Créer un audit', 'data-variant="primary"'));
  });

  it('PageHeader : titre de niveau 1, actions, puis contenu sous le titre', () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="Audits"
        actions={
          <ButtonLink href="/audits/nouveau" variant="primary">
            Nouvel audit
          </ButtonLink>
        }
      >
        <p>5 audits.</p>
      </PageHeader>,
    );
    expect(html).toMatch(element('h1', 'Audits'));
    expect(html.indexOf('Audits</h1>')).toBeLessThan(html.indexOf('Nouvel audit'));
    expect(html.indexOf('Nouvel audit')).toBeLessThan(html.indexOf('5 audits.'));
  });

  it('PageHeader : sans actions ni contenu', () => {
    const html = renderToStaticMarkup(<PageHeader title="Audits" />);
    expect(html).toMatch(element('h1', 'Audits'));
    expect(html).not.toContain('<p');
  });

  it('ProgressBar : décorative, largeur proportionnelle', () => {
    const html = renderToStaticMarkup(<ProgressBar value={53} max={212} />);
    expect(html).toMatch(/^<span[^>]*aria-hidden="true"/);
    expect(html).toContain('width:25%');
  });

  it.each([
    [0, 212, '0%'],
    [300, 212, '100%'],
    [-1, 212, '0%'],
    [0, 0, '0%'],
  ])('ProgressBar : %i sur %i → %s', (value, max, width) => {
    expect(renderToStaticMarkup(<ProgressBar value={value} max={max} />)).toContain(
      `width:${width}`,
    );
  });

  it('SecondaryLine : texte secondaire rendu', () => {
    expect(renderToStaticMarkup(<SecondaryLine>Camille</SecondaryLine>)).toMatch(
      element('span', 'Camille'),
    );
  });

  it('FormSection : section titrée (niveau 2), explication sous le titre (spec UI.2, §5.2)', () => {
    const html = renderToStaticMarkup(
      <FormSection id="pages" title="Pages de l’échantillon" description={<p>Explication.</p>}>
        <p>Champs.</p>
      </FormSection>,
    );
    expect(html).toMatch(/^<section[^>]*aria-labelledby="pages-titre"/);
    expect(html).toMatch(element('h2', 'Pages de l’échantillon', 'id="pages-titre"'));
    expect(html.indexOf('Explication.')).toBeLessThan(html.indexOf('Champs.'));
  });

  it('FieldGroup : groupe et légende ; disposition en ligne sur demande', () => {
    const html = renderToStaticMarkup(
      <FieldGroup legend="Page 1" row>
        <p>Adresse</p>
      </FieldGroup>,
    );
    expect(html).toMatch(/^<fieldset[^>]*data-layout="row"/);
    expect(html).toMatch(element('legend', 'Page 1'));
    expect(renderToStaticMarkup(<FieldGroup legend="Page 1">x</FieldGroup>)).not.toContain(
      'data-layout',
    );
  });

  it('FieldGroup : actions en tête de la carte, après la légende (spec UI.2, §9.1)', () => {
    const html = renderToStaticMarkup(
      <FieldGroup legend="Page 2" actions={<button type="button">Retirer</button>}>
        <p>Adresse</p>
      </FieldGroup>,
    );
    expect(html.indexOf('Page 2')).toBeLessThan(html.indexOf('Retirer'));
    expect(html.indexOf('Retirer')).toBeLessThan(html.indexOf('Adresse'));
  });

  it('IconButton : libellé complet en texte masqué, icône masquée aux technologies d’assistance', () => {
    const html = renderToStaticMarkup(
      <IconButton
        icon="×"
        label="Retirer la page 2"
        type="submit"
        name="intent"
        value="retirer:1"
      />,
    );
    expect(html).toMatch(/^<button[^>]*type="submit"/);
    expect(html).toContain('data-variant="icon"');
    expect(html).toContain('value="retirer:1"');
    expect(html).toMatch(element('span', '×', 'aria-hidden="true"'));
    expect(html).toMatch(element('span', 'Retirer la page 2'));
    expect(html).not.toContain('aria-label');
  });

  it('ErrorSummary : encadré qui reçoit le focus, titre de niveau 2, liens vers les champs', () => {
    const html = renderToStaticMarkup(
      <ErrorSummary
        id="erreurs"
        title="Le formulaire contient 1 erreur"
        items={[{ href: '#name', label: 'Indiquez le nom de l’audit.' }]}
      />,
    );
    expect(html).toMatch(/^<section[^>]*id="erreurs"/);
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('aria-labelledby="erreurs-titre"');
    expect(html).toMatch(element('h2', 'Le formulaire contient 1 erreur', 'id="erreurs-titre"'));
    expect(html).toMatch(element('a', 'Indiquez le nom de l’audit.', 'href="#name"'));
  });

  it('FormActions : actions rendues dans l’ordre', () => {
    const html = renderToStaticMarkup(
      <FormActions>
        <Button variant="primary">Enregistrer</Button>
        <ButtonLink href="/">Annuler</ButtonLink>
      </FormActions>,
    );
    expect(html.indexOf('Enregistrer')).toBeLessThan(html.indexOf('Annuler'));
  });

  it('DefaultSubmit : bouton d’envoi, hors de la tabulation et des technologies d’assistance', () => {
    const html = renderToStaticMarkup(<DefaultSubmit name="intent" value="enregistrer" />);
    expect(html).toMatch(/^<button type="submit"/);
    expect(html).toContain('name="intent"');
    expect(html).toContain('value="enregistrer"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('aria-hidden="true"');
  });

  it('Card : élément de liste, section titrée, ton d’avertissement (spec UI.4, §5.2)', () => {
    expect(renderToStaticMarkup(<Card as="li">Page 1</Card>)).toMatch(/^<li[^>]*>Page 1<\/li>$/);
    const section = renderToStaticMarkup(
      <Card as="section" labelledBy="avancement">
        <h2 id="avancement">Avancement</h2>
      </Card>,
    );
    expect(section).toMatch(/^<section[^>]*aria-labelledby="avancement"/);
    expect(renderToStaticMarkup(<Card tone="warning">Non auditable</Card>)).toContain(
      'data-tone="warning"',
    );
    expect(renderToStaticMarkup(<Card>Page 1</Card>)).not.toContain('data-tone');
  });

  it('CardGrid : rangée de cartes, ou liste empilée (spec UI.4, §5.2)', () => {
    const row = renderToStaticMarkup(
      <CardGrid>
        <Card>A</Card>
      </CardGrid>,
    );
    expect(row).toMatch(/^<div[^>]*data-layout="row"/);
    const list = renderToStaticMarkup(
      <CardGrid as="ul" layout="stack">
        <Card as="li">A</Card>
        <Card as="li">B</Card>
      </CardGrid>,
    );
    expect(list).toMatch(/^<ul[^>]*data-layout="stack"[^>]*><li/);
  });

  it('StatusCounts : étiquettes et nombres en liste, statuts à zéro omis (spec UI.4, §5.2)', () => {
    const html = renderToStaticMarkup(
      <StatusCounts
        items={[
          { status: 'non_conforme', count: 2 },
          { status: 'a_verifier', count: 0 },
          { status: 'non_evalue', count: 101 },
        ]}
      />,
    );
    expect(html).toMatch(/^<ul/);
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(html).toContain('Non conforme');
    expect(html).not.toContain('À vérifier');
    expect(html.indexOf('Non conforme')).toBeLessThan(html.indexOf('Non évalué'));
    expect(html).toContain('>101<');
  });

  it('StatusCounts : rien à afficher → rien rendu', () => {
    expect(
      renderToStaticMarkup(<StatusCounts items={[{ status: 'non_conforme', count: 0 }]} />),
    ).toBe('');
  });

  it('KeyFigure : chiffre clé en paragraphe', () => {
    expect(renderToStaticMarkup(<KeyFigure>86,7 %</KeyFigure>)).toMatch(element('p', '86,7 %'));
  });

  it.each([
    ['C', 'Conforme', 'success'],
    ['NC', 'Non conforme', 'danger'],
    ['NA', 'Non applicable', 'neutral'],
  ] as const)(
    'FinalStatusTag %s : étiquette pleine « %s », ton %s (spec UI.5, §5.2)',
    (status, label, tone) => {
      const html = renderToStaticMarkup(<FinalStatusTag status={status} />);
      expect(html).toMatch(element('span', label, `data-tone="${tone}"`));
      expect(html).toContain('data-fill="solid"');
    },
  );

  it('FinalStatusTag non testé : texte secondaire, sans étiquette', () => {
    const html = renderToStaticMarkup(<FinalStatusTag status={null} />);
    expect(html).toContain('Non testé');
    expect(html).not.toContain('data-tone');
  });

  it('DataTable : légende masquée visuellement, largeurs de colonnes fixes (spec UI.5, §5.2)', () => {
    const html = renderToStaticMarkup(
      <DataTable
        caption="Critères de la thématique 1 : Images"
        hiddenCaption
        columns={[
          { key: 'criterion', header: 'Critère', width: '4rem' },
          { key: 'title', header: 'Intitulé' },
        ]}
        rows={[{ key: '1.1', header: '1.1', cells: ['Chaque image…'] }]}
      />,
    );
    expect(html).toMatch(
      /<caption class="visually-hidden">Critères de la thématique 1 : Images<\/caption>/,
    );
    expect(html).toContain('<colgroup><col style="width:4rem"/><col/></colgroup>');
    expect(html).toContain('data-fixed=""');
  });

  it('DataTable : sans largeurs, ni colgroup ni disposition fixe', () => {
    const html = renderToStaticMarkup(
      <DataTable caption="T" columns={[{ key: 'a', header: 'A' }]} rows={[]} />,
    );
    expect(html).not.toContain('colgroup');
    expect(html).not.toContain('data-fixed');
    expect(html).not.toContain('visually-hidden');
  });

  it('InlineFields : champs et bouton sur une ligne, dans l’ordre', () => {
    const html = renderToStaticMarkup(
      <InlineFields>
        <p className="field">A</p>
        <Button type="submit">Filtrer</Button>
      </InlineFields>,
    );
    expect(html).toMatch(/^<div[^>]*>/);
    expect(html.indexOf('A')).toBeLessThan(html.indexOf('Filtrer'));
  });

  it('ColumnList : liste en colonnes, éléments dans l’ordre', () => {
    const html = renderToStaticMarkup(
      <ColumnList>
        <li>1. Images</li>
        <li>2. Cadres</li>
      </ColumnList>,
    );
    expect(html).toMatch(/^<ul[^>]*><li>1\. Images<\/li><li>2\. Cadres<\/li><\/ul>$/);
  });
});
