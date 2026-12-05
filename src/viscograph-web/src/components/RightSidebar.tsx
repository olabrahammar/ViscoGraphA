import {
  Activity,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useGraphStore } from '../store/useGraphStore';
import { ActivityFeedPanel } from './ActivityFeedPanel';
import { GroupChatPanel } from './GroupChatPanel';
import { OnlineUsersPanel } from './OnlineUsersPanel';

export interface RightSidebarProps {
  onZoomToNode: (nodeId: string) => void;
}

type SidebarTab = 'chat' | 'activity';

export function RightSidebar({ onZoomToNode }: RightSidebarProps) {
  const onlineUsers = useGraphStore((state) => state.onlineUsers);
  const chatMessages = useGraphStore((state) => state.chatMessages);
  const auditEvents = useGraphStore((state) => state.auditEvents);
  const connectionState = useGraphStore((state) => state.connectionState);

  const [isOpen, setIsOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<SidebarTab>('chat');
  const [lastReadMessageId, setLastReadMessageId] = useState<string | null>(
    null,
  );

  const isViewingChat = isOpen && activeTab === 'chat';

  const unreadCount = useMemo(() => {
    if (isViewingChat || chatMessages.length === 0) {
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
  }, [isViewingChat, chatMessages, lastReadMessageId]);

  function markChatReadNow() {
    const latestId = chatMessages[chatMessages.length - 1]?.id ?? null;
    setLastReadMessageId(latestId);
  }

  function handleCollapse() {
    if (activeTab === 'chat') {
      markChatReadNow();
    }
    setIsOpen(false);
  }

  function handleExpand() {
    if (activeTab === 'chat') {
      markChatReadNow();
    }
    setIsOpen(true);
  }

  function handleSelectTab(tab: SidebarTab) {
    if (tab === activeTab) {
      return;
    }
    markChatReadNow();
    setActiveTab(tab);
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        className="vg-sidebar-collapsed-tab vg-glass"
        onClick={handleExpand}
        aria-label={`Open team presence and chat (${onlineUsers.length} online${unreadCount > 0 ? `, ${unreadCount} unread messages` : ''})`}
        title="Show Online Users, Group Chat & Activity"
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
        <PanelRightOpen
          size={15}
          className="vg-sidebar-tab-chevron"
          aria-hidden="true"
        />
      </button>
    );
  }

  return (
    <aside
      className="vg-right-sidebar vg-glass"
      aria-label="Team presence, group chat, and activity"
    >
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

      <div
        className="vg-sidebar-tabs"
        role="tablist"
        aria-label="Workspace communication and activity"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'chat'}
          className={`vg-sidebar-tab-btn ${activeTab === 'chat' ? 'is-active' : ''}`}
          onClick={() => handleSelectTab('chat')}
        >
          <MessageSquare size={13} aria-hidden="true" />
          <span>Group Chat</span>
          {unreadCount > 0 && (
            <span className="vg-unread-badge">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'activity'}
          className={`vg-sidebar-tab-btn ${activeTab === 'activity' ? 'is-active' : ''}`}
          onClick={() => handleSelectTab('activity')}
        >
          <Activity size={13} aria-hidden="true" />
          <span>Activity</span>
          {auditEvents.length > 0 && (
            <span className="vg-tab-count-pill">
              {auditEvents.length > 99 ? '99+' : auditEvents.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'chat' ? (
        <GroupChatPanel onZoomToNode={onZoomToNode} showHeader={false} />
      ) : (
        <ActivityFeedPanel onZoomToNode={onZoomToNode} showHeader={false} />
      )}
    </aside>
  );
}
