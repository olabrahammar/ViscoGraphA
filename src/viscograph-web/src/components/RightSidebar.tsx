import { MessageSquare, PanelRightClose, PanelRightOpen, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useGraphStore } from '../store/useGraphStore';
import { GroupChatPanel } from './GroupChatPanel';
import { OnlineUsersPanel } from './OnlineUsersPanel';

export function RightSidebar() {
  const onlineUsers = useGraphStore((state) => state.onlineUsers);
  const chatMessages = useGraphStore((state) => state.chatMessages);
  const connectionState = useGraphStore((state) => state.connectionState);

  const [isOpen, setIsOpen] = useState(true);
  const [lastReadMessageId, setLastReadMessageId] = useState<string | null>(null);

  const unreadCount = useMemo(() => {
    if (isOpen || chatMessages.length === 0) {
      return 0;
    }
    if (!lastReadMessageId) {
      return chatMessages.length;
    }
    const lastIdx = chatMessages.findIndex((m) => m.id === lastReadMessageId);
    if (lastIdx === -1) {
      return chatMessages.length;
    }
    return Math.max(0, chatMessages.length - 1 - lastIdx);
  }, [isOpen, chatMessages, lastReadMessageId]);

  function handleCollapse() {
    const latestId = chatMessages[chatMessages.length - 1]?.id ?? null;
    setLastReadMessageId(latestId);
    setIsOpen(false);
  }

  function handleExpand() {
    const latestId = chatMessages[chatMessages.length - 1]?.id ?? null;
    setLastReadMessageId(latestId);
    setIsOpen(true);
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        className="vg-sidebar-collapsed-tab vg-glass"
        onClick={handleExpand}
        aria-label={`Open team presence and chat (${onlineUsers.length} online${unreadCount > 0 ? `, ${unreadCount} unread messages` : ''})`}
        title="Show Online Users & Group Chat"
      >
        <span
          className={`vg-status-dot is-${connectionState}`}
          aria-hidden="true"
        />
        <span className="vg-sidebar-tab-metric">
          <Users size={14} aria-hidden="true" />
          <span>{onlineUsers.length}</span>
        </span>
        <span className="vg-sidebar-tab-divider" aria-hidden="true" />
        <span className="vg-sidebar-tab-metric">
          <MessageSquare size={14} aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="vg-unread-badge">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </span>
        <PanelRightOpen size={15} className="vg-sidebar-tab-chevron" aria-hidden="true" />
      </button>
    );
  }

  return (
    <aside className="vg-right-sidebar vg-glass" aria-label="Team presence and group chat">
      <OnlineUsersPanel
        headerAction={
          <button
            type="button"
            className="vg-icon-close-btn"
            onClick={handleCollapse}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelRightClose size={15} aria-hidden="true" />
          </button>
        }
      />
      <div className="vg-sidebar-divider" aria-hidden="true" />
      <GroupChatPanel />
    </aside>
  );
}
