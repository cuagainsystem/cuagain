import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Flag, Trash2, Undo2 } from 'lucide-react';
import { Button } from '../../components/common/Button';
import { ButtonLink } from '../../components/common/ButtonLink';
import { EmptyState } from '../../components/common/EmptyState';
import { FormNotice } from '../../components/common/FormNotice';
import { PageLoader } from '../../components/common/PageLoader';
import { DeleteMessageDialog } from '../../components/communication/DeleteMessageDialog';
import { MessageBubble, type MessageAction } from '../../components/communication/MessageBubble';
import { MessageComposer } from '../../components/communication/MessageComposer';
import { ReportAbuseDialog } from '../../components/communication/ReportAbuseDialog';
import { UserDot } from '../../components/communication/UserDot';
import { Dialog } from '../../components/common/Dialog';
import chat from '../../components/communication/Chat.module.css';
import styles from '../../components/communication/Communication.module.css';
import { useAuth } from '../../hooks/useAuth';
import { useLiveResource } from '../../hooks/useLiveResource';
import { CONVERSATIONS_CHANGED } from './MessagesPage';
import { refreshUnreadCounts } from '../../hooks/useUnreadCounts';
import { blockUser, deleteMyMessage, getConversation, listMessages, markConversationRead, sendMessage, unblockUser } from '../../services/messageService';
import { failure, success, type Result } from '../../services/result';
import { MESSAGE_LIMITS, type ChatMessage, type Conversation } from '../../types/communication';
import { chatRuns } from '../../utils/chatRuns';
import { formatTimestamp } from '../../utils/formatDate';
import { reportRoutes, ROUTES } from '../../utils/routes';

const LIVE = [{ table: 'messages' }] as const;

type Loaded = { conversation: Conversation; messages: ChatMessage[] } | null;

type ReportTarget = { kind: 'private_message' | 'user'; id: string; quote?: string; key: string };

