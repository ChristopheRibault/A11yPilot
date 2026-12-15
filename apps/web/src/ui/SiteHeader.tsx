import styles from './SiteHeader.module.css';

/**
 * En-tête commun (spec UI.0, §5.3) : nom de l'outil (lien vers l'accueil), slogan, navigation principale, et
 * rappel permanent « pré-audit » dans un bandeau fin.
 */
export function SiteHeader() {
  return (
    <header>
      <div className={styles['bar']}>
        <div className={styles['inner']}>
          <div>
            <a href="/" className={styles['brand']}>
              A11yPilot
            </a>
            <p className={styles['slogan']}>L’audit d’accessibilité, augmenté par l’IA.</p>
          </div>
          <nav aria-label="Navigation principale" className={styles['nav']}>
            <ul>
              <li>
                <a href="/">Audits</a>
              </li>
              <li>
                <a href="/audits/nouveau">Nouvel audit</a>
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
