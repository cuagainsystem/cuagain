export type NotificationPreferences = {
  emailUpdates: boolean;
  emailMessages: boolean;
};

export const DEFAULT_PREFERENCES: NotificationPreferences = { emailUpdates: true, emailMessages: false };

export type Conversation = {
  id: string;
  reportId: string | null;
  otherUserId: string;
  otherUsername: string;
  lastMessage: string | null;
  lastMessageAt: string;
  lastSenderId: string | null;
  unreadCount: number;
  iBlocked: boolean;
};

export type ChatMessage = {
  id: string;
  senderId: string;
  /** For a deleted message this is a fixed notice, never the original text. */
  body: string;
  createdAt: string;
  deleted: boolean;
};

export type MessageRequest = {
  id: string;
  requesterId: string;
  recipientId: string;
  otherUsername: string;
  reportId: string | null;
  reportTitle: string | null;
  introMessage: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
};

export type CommunityMessage = {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
  deleted: boolean;
};

export type AbuseKind = 'community_message' | 'private_message' | 'user';
export type AbuseReason = 'spam' | 'harassment' | 'inappropriate' | 'scam' | 'other';

export const ABUSE_REASONS: { value: AbuseReason; label: string }[] = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'scam', label: 'Scam or fraud' },
  { value: 'other', label: 'Something else' },
];

export type ReportStatus = 'open' | 'in_review' | 'dismissed' | 'resolved' | 'actioned';
export type ReportedMessageState = 'visible' | 'deleted_by_sender' | 'removed_by_admin' | 'missing';

/** One report as an administrator sees it, with everything needed to investigate it. */
export type AbuseReportItem = {
  id: string;
  kind: AbuseKind;
  reason: AbuseReason;
  details: string | null;
  /** The message text exactly as it was when it was reported. */
  snapshot: string | null;
  status: ReportStatus;
  handledNote: string | null;
  handledAt: string | null;
  createdAt: string;
  reporterName: string;
  targetName: string;
  targetEmail: string;
  targetAccountStatus: string;
  targetReportCount: number;
  messageState: ReportedMessageState | null;
  messageSentAt: string | null;
};

export type ReviewAction = 'start_review' | 'dismiss' | 'resolve' | 'remove_message';

export const MESSAGE_LIMITS = { private: 2000, community: 500, request: 500 } as const;
