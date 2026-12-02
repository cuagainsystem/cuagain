import { useId } from 'react';
import { useMascotKey } from '../../services/avatarService';
import { classNames } from '../../utils/classNames';
import { defaultMascot } from '../avatar/mascotData';
import { Mascot } from '../avatar/mascots';
import styles from './Communication.module.css';

type UserDotProps = { name: string; size?: 'md' | 'sm' | 'xs' };

/** The person's mascot avatar. Until they pick one, a mascot is chosen from their name, so it never changes. */
export function UserDot({ name, size = 'md' }: UserDotProps) {
  const uid = useId().replace(/:/g, '');
  const chosen = useMascotKey(name);
  return (
    <span className={classNames(styles.userDot, size === 'sm' && styles.userDotSm, size === 'xs' && styles.userDotXs)} aria-hidden="true">
      {chosen === undefined ? null : <Mascot mascot={chosen ?? defaultMascot(name)} uid={uid} />}
    </span>
  );
}
