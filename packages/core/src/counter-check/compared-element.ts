import type { ElementHandle, Page } from 'playwright-core';
import { truncateExcerpt } from '../detectors/excerpt.ts';
import {
  collectSiteFeatures,
  type SiteFeatures,
} from '../detectors/sample/site-consistency/features.ts';
import { matchNavigationBlocks } from '../detectors/sample/site-consistency/shared.ts';
import type { Finding } from '../model/index.ts';
import { DEFAULT_PAGE_GROUP } from '../sample/sample-detector.ts';
import { locateAll } from './page-tool.ts';

// Élément à montrer sur la page de comparaison (spec 7.1, §15.1).

/** Valeurs des extraits dont l'intitulé commence par `label`. */
export function excerptsOf({ evidence }: Finding, label: string): string[] {
  return evidence.flatMap((item) =>
    item.kind === 'excerpt' && item.label?.startsWith(label) === true ? [item.value] : [],
  );
}

const asPage = (id: string, data: SiteFeatures) => ({
  id,
  url: '',
  group: DEFAULT_PAGE_GROUP,
  data,
});

/** Le même bloc de navigation sur l'autre page ; à défaut, le même sélecteur. */
async function sameNavigation(here: Page, selector: string, other: SiteFeatures): Promise<string> {
  const pages = [asPage('other', other), asPage('here', await collectSiteFeatures(here))];
  const cluster = matchNavigationBlocks(pages).find(
    ({ blocks }) => blocks.get('here')?.selector === selector,
  );
  return cluster?.blocks.get('other')?.selector ?? selector;
}

/** Élément comparé, retrouvé sur l'autre page ; `null` : introuvable ou invisible. */
export async function comparedElement(
  here: Page,
  other: Page,
  finding: Finding,
  selector: string | null,
): Promise<ElementHandle | null> {
  const features = await collectSiteFeatures(other);
  const { ruleId } = finding;
  let found: string | undefined;
  if (ruleId.startsWith('search-access')) found = features.search?.selector;
  else if (ruleId.startsWith('sitemap-access')) found = features.sitemap?.selector;
  else if (ruleId.startsWith('label-')) {
    const [label] = excerptsOf(finding, 'étiquette sur');
    found = features.fields.find((field) => truncateExcerpt(field.label) === label)?.selector;
  } else if (selector !== null) found = await sameNavigation(here, selector, features);
  else {
    const [name = ''] = excerptsOf(finding, 'menu absent');
    const block = features.navBlocks.find((nav) => nav.name === name || nav.selector === name);
    found = block?.selector;
    if (found === undefined && name !== '') {
      // Bloc que le relevé ignore (points d'un diaporama) : par son nom.
      const named = other.getByRole('navigation', { name, exact: true }).first();
      return (await named.count()) === 0 ? null : named.elementHandle();
    }
  }
  if (found === undefined) return null;
  const [located] = await locateAll(other, [found]);
  return located?.visible === true ? located.handle : null;
}
