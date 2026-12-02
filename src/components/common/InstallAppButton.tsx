import { Download, Share } from 'lucide-react';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { Button } from './Button';
import styles from './InstallAppButton.module.css';

/** Offers to install CUAgain on the device. Shows nothing when the app is already installed or cannot be installed here. */
export function InstallAppButton({ compact = false }: { compact?: boolean }) {
  const state = useInstallPrompt();

  if (state.kind === 'ready') {
    return (
      <Button variant="secondary" size={compact ? 'sm' : 'md'} leadingIcon={Download} onClick={() => void state.install()}>
        Install app
      </Button>
    );
  }

  if (state.kind === 'ios') {
    return (
      <p className={styles.hint}>
        <Share aria-hidden="true" />
        To install: tap Share, then Add to Home Screen.
      </p>
    );
  }

  return null;
}
