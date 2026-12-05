import { ArrowDown, MessageSquare, Send } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { sendChatMessage } from '../realtime/graphHubClient';
import { useGraphStore } from '../store/useGraphStore';

function formatLocalTime(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }
  return parsed.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function GroupChatPanel() {
  const chatMessages = useGraphStore((state) => state.chatMessages);
  const currentUser = useGraphStore((state) => state.currentUser);
  const connectionState = useGraphStore((state) => state.connectionState);
  const addToast = useGraphStore((state) => state.addToast);

  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [seenMessageId, setSeenMessageId] = useState<string | null>(null);

  const messagesRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isAtBottomRef = useRef(true);

  const orderedMessages = useMemo(() => {
    if (chatMessages.length <= 1) {
      return chatMessages;
    }
    return [...chatMessages].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt),
    );
  }, [chatMessages]);

  const latestMessageId = orderedMessages[orderedMessages.length - 1]?.id ?? null;
  const hasNewBelow =
    !isAtBottom && latestMessageId !== null && latestMessageId !== seenMessageId;

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = 'auto') => {
      const el = messagesRef.current;
      if (el) {
        el.scrollTo({ top: el.scrollHeight, behavior });
      }
      isAtBottomRef.current = true;
      setIsAtBottom(true);
      setSeenMessageId(latestMessageId);
    },
    [latestMessageId],
  );

  useEffect(() => {
    if (!isAtBottomRef.current) {
      return;
    }
    const el = messagesRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [orderedMessages]);

  function handleScroll() {
    const el = messagesRef.current;
    if (!el) {
      return;
    }
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 48;

    if (nearBottom === isAtBottomRef.current) {
      return;
    }

    isAtBottomRef.current = nearBottom;
    setIsAtBottom(nearBottom);
    setSeenMessageId(latestMessageId);
  }

  const isDisconnected = connectionState !== 'connected';
  const canSubmit = !isDisconnected && !isSending && draft.trim().length > 0;

  async function submitMessage() {
    const trimmed = draft.trim();
    if (!trimmed || isDisconnected || isSending) {
      return;
    }

    setIsSending(true);
    try {
      await sendChatMessage(trimmed);
      setDraft('');
      scrollToBottom('smooth');
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus();
      });
    } catch (err) {
      addToast(
        'error',
        err instanceof Error ? err.message : 'Failed to send chat message.',
      );
    } finally {
      setIsSending(false);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitMessage();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitMessage();
    }
  }

  return (
    <section className="vg-chat-panel" aria-label="Group chat">
      <header className="vg-panel-header">
        <div className="vg-panel-title-group">
          <MessageSquare size={14} className="vg-panel-icon" aria-hidden="true" />
          <h2 className="vg-panel-title">Group Chat</h2>
        </div>
        <span className="vg-panel-subtitle">All offices</span>
      </header>

      <div className="vg-chat-body">
        <div
          ref={messagesRef}
          className="vg-chat-messages vg-scroll"
          onScroll={handleScroll}
          role="log"
          aria-live="polite"
          aria-label="Chat messages"
        >
          {orderedMessages.length === 0 ? (
            <div className="vg-chat-empty">
              No messages yet. Say hello or ask the team about a project!
            </div>
          ) : (
            orderedMessages.map((msg) => {
              const isSelf = msg.userId === currentUser?.id;
              return (
                <article
                  key={msg.id}
                  className={`vg-chat-message ${isSelf ? 'is-self' : ''}`}
                >
                  <div className="vg-chat-meta">
                    <span className="vg-chat-author">
                      {msg.authorName}
                      {isSelf && <span className="vg-you-badge"> (You)</span>}
                    </span>
                    <time
                      className="vg-chat-time"
                      dateTime={msg.createdAt}
                      title={new Date(msg.createdAt).toLocaleString()}
                    >
                      {formatLocalTime(msg.createdAt)}
                    </time>
                  </div>
                  <div className="vg-chat-text">{msg.content}</div>
                </article>
              );
            })
          )}
        </div>

        {hasNewBelow && (
          <button
            type="button"
            className="vg-chat-new-pill"
            onClick={() => scrollToBottom('smooth')}
          >
            <span>New messages</span>
            <ArrowDown size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      <form className="vg-chat-form" onSubmit={handleFormSubmit}>
        <textarea
          ref={textareaRef}
          className="vg-chat-input vg-scroll"
          rows={2}
          maxLength={2000}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isDisconnected || isSending}
          placeholder={
            isDisconnected
              ? 'Waiting for live connection…'
              : 'Message the team… (Enter to send)'
          }
          aria-label="Chat message"
        />
        <button
          type="submit"
          className="vg-chat-send-btn"
          disabled={!canSubmit}
          title={isDisconnected ? 'Disconnected' : 'Send message'}
          aria-label="Send message"
        >
          <Send size={15} aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
