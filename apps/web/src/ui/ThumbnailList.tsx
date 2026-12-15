import styles from './ThumbnailList.module.css';

export interface ThumbnailListProps {
  images: readonly { href: string; caption: string }[];
}

/**
 * Images en vignettes (spec UI.8, §3.4) : lien vers l'image entière, légende visible dessous. La
 * légende est l'alternative de l'image ; sa répétition visible n'est pas lue une seconde fois.
 */
export function ThumbnailList({ images }: ThumbnailListProps) {
  return (
    <ul className={styles['list']}>
      {images.map((image) => (
        <li key={image.href} className={styles['item']}>
          <a href={image.href}>
            {/* eslint-disable-next-line @next/next/no-img-element -- fichier servi par l'application, sans optimisation d'images */}
            <img src={image.href} alt={image.caption} className={styles['image']} />
          </a>
          <span aria-hidden="true" className={styles['caption']}>
            {image.caption}
          </span>
        </li>
      ))}
    </ul>
  );
}
