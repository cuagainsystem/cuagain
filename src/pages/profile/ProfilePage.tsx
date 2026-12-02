import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { AvatarPickerDialog } from '../../components/avatar/AvatarPickerDialog';
import { Button } from '../../components/common/Button';
import { FormNotice } from '../../components/common/FormNotice';
import { UserDot } from '../../components/communication/UserDot';
import { PageHeading } from '../../components/shell/PageHeading';
import { useAuth } from '../../hooks/useAuth';
import { isAdminRole } from '../../types/database';
import { formatTimestamp } from '../../utils/formatDate';
import styles from './ProfilePage.module.css';

const TYPE_LABELS = { student: 'Student', staff: 'Staff', teacher: 'Teacher' } as const;
const ROLE_LABELS = { student: 'Student', staff: 'Staff', teacher: 'Teacher', admin: 'Administrator', super_admin: 'Super administrator' } as const;

/** Read-only account details. The ID and email are private: the database only returns your own. */
export function ProfilePage() {
  const { profile, profileStatus, user } = useAuth();
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <div className={styles.page}>
      <PageHeading title="My profile" lead="Your account information in CUAgain. Only you and the lost and found office can see your ID and email." />

      {profile ? (
        <section className={styles.card} aria-label="Account details">
          <div className={styles.avatarColumn}>
            <div className={styles.avatar}>
              <UserDot name={profile.username} />
            </div>
            <Button variant="secondary" size="sm" leadingIcon={Pencil} onClick={() => setPickerOpen(true)}>
              Change avatar
            </Button>
          </div>
          <div className={styles.body}>
            <h2 className={styles.name}>{profile.username}</h2>
            <p className={styles.sub}>
              {isAdminRole(profile.role) ? ROLE_LABELS[profile.role] : `${TYPE_LABELS[profile.user_type]} member`} · CUAgain
            </p>
            <dl className={styles.grid}>
              <div className={styles.field}>
                <dt>Username</dt>
                <dd>{profile.username}</dd>
              </div>
              <div className={styles.field}>
                <dt>Account type</dt>
                <dd>{TYPE_LABELS[profile.user_type]}</dd>
              </div>
              <div className={styles.field}>
                <dt>School ID</dt>
                <dd>{profile.student_id}</dd>
              </div>
              <div className={styles.field}>
                <dt>School email</dt>
                <dd className={styles.email}>{profile.email || user?.email}</dd>
              </div>
              <div className={styles.field}>
                <dt>Account status</dt>
                <dd>{profile.status === 'active' ? 'Active' : 'Suspended'}</dd>
              </div>
              <div className={styles.field}>
                <dt>Member since</dt>
                <dd>{formatTimestamp(profile.created_at)}</dd>
              </div>
            </dl>
          </div>
        </section>
      ) : profileStatus === 'loading' ? (
        <p className={styles.muted}>Loading your details...</p>
      ) : (
        <FormNotice tone="error">We could not load your account details. Please refresh the page.</FormNotice>
      )}
      {pickerOpen ? <AvatarPickerDialog onClose={() => setPickerOpen(false)} /> : null}
    </div>
  );
}