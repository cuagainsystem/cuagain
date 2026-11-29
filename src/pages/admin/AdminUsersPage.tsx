import { useCallback, useState, type FormEvent } from 'react';
import { Ban, RotateCcw, Search, ShieldCheck, Users } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Dialog } from '../../components/common/Dialog';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { PageLoader } from '../../components/common/PageLoader';
import { Pagination } from '../../components/common/Pagination';
import { SelectField } from '../../components/forms/SelectField';
import { TextField } from '../../components/forms/TextField';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { listUsers, setAccountStatus, setUserRole } from '../../services/adminService';
import { ADMIN_PAGE_SIZE, type AdminUser, type UserFilters } from '../../types/admin';
import type { AppRole } from '../../types/database';
import { ROLE_LABELS } from '../../utils/adminLabels';
import { formatReportDate } from '../../utils/formatDate';
import styles from './Admin.module.css';

const NO_FILTERS: UserFilters = { search: '', userType: '', status: '' };
const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as AppRole[]).map((value) => ({ value, label: ROLE_LABELS[value] }));

type Action = { kind: 'status'; user: AdminUser } | { kind: 'role'; user: AdminUser };

export function AdminUsersPage() {
  const { user: me, profile } = useAuth();
  const isSuper = profile?.role === 'super_admin';
  const [draft, setDraft] = useState<UserFilters>(NO_FILTERS);
  const [filters, setFilters] = useState<UserFilters>(NO_FILTERS);
  const [page, setPage] = useState(1);
  const load = useCallback(() => listUsers(filters, page), [filters, page]);
  const { result, reload } = useResource(load);

  const [action, setAction] = useState<Action | null>(null);
  const [newRole, setNewRole] = useState<AppRole>('student');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function apply(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setFilters(draft);
  }

  function reset() {
    setDraft(NO_FILTERS);
    setFilters(NO_FILTERS);
    setPage(1);
  }

  function open(next: Action) {
    setAction(next);
    setError(null);
    if (next.kind === 'role') setNewRole(next.user.role);
  }

  async function confirm() {
    if (!action) return;
    setBusy(true);
    setError(null);
    const outcome =
      action.kind === 'status'
        ? await setAccountStatus(action.user.id, action.user.status === 'active' ? 'suspended' : 'active')
        : await setUserRole(action.user.id, newRole);
    setBusy(false);
    if (!outcome.ok) {
      setError(outcome.message);
      return;
    }
    setAction(null);
    reload();
  }

  const pageCount = result && result.ok ? Math.max(1, Math.ceil(result.data.total / ADMIN_PAGE_SIZE)) : 1;
  const suspending = action?.kind === 'status' && action.user.status === 'active';

  return (
    <div className={`container ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>Users</h1>
        <p className={styles.lead}>Find an account, see its permitted details, and suspend or restore it.</p>
      </header>

      <form className={styles.filters} onSubmit={apply} role="search" aria-label="Find users">
        <TextField label="Search" placeholder="Name, student ID or email" icon={Search} value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
        <SelectField
          label="Account type"
          placeholder="All types"
          value={draft.userType}
          options={[{ value: 'student', label: 'Student' }, { value: 'staff', label: 'Staff' }, { value: 'teacher', label: 'Teacher' }]}
          onChange={(e) => setDraft({ ...draft, userType: e.target.value as UserFilters['userType'] })}
        />
        <SelectField
          label="Status"
          placeholder="Any status"
          value={draft.status}
          options={[{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }]}
          onChange={(e) => setDraft({ ...draft, status: e.target.value as UserFilters['status'] })}
        />
        <div className={styles.filterActions}>
          <Button type="submit" leadingIcon={Search}>Search</Button>
          <Button type="button" variant="ghost" onClick={reset}>Clear</Button>
        </div>
      </form>

      {result === null ? (
        <PageLoader label="Loading accounts" />
      ) : !result.ok ? (
        <EmptyState tone="error" title="We could not load accounts" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      ) : result.data.items.length === 0 ? (
        <EmptyState icon={Users} title="No accounts match">Try a different search or clear the filters.</EmptyState>
      ) : (
        <>
          <p className={styles.muted} aria-live="polite">{result.data.total} {result.data.total === 1 ? 'account' : 'accounts'}</p>
          <ul className={styles.list}>
            {result.data.items.map((u) => {
              const isMe = u.id === me?.id;
              const staffAccount = u.role === 'admin' || u.role === 'super_admin';
              return (
                <li key={u.id} className={styles.item}>
                  <div className={styles.itemMain}>
                    <span className={styles.itemTitle}>{u.username}{isMe ? ' (you)' : ''}</span>
                    <span className={styles.badges}>
                      <Badge tone={staffAccount ? 'primary' : 'neutral'}>{ROLE_LABELS[u.role]}</Badge>
                      <Badge tone={u.status === 'active' ? 'success' : 'warning'}>{u.status === 'active' ? 'Active' : 'Suspended'}</Badge>
                    </span>
                    <span className={styles.facts}>
                      <span>ID {u.studentId}</span>
                      <span>{u.email}</span>
                    </span>
                    <span className={styles.facts}>
                      <span>Joined {formatReportDate(u.createdAt)}</span>
                      <span>{u.reportCount} reports</span>
                      <span>{u.claimCount} claims</span>
                    </span>
                  </div>
                  <div className={styles.itemActions}>
                    {isSuper && !isMe ? (
                      <Button variant="secondary" size="sm" leadingIcon={ShieldCheck} onClick={() => open({ kind: 'role', user: u })}>Change role</Button>
                    ) : null}
                    {isMe ? null : (
                      <Button variant="secondary" size="sm" leadingIcon={u.status === 'active' ? Ban : RotateCcw} onClick={() => open({ kind: 'status', user: u })}>
                        {u.status === 'active' ? 'Suspend' : 'Restore'}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </>
      )}

      <Dialog
        open={action !== null}
        onClose={() => (busy ? undefined : setAction(null))}
        title={action?.kind === 'role' ? `Change role for ${action.user.username}` : suspending ? `Suspend ${action?.user.username}?` : `Restore ${action?.user.username}?`}
        description={
          action?.kind === 'role'
            ? 'Administrators can review claims and manage accounts. There must always be one active super admin.'
            : suspending
              ? 'They will not be able to post, claim or message until restored. Their existing reports stay as they are.'
              : 'They will be able to use CUAgain again.'
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setAction(null)} disabled={busy}>Cancel</Button>
            <Button onClick={confirm} loading={busy}>{action?.kind === 'role' ? 'Save role' : suspending ? 'Suspend' : 'Restore'}</Button>
          </>
        }
      >
        <div className={styles.dialogStack}>
          {action?.kind === 'role' ? <SelectField label="Role" value={newRole} options={ROLE_OPTIONS} onChange={(e) => setNewRole(e.target.value as AppRole)} /> : null}
          {error ? <FormNotice tone="error">{error}</FormNotice> : null}
        </div>
      </Dialog>
    </div>
  );
}
