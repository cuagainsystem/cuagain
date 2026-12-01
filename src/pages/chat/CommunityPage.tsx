import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flag, Info, ShieldCheck, Trash2, UsersRound } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { Dialog } from '../../components/common/Dialog';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { PageLoader } from '../../components/common/PageLoader';
import { DeleteMessageDialog } from '../../components/communication/DeleteMessageDialog';
import { MessageBubble, type MessageAction } from '../../components/communication/MessageBubble';
import { MessageComposer } from '../../components/communication/MessageComposer';
import { ReportAbuseDialog } from '../../components/communication/ReportAbuseDialog';
import chat from '../../components/communication/Chat.module.css';
import styles from '../../components/communication/Communication.module.css';
import { useAuth } from '../../hooks/useAuth';
import { useLiveResource } from '../../hooks/useLiveResource';
import { refreshUnreadCounts } from '../../hooks/useUnreadCounts';
import { listCommunityMessages, postCommunityMessage, removeCommunityMessage } from '../../services/communityService';
import { deleteMyMessage, listBlockedIds } from '../../services/messageService';
import { failure, success, type Result } from '../../services/result';
import { isAdminRole } from '../../types/database';
import { MESSAGE_LIMITS, type CommunityMessage } from '../../types/communication';
import { chatRuns } from '../../utils/chatRuns';
import { markCommunitySeen } from '../../utils/communitySeen';
import { formatTimestamp } from '../../utils/formatDate';

const LIVE = [{ table: 'community_messages' }] as const;

type Loaded = { messages: CommunityMessage[]; blocked: string[] };

