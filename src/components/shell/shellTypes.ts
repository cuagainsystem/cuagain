import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export type ShellItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Decides when the item is highlighted. Defaults to "this address or anything under it". */
  isActive?: (pathname: string) => boolean;
  /** A small number or dot shown on the right (unread counts). */
  badge?: ReactNode;
  /** Shown a step in, under the item above it (Messages sits under Community Chat). */
  nested?: boolean;
  /** When set, the item is a button that runs this instead of going to `to` (used to open a dialog). */
  onSelect?: () => void;
};

export type ShellGroup = {
  label: string;
  items: ShellItem[];
};

export function isItemActive(item: ShellItem, pathname: string): boolean {
  if (item.isActive) return item.isActive(pathname);
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}
