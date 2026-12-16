import { AUDIT_LIST_HREF, HOME_HREF, NEW_AUDIT_HREF } from '../paths.ts';
import styles from './SiteHeader.module.css';
import { ThemeSwitch } from './ThemeSwitch.tsx';

/**
 * En-tête commun (spec UI.0, §5.3) : logo (lien vers l'accueil ; §9), slogan, navigation principale, et
 * rappel permanent « pré-audit » dans un bandeau fin.
 */
export function SiteHeader() {
  return (
    <header>
      <div className={styles['bar']}>
        <div className={styles['inner']}>
          <div>
            <a href={HOME_HREF} className={styles['brand']}>
              {/* eslint-disable-next-line @next/next/no-img-element -- petit fichier déjà réduit à la bonne taille */}
              <img
                src="/logo.png"
                alt="AllyTandem"
                width={748}
                height={168}
                className={styles['logoLight']}
              />
              {/* Une seule version affichée, selon le thème (spec UI.11, §5) ; l'autre n'est pas chargée. */}
              {/* eslint-disable-next-line @next/next/no-img-element -- petit fichier déjà réduit à la bonne taille */}
              <img
                src="/logo-sombre.png"
                alt="AllyTandem"
                width={748}
                height={168}
                loading="lazy"
                className={styles['logoDark']}
              />
            </a>
            <p className={styles['slogan']}>L’audit d’accessibilité, à deux avec l’IA.</p>
          </div>
          <div className={styles['tools']}>
            <nav aria-label="Navigation principale" className={styles['nav']}>
              <ul>
                <li>
                  <a href={AUDIT_LIST_HREF}>Audits</a>
                </li>
                <li>
                  <a href={NEW_AUDIT_HREF}>Nouvel audit</a>
                </li>
              </ul>
            </nav>
            <ThemeSwitch />
          </div>
        </div>
      </div>
      <div className={styles['reminder']}>
        <p className={styles['inner']}>
          Pré-audit automatique : propositions à valider par un auditeur, pas un audit officiel.
        </p>
      </div>
    </header>
  );
}
