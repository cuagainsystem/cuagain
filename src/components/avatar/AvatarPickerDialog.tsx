import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { listAvatars, updateMyProfile } from '../../services/profileService';
import { rememberMascot } from '../../services/avatarService';
import type { Avatar } from '../../types/database';
import { Button } from '../common/Button';
import { Dialog } from '../common/Dialog';
import { FormNotice } from '../common/FormNotice';
import { isMascotKey, MASCOT_LABELS, type MascotKey } from './mascotData';
import { Mascot } from './mascots';
import styles from './AvatarPicker.module.css';

type Props = { onClose: () => void };

/** Pick one of the twelve mascots. The choice is saved to the account, so it follows the person to every device. */
export function AvatarPickerDialog({ onClose }: Props) {
  const { profile, refreshProfile } = useAuth();
  const [avatars, setAvatars] = useState<Avatar[] | null>(null);
  const [picked, setPicked] = useState<string | null>(profile?.avatar_id ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    listAvatars().then((res) => {
      if (!live) return;
      if (res.ok) setAvatars(res.data.filter((a) => isMascotKey(a.key)));
      else setError('We could not load the avatars. Please try again.');
    });
    return () => {
      live = false;
    };
  }, []);

  const current = avatars?.find((a) => a.id === picked) ?? null;
  const changed = picked !== null && picked !== profile?.avatar_id;

  async function save() {
    if (!profile || !current) return;
    setSaving(true);
    setError(null);
    const res = await updateMyProfile(profile.id, { avatar_id: current.id });
    setSaving(false);
    if (!res.ok) {
      setError(res.message);
      return;
    }
    rememberMascot(profile.username, current.key as MascotKey);
    await refreshProfile();
    onClose();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Choose your avatar"
      description="Pick the mascot that represents you in chats, claims and your profile."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!changed || saving}>
            {saving ? 'Saving...' : 'Save avatar'}
          </Button>
        </>
      }
    >
      {error ? <FormNotice tone="error">{error}</FormNotice> : null}
      {avatars === null && !error ? <p className={styles.muted}>Loading avatars...</p> : null}
      {avatars ? (
        <div className={styles.layout}>
          <div className={styles.preview} aria-live="polite">
            <div className={styles.previewArt}>{current ? <Mascot mascot={current.key as MascotKey} uid="pv" /> : null}</div>
            <p className={styles.previewName}>{current ? MASCOT_LABELS[current.key as MascotKey] : 'Pick a mascot'}</p>
          </div>
          <div className={styles.grid} role="radiogroup" aria-label="Mascots">
            {avatars.map((avatar) => {
              const selected = avatar.id === picked;
              return (
                <button
                  key={avatar.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={MASCOT_LABELS[avatar.key as MascotKey]}
                  className={styles.option}
                  data-selected={selected}
                  onClick={() => setPicked(avatar.id)}
                >
                  <Mascot mascot={avatar.key as MascotKey} uid={`g${avatar.key}`} />
                  {selected ? (
                    <span className={styles.tick} aria-hidden="true">
                      <Check />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