export function CommunityPage() {
  const { user, profile } = useAuth();
  const userId = user?.id ?? '';
  const isAdmin = isAdminRole(profile?.role);

  const load = useCallback(async (): Promise<Result<Loaded>> => {
    const [messages, blocked] = await Promise.all([listCommunityMessages(), listBlockedIds(userId)]);
    if (!messages.ok) return failure(messages.message);
    return success({ messages: messages.data, blocked });
  }, [userId]);
  const { result, reload } = useLiveResource(load, LIVE, 6000);

  const [reporting, setReporting] = useState<{ message: CommunityMessage; key: string } | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [deleting, setDeleting] = useState<CommunityMessage | null>(null);
  const [removing, setRemoving] = useState<CommunityMessage | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const visible = useMemo(() => {
    if (!result || !result.ok) return [];
    const hidden = new Set(result.data.blocked);
    return result.data.messages.filter((message) => !hidden.has(message.authorId));
  }, [result]);

  const runs = useMemo(() => chatRuns(visible, (m) => m.authorId, (m) => m.createdAt), [visible]);
  const lastId = visible.length > 0 ? visible[visible.length - 1].id : null;

  // Being on this page counts as having seen the chat, so the dot in the menu clears.
  useEffect(() => {
    markCommunitySeen();
    refreshUnreadCounts();
  }, [lastId]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [lastId]);

  async function send(text: string): Promise<string | null> {
    const outcome = await postCommunityMessage(userId, text);
    if (!outcome.ok) return outcome.message;
    reload();
    return null;
  }

  async function deleteForEveryone(id: string): Promise<string | null> {
    const outcome = await deleteMyMessage('community_message', id);
    reload();
    return outcome.ok ? null : outcome.message;
  }

  async function confirmRemove() {
    if (!removing) return;
    setRemoveBusy(true);
    setError(null);
    const outcome = await removeCommunityMessage(removing.id);
    setRemoveBusy(false);
    setRemoving(null);
    if (!outcome.ok) setError(outcome.message);
    reload();
  }

  function actionsFor(message: CommunityMessage, mine: boolean): MessageAction[] {
    if (message.deleted) return [];
    if (mine) return [{ label: 'Delete for everyone', icon: Trash2, danger: true, onSelect: () => setDeleting(message) }];
    const actions: MessageAction[] = [
      {
        label: 'Report message',
        icon: Flag,
        onSelect: () => {
          setReporting({ message, key: `${message.id}-${Date.now()}` });
          setReportOpen(true);
        },
      },
    ];
    if (isAdmin) actions.push({ label: 'Remove message', icon: Trash2, danger: true, onSelect: () => setRemoving(message) });
    return actions;
  }

  return (
    <div className={chat.page}>
      <section className={chat.shell} aria-label="Community chat">
        <header className={chat.bar}>
          <span className={styles.userDot} aria-hidden="true">
            <UsersRound size={18} />
          </span>
          <div className={chat.barText}>
            <h1 className={chat.barTitle}>Community Chat</h1>
            <span className={chat.barSub}>Help each other find lost items</span>
          </div>
          <div className={chat.barActions}>
            <button type="button" className={chat.iconButton} aria-label="Community guidelines" title="Community guidelines" onClick={() => setGuidelinesOpen(true)}>
              <Info aria-hidden="true" />
            </button>
          </div>
        </header>

        {error ? (
          <div className={chat.notice}>
            <FormNotice tone="error">{error}</FormNotice>
          </div>
        ) : null}

        {result === null ? (
          <PageLoader label="Loading the community chat" />
        ) : !result.ok ? (
          <EmptyState tone="error" title="We could not load the chat" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
            {result.message}
          </EmptyState>
        ) : (
          <>
            <div className={chat.thread} role="log" aria-label="Community messages" aria-live="polite">
              {visible.length === 0 ? <p className={chat.empty}>No messages yet. Start the conversation.</p> : null}
              {visible.map((message, index) => {
                const mine = message.authorId === userId;
                return (
                  <MessageBubble
                    key={message.id}
                    mine={mine}
                    body={message.body}
                    deleted={message.deleted}
                    time={formatTimestamp(message.createdAt)}
                    authorName={mine ? undefined : message.authorName}
                    avatarName={message.authorName}
                    runStart={runs[index].runStart}
                    runEnd={runs[index].runEnd}
                    showAvatar={runs[index].runEnd}
                    actions={actionsFor(message, mine)}
                    optionsLabel={mine ? 'Options for your message' : `Options for the message from ${message.authorName}`}
                  />
                );
              })}
              <div ref={endRef} />
            </div>
            <MessageComposer label="Message the community" placeholder="Write a message" maxLength={MESSAGE_LIMITS.community} onSend={send} />
          </>
        )}
      </section>

      <Dialog open={guidelinesOpen} onClose={() => setGuidelinesOpen(false)} title="Community guidelines" footer={<Button onClick={() => setGuidelinesOpen(false)}>Got it</Button>}>
        <div className={styles.guidelines}>
          <ShieldCheck aria-hidden="true" />
          <ul>
            <li>Be kind and respectful to everyone.</li>
            <li>Never post phone numbers, addresses or ID details.</li>
            <li>Use Report message on anything that looks unsafe.</li>
            <li>For a specific item, message its poster instead.</li>
          </ul>
        </div>
      </Dialog>

      <DeleteMessageDialog message={deleting} onClose={() => setDeleting(null)} onConfirm={deleteForEveryone} />

      {reporting ? (
        <ReportAbuseDialog
          key={reporting.key}
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          kind="community_message"
          targetId={reporting.message.id}
          quote={reporting.message.body}
          title="Report this message"
        />
      ) : null}

      <Dialog
        open={removing !== null}
        onClose={() => (removeBusy ? undefined : setRemoving(null))}
        title="Remove this message?"
        description="It disappears for everyone. This is recorded in the activity log."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoving(null)} disabled={removeBusy}>
              Keep it
            </Button>
            <Button leadingIcon={Trash2} onClick={confirmRemove} loading={removeBusy}>
              Remove
            </Button>
          </>
        }
      >
        {removing ? <p className={styles.quote}>{removing.body}</p> : null}
      </Dialog>
    </div>
  );
}
