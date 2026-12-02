import { ROUTES } from './routes';

/**
 * Reads the page a visitor was trying to reach before being sent to log in.
 * Only on-site paths are accepted, so a crafted link can never send someone to another website.
 */
export function getSafeRedirectPath(locationState: unknown): string {
  if (typeof locationState !== 'object' || locationState === null || !('from' in locationState)) {
    return ROUTES.portal;
  }

  const from = (locationState as { from: unknown }).from;
  const isOnSitePath = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//');
  const isAuthPage = typeof from === 'string' && from.startsWith(ROUTES.login);

  return isOnSitePath && !isAuthPage ? from : ROUTES.portal;
}

/** After signing in: back to the page they wanted, otherwise administrators to the Admin Dashboard and everyone else to the portal. */
export function getPostLoginPath(locationState: unknown, isAdmin: boolean): string {
  const wanted = getSafeRedirectPath(locationState);
  if (wanted !== ROUTES.portal) return wanted;
  return isAdmin ? ROUTES.admin : ROUTES.portal;
}
