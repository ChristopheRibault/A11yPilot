// Feuilles globales d'abord : tokens.css déclare l'ordre des couches avant tout module CSS des composants.
import '../ui/tokens.css';
import '../ui/base.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { MAIN_ID, SiteFooter, SiteHeader, SkipLink, THEME_SCRIPT } from '../ui/index.ts';

export const metadata: Metadata = {
  // Le modèle ne vaut que pour les segments enfants : les écrans de la racine donnent leur titre complet.
  title: { template: '%s – AllyTandem', default: 'AllyTandem' },
  description: 'L’audit d’accessibilité, à deux avec l’IA.',
  robots: { index: false, follow: false },
};

/** Fond sombre dès le chargement quand le système le demande (spec UI.11, §3). */
export const viewport: Viewport = { colorScheme: 'light dark' };

/** Mise en page commune (spec 5.1, §6). */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    // Le script de tête pose `data-theme`, que le serveur ne connaît pas.
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <SkipLink />
        <SiteHeader />
        <main id={MAIN_ID}>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
