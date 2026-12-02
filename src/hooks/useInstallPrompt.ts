import { useCallback, useEffect, useState } from 'react';
import { isIosBrowser, isStandaloneApp } from '../utils/standalone';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

export type InstallState =
  | { kind: 'installed' }
  | { kind: 'ready'; install: () => Promise<void> }
  | { kind: 'ios' }
  | { kind: 'unavailable' };

let savedPrompt: InstallEvent | null = null;

/*
  Lets the app offer "Install". Chrome, Edge and Android announce when installing is possible.
  iPhone and iPad have no such event, so those get a short "Add to Home Screen" hint instead.
*/
export function useInstallPrompt(): InstallState {
  const [event, setEvent] = useState<InstallEvent | null>(savedPrompt);
  const [installed, setInstalled] = useState(isStandaloneApp);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      savedPrompt = e as InstallEvent;
      setEvent(savedPrompt);
    };
    const onInstalled = () => {
      savedPrompt = null;
      setEvent(null);
      setInstalled(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    savedPrompt = null;
    setEvent(null);
  }, [event]);

  if (installed) return { kind: 'installed' };
  if (event) return { kind: 'ready', install };
  if (isIosBrowser()) return { kind: 'ios' };
  return { kind: 'unavailable' };
}