export function ConversationPage() {
  const { conversationId = '' } = useParams();
  const { user } = useAuth();
  const userId = user?.id ?? '';

  const load = useCallback(async (): Promise<Result<Loaded>> => {
    const [conversation, messages] = await Promise.all([getConversation(conversationId), listMessages(conversationId)]);
    if (!conversation.ok) return failure(conversation.message);
    if (!conversation.data) return success(null);
    if (!messages.ok) return failure(messages.message);
    return success({ conversation: conversation.data, messages: messages.data });
  }, [conversationId]);
  const { result, reload } = useLiveResource(load, LIVE, 6000);

  const [blockOpen, setBlockOpen] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [target, setTarget] = useState<ReportTarget | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [deleting, setDeleting] = useState<ChatMessage | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loaded = result && result.ok ? result.data : null;
  const unread = loaded?.conversation.unreadCount ?? 0;
  const messageCount = loaded?.messages.length ?? 0;
  const messageList = loaded?.messages;
  const runs = useMemo(() => chatRuns(messageList ?? [], (m) => m.senderId, (m) => m.createdAt), [messageList]);

  // Opening the conversation, or receiving a message while it is open, counts as reading it.
  useEffect(() => {
    if (!userId || unread === 0) return;
    void markConversationRead(conversationId, userId).then(refreshUnreadCounts);
  }, [conversationId, userId, unread]);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [messageCount]);

  async function send(text: string): Promise<string | null> {
    const outcome = await sendMessage(conversationId, userId, text);
    if (!outcome.ok) return outcome.message;
    reload();
    return null;
  }

  async function toggleBlock(conversation: Conversation) {
    setBlocking(true);
    setActionError(null);
    const outcome = conversation.iBlocked ? await unblockUser(userId, conversation.otherUserId) : await blockUser(userId, conversation.otherUserId);
    setBlocking(false);
    setBlockOpen(false);
    if (!outcome.ok) setActionError(outcome.message);
    reload();
  }

  async function deleteForEveryone(id: string): Promise<string | null> {
    const outcome = await deleteMyMessage('private_message', id);
    reload();
    window.dispatchEvent(new Event(CONVERSATIONS_CHANGED));
    return outcome.ok ? null : outcome.message;
  }

  function openReport(next: Omit<ReportTarget, 'key'>) {
    setTarget({ ...next, key: `${next.kind}-${next.id}-${Date.now()}` });
    setReportOpen(true);
  }

  if (result === null) return <div className={styles.conversation}><PageLoader label="Loading conversation" /></div>;

  if (!result.ok) {
    return (
      <div className={styles.conversation}>
        <EmptyState tone="error" title="We could not load this conversation" action={<Button variant="secondary" onClick={reload}>Try again</Button>}>
          {result.message}
        </EmptyState>
      </div>
    );
  }

  if (!loaded) {
    return (
      <div className={styles.conversation}>
        <EmptyState title="Conversation not found" action={<ButtonLink to={ROUTES.messages}>Back to messages</ButtonLink>}>
          It may not exist, or it may belong to someone else.
        </EmptyState>
      </div>
    );
  }

  const { conversation, messages } = loaded;

  function actionsFor(message: ChatMessage, mine: boolean): MessageAction[] {
    if (message.deleted) return [];
    if (mine) return [{ label: 'Delete for everyone', icon: Trash2, danger: true, onSelect: () => setDeleting(message) }];
    return [{ label: 'Report message', icon: Flag, onSelect: () => openReport({ kind: 'private_message', id: message.id, quote: message.body }) }];
  }

  return (
    <section className={chat.shell} aria-label={`Conversation with ${conversation.otherUsername}`}>
      <header className={chat.bar}>
        <Link to={ROUTES.messages} className={`${chat.iconButton} ${chat.backLink}`} aria-label="Back to all messages">
          <ArrowLeft aria-hidden="true" />
        </Link>
        <UserDot name={conversation.otherUsername} size="sm" />
        <div className={chat.barText}>
          <h2 className={chat.barTitle}>{conversation.otherUsername}</h2>
          {conversation.reportId ? (
            <span className={chat.barSub}>
              <Link to={reportRoutes.detail(conversation.reportId)}>About an item. View it</Link>
            </span>
          ) : null}
        </div>
        <div className={chat.barActions}>
          <button type="button" className={chat.iconButton} aria-label={`Report ${conversation.otherUsername}`} title="Report this person" onClick={() => openReport({ kind: 'user', id: conversation.otherUserId })}>
            <Flag aria-hidden="true" />
          </button>
          <button
            type="button"
            className={chat.iconButton}
            aria-label={conversation.iBlocked ? `Unblock ${conversation.otherUsername}` : `Block ${conversation.otherUsername}`}
            title={conversation.iBlocked ? 'Unblock' : 'Block'}
            disabled={blocking}
            onClick={() => (conversation.iBlocked ? void toggleBlock(conversation) : setBlockOpen(true))}
          >
            {conversation.iBlocked ? <Undo2 aria-hidden="true" /> : <Ban aria-hidden="true" />}
          </button>
        </div>
      </header>

      {actionError ? (
        <div className={chat.notice}>
          <FormNotice tone="error">{actionError}</FormNotice>
        </div>
      ) : null}

      <div className={chat.thread} role="log" aria-label={`Conversation with ${conversation.otherUsername}`} aria-live="polite">
        {messages.length === 0 ? <p className={chat.empty}>No messages yet. Say hello.</p> : null}
        {messages.map((message, index) => {
          const mine = message.senderId === userId;
          return (
            <MessageBubble
              key={message.id}
              mine={mine}
              body={message.body}
              deleted={message.deleted}
              time={formatTimestamp(message.createdAt)}
              avatarName={conversation.otherUsername}
              runStart={runs[index].runStart}
              runEnd={runs[index].runEnd}
              showAvatar={runs[index].runEnd}
              actions={actionsFor(message, mine)}
              optionsLabel={mine ? 'Options for your message' : `Options for the message from ${conversation.otherUsername}`}
            />
          );
        })}
        <div ref={endRef} />
      </div>

      {conversation.iBlocked ? (
        <div className={chat.notice}>
          <FormNotice tone="info">You blocked this person. Unblock them to send messages again.</FormNotice>
        </div>
      ) : (
        <MessageComposer label="Your message" placeholder="Write a message" maxLength={MESSAGE_LIMITS.private} onSend={send} />
      )}

      <DeleteMessageDialog message={deleting} onClose={() => setDeleting(null)} onConfirm={deleteForEveryone} />

      <Dialog
        open={blockOpen}
        onClose={() => (blocking ? undefined : setBlockOpen(false))}
        title={`Block ${conversation.otherUsername}?`}
        description="They will not be able to send you messages or message requests. You can unblock them any time from this page."
        footer={
          <>
            <Button variant="ghost" onClick={() => setBlockOpen(false)} disabled={blocking}>
              Cancel
            </Button>
            <Button leadingIcon={Ban} onClick={() => void toggleBlock(conversation)} loading={blocking}>
              Block
            </Button>
          </>
        }
      />

      {target ? (
        <ReportAbuseDialog
          key={target.key}
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          kind={target.kind}
          targetId={target.id}
          quote={target.quote}
          title={target.kind === 'user' ? `Report ${conversation.otherUsername}` : 'Report this message'}
        />
      ) : null}
    </section>
  );
}
