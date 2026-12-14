import { engine } from '@a11y-auditor/core/store';
import styles from './SiteFooter.module.css';

/** Pied de page : nom et version du moteur. */
export function SiteFooter() {
  return (
    <footer className={styles['footer']}>
      <div className={styles['inner']}>
        <p>{`A11Y Auditor ${engine.version} : outil de pré-audit selon le RGAA 4.1.2.`}</p>
      </div>
    </footer>
  );
}
