import { AUDIT_LIST_HREF, HOME_HREF, NEW_AUDIT_HREF } from '../paths.ts';
import styles from './SiteHeader.module.css';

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
              <img src="/logo.png" alt="A11yPilot" width={624} height={168} />
            </a>
            <p className={styles['slogan']}>L’audit d’accessibilité, augmenté par l’IA.</p>
          </div>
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
