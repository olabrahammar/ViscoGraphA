import { ArrowDown, MessageSquare, Send } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { sendChatMessage } from '../realtime/graphHubClient';
import { useGraphStore } from '../store/useGraphStore';
import { NODE_TYPE_META, type NodeDto } from '../types/graph';

export interface GroupChatPanelProps {
  onZoomToNode: (nodeId: string) => void;
  showHeader?: boolean;
}

interface MentionTrigger {
  start: number;
  end: number;
  query: string;
}

const MAX_MENTION_RESULTS = 8;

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

function detectMentionTrigger(
  text: string,
  cursorPos: number,
): MentionTrigger | null {
  const beforeCursor = text.slice(0, cursorPos);
  const match = /(?:^|\s)@([^@\n\r[\]()]{0,40})$/.exec(beforeCursor);
  if (!match) {
    return null;
  }

  const query = match[1];
  if (query.startsWith(' ')) {
    return null;
  }

  const start = beforeCursor.length - query.length - 1;
  return {
    start,
    end: cursorPos,
    query,
  };
}

function renderMessageContent(
  content: string,
  nodesById: Record<string, NodeDto>,
  onSelectMention: (nodeId: string) => void,
): ReactNode[] {
  const regex = /@\[([^\]]+)\]\(node:([0-9a-fA-F-]+)\)/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      parts.push(content.slice(lastIndex, match.index));
    }

    const label = match[1];
    const nodeId = match[2];
    const liveNode = nodesById[nodeId];

    if (liveNode) {
      const meta = NODE_TYPE_META[liveNode.type];
      parts.push(
        <button
          key={`${nodeId}-${match.index}`}
          type="button"
          className="vg-mention-pill"
          onClick={() => onSelectMention(nodeId)}
          title={`Zoom to ${liveNode.name} (${meta.label})`}
        >
          <span
            className="vg-type-dot"
            style={{ backgroundColor: meta.color }}
            aria-hidden="true"
          />
          <span>@{liveNode.name}</span>
        </button>,
      );
    } else {
      parts.push(
        <span
          key={`${nodeId}-${match.index}`}
          className="vg-mention-pill is-deleted"
          title="This node has been deleted"
        >
          @{label} (deleted)
        </span>,
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < content.length) {
    parts.push(content.slice(lastIndex));
  }

  return parts;
}

