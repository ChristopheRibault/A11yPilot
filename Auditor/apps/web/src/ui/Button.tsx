import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Principal (fond bleu), secondaire (contour, par défaut), destructeur (rouge). */
  variant?: ButtonVariant;
}

/**
 * Bouton du design system (spec UI.0, §5.3). L'apparence vient de `base.css` (`data-variant`) : un
 * bouton écrit sans ce composant reste lisible (style secondaire).
 */
export function Button({ variant = 'secondary', className, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      className={[styles['button'], className].filter(Boolean).join(' ')}
      data-variant={variant}
    />
  );
}

export interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  variant?: Exclude<ButtonVariant, 'danger'>;
}

/** Lien à l'apparence d'un bouton, pour mener à une action principale : reste un lien. */
export function ButtonLink({
  variant = 'secondary',
  className,
  children,
  ...props
}: ButtonLinkProps) {
  return (
    <a
      {...props}
      className={[styles['button'], className].filter(Boolean).join(' ')}
      data-variant={variant}
    >
      {children}
    </a>
  );
}
