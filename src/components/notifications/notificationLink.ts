import type { NotificationItem } from '../../services/dashboardService';

export type NotificationAction = { label: string; to: string; reportId?: string };

/** Works out what a notification can lead to. Only addresses inside the app are ever used. */
export function actionFor(item: NotificationItem): NotificationAction | null {
  const to = item.link && item.link.startsWith('/') && !item.link.startsWith('//') ? item.link : null;
  if (!to) return null;

  const report = /^\/reports\/([^/?#]+)$/.exec(to);
  if (report && report[1] !== 'new') return { label: 'View item', to, reportId: report[1] };
  if (to.startsWith('/claims/') || to.startsWith('/admin/claims/')) return { label: 'View claim', to };
  if (to.startsWith('/messages')) return { label: 'Open messages', to };
  return { label: 'Open', to };
}