export function GroupChatPanel({
  onZoomToNode,
  showHeader = true,
}: GroupChatPanelProps) {
  const chatMessages = useGraphStore((state) => state.chatMessages);
  const currentUser = useGraphStore((state) => state.currentUser);
  const connectionState = useGraphStore((state) => state.connectionState);
  const nodesById = useGraphStore((state) => state.nodesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const toggleVisibleType = useGraphStore((state) => state.toggleVisibleType);
  const selectNode = useGraphStore((state) => state.selectNode);
  const addToast = useGraphStore((state) => state.addToast);

  const [draft, setDraft] = useState('');
  const [cursorPos, setCursorPos] = useState(0);
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const [dismissedTriggerStart, setDismissedTriggerStart] = useState<number | null>(
    null,
  );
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

  const rawTrigger = useMemo(
    () => detectMentionTrigger(draft, cursorPos),
    [draft, cursorPos],
  );

  const mentionTrigger =
    rawTrigger && rawTrigger.start !== dismissedTriggerStart
      ? rawTrigger
      : null;

  const mentionMatches = useMemo(() => {
    if (!mentionTrigger) {
      return [];
    }

    const trimmed = mentionTrigger.query.trim().toLowerCase();
    const allNodes = Object.values(nodesById);

    if (!trimmed) {
      return allNodes
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, MAX_MENTION_RESULTS);
    }

    const scored: Array<{ node: NodeDto; score: number }> = [];
    for (const node of allNodes) {
      const nameLower = node.name.toLowerCase();
      const typeLower = node.type.toLowerCase();
      const metaLabelLower = NODE_TYPE_META[node.type].label.toLowerCase();

      if (nameLower.startsWith(trimmed)) {
        scored.push({ node, score: 0 });
      } else if (nameLower.includes(trimmed)) {
        scored.push({ node, score: 1 });
      } else if (
        typeLower.includes(trimmed) ||
        metaLabelLower.includes(trimmed)
      ) {
        scored.push({ node, score: 2 });
      }
    }

    scored.sort(
      (a, b) => a.score - b.score || a.node.name.localeCompare(b.node.name),
    );
    return scored.slice(0, MAX_MENTION_RESULTS).map((item) => item.node);
  }, [mentionTrigger, nodesById]);

  const isMentionMenuOpen = mentionTrigger !== null;
  const safeMentionIndex =
    mentionMatches.length > 0
      ? Math.min(activeMentionIndex, mentionMatches.length - 1)
      : 0;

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

  function handleMentionClick(nodeId: string) {
    const node = nodesById[nodeId];
    if (!node) {
      return;
    }
    if (!visibleTypes[node.type]) {
      toggleVisibleType(node.type);
    }
    selectNode(nodeId);
    onZoomToNode(nodeId);
  }

  function insertMention(node: NodeDto) {
    if (!mentionTrigger) {
      return;
    }

    const safeName = node.name.replace(/\]/g, '');
    const token = `@[${safeName}](node:${node.id}) `;
    const nextDraft =
      draft.slice(0, mentionTrigger.start) +
      token +
      draft.slice(mentionTrigger.end);
    const nextCursor = mentionTrigger.start + token.length;

    setDraft(nextDraft);
    setCursorPos(nextCursor);
    setActiveMentionIndex(0);
    setDismissedTriggerStart(null);

    window.requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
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
      setCursorPos(0);
      setActiveMentionIndex(0);
      setDismissedTriggerStart(null);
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
    if (isMentionMenuOpen) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDismissedTriggerStart(mentionTrigger.start);
        return;
      }

      if (mentionMatches.length > 0) {
        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setActiveMentionIndex((prev) => (prev + 1) % mentionMatches.length);
          return;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setActiveMentionIndex(
            (prev) => (prev - 1 + mentionMatches.length) % mentionMatches.length,
          );
          return;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          event.preventDefault();
          const chosen = mentionMatches[safeMentionIndex] ?? mentionMatches[0];
          if (chosen) {
            insertMention(chosen);
          }
          return;
        }
      }
    }

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitMessage();
    }
  }

  function syncCursorFromElement(el: HTMLTextAreaElement) {
    const nextPos = el.selectionStart ?? el.value.length;
    setCursorPos(nextPos);
    const nextTrigger = detectMentionTrigger(el.value, nextPos);
    if (!nextTrigger || nextTrigger.start !== dismissedTriggerStart) {
      setDismissedTriggerStart(null);
    }
  }

  return (
    <section className="vg-chat-panel" aria-label="Group chat">
      {showHeader && (
        <header className="vg-panel-header">
          <div className="vg-panel-title-group">
            <MessageSquare
              size={14}
              className="vg-panel-icon"
              aria-hidden="true"
            />
            <h2 className="vg-panel-title">Group Chat</h2>
          </div>
          <span className="vg-panel-subtitle">All offices</span>
        </header>
      )}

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
              No messages yet. Say hello or type <code>@</code> to mention a
              graph node!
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
                  <div className="vg-chat-text">
                    {renderMessageContent(
                      msg.content,
                      nodesById,
                      handleMentionClick,
                    )}
                  </div>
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
        {isMentionMenuOpen && (
          <div
            className="vg-mention-menu vg-glass vg-scroll"
            role="listbox"
            aria-label="Mention a graph node"
          >
            {mentionMatches.length === 0 ? (
              <div className="vg-mention-empty">No matching nodes</div>
            ) : (
              mentionMatches.map((node, index) => {
                const meta = NODE_TYPE_META[node.type];
                const isActive = index === safeMentionIndex;
                return (
                  <button
                    key={node.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    className={`vg-mention-option ${isActive ? 'is-active' : ''}`}
                    onMouseEnter={() => setActiveMentionIndex(index)}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      insertMention(node);
                    }}
                  >
                    <span className="vg-mention-option-left">
                      <span
                        className="vg-type-dot"
                        style={{ backgroundColor: meta.color }}
                        aria-hidden="true"
                      />
                      <span className="vg-mention-option-name">
                        {node.name}
                      </span>
                    </span>
                    <span
                      className="vg-mention-option-type"
                      style={{ color: meta.color }}
                    >
                      {meta.label}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}

        <textarea
          ref={textareaRef}
          className="vg-chat-input vg-scroll"
          rows={2}
          maxLength={2000}
          value={draft}
          onChange={(event) => {
            const nextValue = event.target.value;
            const nextCursor =
              event.target.selectionStart ?? nextValue.length;
            setDraft(nextValue);
            setCursorPos(nextCursor);
            setActiveMentionIndex(0);
            const nextTrigger = detectMentionTrigger(nextValue, nextCursor);
            if (!nextTrigger || nextTrigger.start !== dismissedTriggerStart) {
              setDismissedTriggerStart(null);
            }
          }}
          onClick={(event) => syncCursorFromElement(event.currentTarget)}
          onKeyUp={(event) => syncCursorFromElement(event.currentTarget)}
          onKeyDown={handleKeyDown}
          disabled={isDisconnected || isSending}
          placeholder={
            isDisconnected
              ? 'Waiting for live connection…'
              : 'Message the team… (@ to mention node)'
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
