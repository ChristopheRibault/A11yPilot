import styles from './StepList.module.css';

export interface Step {
  title: string;
  text: string;
}

/** Étapes numérotées en cartes (spec UI.10, §5) : une colonne sur écran étroit, plusieurs au large. */
export function StepList({ steps }: Readonly<{ steps: readonly Step[] }>) {
  return (
    <ol className={styles['steps']}>
      {steps.map((step) => (
        <li key={step.title} className={styles['step']}>
          <h3>{step.title}</h3>
          <p>{step.text}</p>
        </li>
      ))}
    </ol>
  );
}
