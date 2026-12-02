import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { isStandaloneApp } from '../../utils/standalone';
import { ROUTES } from '../../utils/routes';

/*
  The installed app is only for signing in, the student portal and the admin dashboard.
  The public landing page stays an ordinary website, so inside the installed app it sends people to sign in.
*/
export function StandaloneGate({ children }: { children: ReactNode }) {
  if (isStandaloneApp()) return <Navigate to={ROUTES.login} replace />;
  return <>{children}</>;
}
