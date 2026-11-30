import { Outlet, useParams } from 'react-router-dom';
import { PageHeading } from '../../components/shell/PageHeading';
import { MessagesPage } from './MessagesPage';
import styles from './MessagesLayout.module.css';

/*
  Two panes: your conversations on the left, the open conversation on the right.
  On a phone only one shows at a time, with a back link on the conversation.
*/
export function MessagesLayout() {
  const { conversationId } = useParams();

  return (
    <div className={styles.page}>
      <PageHeading title="Messages" lead="Private conversations about lost and found items." />
      <div className={styles.split} data-thread={conversationId ? 'open' : 'none'}>
        <section className={styles.list} aria-label="Your conversations">
          <MessagesPage activeId={conversationId} />
        </section>
        <section className={styles.pane} aria-label="Conversation">
          <Outlet />
        </section>
      </div>
    </div>
  );
}

/** Shown on the right until a conversation is chosen. */
export function MessagesIndex() {
  return (
    <div className={styles.placeholder}>
      <h2>Your private messages</h2>
      <p>Choose a conversation on the left. To start a new one, open an item and send a message request, or answer a request waiting for you.</p>
    </div>
  );
}
