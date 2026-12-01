import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Send } from 'lucide-react';
import { FormNotice } from '../common/FormNotice';
import styles from './Chat.module.css';

type MessageComposerProps = {
  label: string;
  placeholder?: string;
  maxLength: number;
  /** Returns an error message to show, or null when the message was sent. */
  onSend: (text: string) => Promise<string | null>;
};

/*
  A compact Messenger-style bar: one growing text box and a round send button.
  Enter sends, Shift+Enter makes a new line. The text stays in the box if sending fails.
*/
export function MessageComposer({ label, placeholder, maxLength, onSend }: MessageComposerProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);

  // Grow with the text (up to about five lines), shrink back after sending.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 120)}px`;
  }, [text]);

  async function submit() {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    const problem = await onSend(trimmed);
    setSending(false);
    if (problem) setError(problem);
    else setText('');
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void submit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submit();
    }
  }

  const nearLimit = text.length >= maxLength * 0.8;

  return (
    <form className={styles.composer} onSubmit={handleSubmit}>
      {error ? <FormNotice tone="error">{error}</FormNotice> : null}
      <div className={styles.composerRow}>
        <textarea
          ref={boxRef}
          className={styles.composerInput}
          aria-label={label}
          placeholder={placeholder}
          value={text}
          maxLength={maxLength}
          rows={1}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button type="submit" className={styles.sendButton} aria-label="Send message" disabled={!text.trim() || sending} data-busy={sending}>
          <Send aria-hidden="true" />
        </button>
      </div>
      {nearLimit ? (
        <span className={styles.charCount}>
          {text.length} / {maxLength}
        </span>
      ) : null}
    </form>
  );
}
