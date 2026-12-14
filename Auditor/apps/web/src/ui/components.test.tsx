import { renderToStaticMarkup } from 'react-dom/server';
import { PROPOSED_STATUSES, PROPOSED_STATUS_LABELS, engine } from '@a11y-auditor/core/store';
import { describe, expect, it } from 'vitest';
import {
  Breadcrumb,
  Button,
  ButtonLink,
  Card,
  DataTable,
  DefaultSubmit,
  EmptyState,
  MAIN_ID,
  Notice,
  PageTitle,
  SiteFooter,
  SiteHeader,
  SkipLink,
  StatusTag,
  Tag,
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

  it('SiteHeader : en-tête, nom de l’outil lié à l’accueil, rappel « pré-audit »', () => {
    const html = renderToStaticMarkup(<SiteHeader />);
    expect(html).toMatch(/^<header/);
    expect(html).toMatch(element('a', 'A11Y Auditor', 'href="/"'));
    expect(html).toContain(
      'Pré-audit automatique : propositions à valider par un auditeur, pas un audit officiel.',
    );
  });

  it('SiteHeader : navigation principale (Audits, Nouvel audit)', () => {
    const html = renderToStaticMarkup(<SiteHeader />);
    const nav = /<nav[^>]*aria-label="Navigation principale"[^>]*>(.*?)<\/nav>/.exec(html)?.[1];
    expect(nav).toBeDefined();
    expect(nav).toMatch(element('a', 'Audits', 'href="/"'));
    expect(nav).toMatch(element('a', 'Nouvel audit', 'href="/audits/nouveau"'));
  });

  it('SiteFooter : pied de page, version du moteur', () => {
    const html = renderToStaticMarkup(<SiteFooter />);
    expect(html).toMatch(/^<footer/);
    expect(html).toContain(
      `A11Y Auditor ${engine.version} : outil de pré-audit selon le RGAA 4.1.2.`,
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

  it('DefaultSubmit : bouton d’envoi, hors de la tabulation et des technologies d’assistance', () => {
    const html = renderToStaticMarkup(<DefaultSubmit name="intent" value="enregistrer" />);
    expect(html).toMatch(/^<button type="submit"/);
    expect(html).toContain('name="intent"');
    expect(html).toContain('value="enregistrer"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain('aria-hidden="true"');
  });
});
