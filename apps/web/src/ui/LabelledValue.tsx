import type { ReactNode } from 'react';
import styles from './LabelledValue.module.css';

/** « Fichier : logo.png » : nom en texte secondaire, valeur à côté (spec UI.7, §3.3). */
export function LabelledValue({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) {
  return (
    <div className={styles['pair']}>
      <span className={styles['label']}>{label} :</span> {children}
    </div>
  );
}
