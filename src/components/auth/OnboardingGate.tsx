import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { PageLoader } from '../common/PageLoader';
import { useAuth } from '../../hooks/useAuth';
import { isAdminRole } from '../../types/database';
import { ROUTES } from '../../utils/routes';

/*
  Shows the welcome tutorial once to each new student, staff or teacher account.
  It sits after the sign-in and email checks, so it never replaces them: only a signed-in,
  verified person can reach it. Administrators never see it.
*/
export function OnboardingGate() {
  const { profile, profileStatus } = useAuth();
  const location = useLocation();

  if (profileStatus === 'loading') return <PageLoader label="Getting your portal ready" />;

  if (profileStatus === 'ready' && profile && !isAdminRole(profile.role) && !profile.onboarding_completed) {
    return <Navigate to={ROUTES.welcome} replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
