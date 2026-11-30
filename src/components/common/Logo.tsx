import { classNames } from '../../utils/classNames';
import styles from './Logo.module.css';

type LogoProps = {
  size?: 'sm' | 'md' | 'lg';
  /** Show only the pin mark, without the CUAgain wordmark. */
  markOnly?: boolean;
};

/* The mark is an SVG, so it stays sharp at any size and on high-density screens. */
export function Logo({ size = 'md', markOnly = false }: LogoProps) {
  return (
    <span className={classNames(styles.logo, styles[size])}>
      <img className={styles.mark} src="/logo/cuagain-mark.svg" alt="" aria-hidden="true" draggable={false} />
      {markOnly ? null : (
        <span className={styles.wordmark}>
          <span className={styles.accent}>CUA</span>gain
        </span>
      )}
    </span>
  );
}
