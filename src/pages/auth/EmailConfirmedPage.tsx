import { CircleAlert, CircleCheck, LogIn } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AuthShell } from '../../components/auth/AuthShell';
import { FormNotice } from '../../components/common/FormNotice';
import { ButtonLink } from '../../components/common/ButtonLink';
import { useAuthLinkError } from '../../hooks/useAuthLinkError';
import { ROUTES } from '../../utils/routes';
import formStyles from '../../components/auth/AuthForm.module.css';

/*
  Where the link in the verification email lands. Opening the link is what confirms the account, so
  this page only tells the person what happened. If the link was expired or already used, Supabase
  adds the problem to the address and the page says so instead of claiming success.
*/
export function EmailConfirmedPage() {
  const linkError = useAuthLinkError();

  if (linkError) {
    return (
      <AuthShell
        title="This link cannot be used"
        subtitle="The confirmation link is no longer valid."
        footer={
          <>
            Need a new link?{' '}
            <Link to={ROUTES.login} className={formStyles.link}>
              Sign in to request one
            </Link>
          </>
        }
      >
        <div className={formStyles.stack}>
          <span className={formStyles.statusIcon}>
            <CircleAlert aria-hidden="true" />
          </span>
          <FormNotice tone="error">{linkError}</FormNotice>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Registration confirmed"
      subtitle="Your school email address has been verified."
    >
      <div className={formStyles.stack}>
        <span className={`${formStyles.statusIcon} ${formStyles.statusIconSuccess} ${formStyles.statusIconLarge}`}>
          <CircleCheck aria-hidden="true" />
        </span>

        <p role="status">
          Thank you. Your CUAgain account is now active. You can report a lost or found item, browse found items and
          claim what belongs to you.
        </p>

        <div>
          <ButtonLink to={ROUTES.login} leadingIcon={LogIn}>
            Continue to CUAgain
          </ButtonLink>
        </div>
      </div>
    </AuthShell>
  );
}
