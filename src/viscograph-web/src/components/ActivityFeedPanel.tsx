import { Activity } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useGraphStore } from '../store/useGraphStore';
import {
  NODE_TYPE_META,
  type AuditActionType,
  type AuditEventDto,
} from '../types/graph';

export interface ActivityFeedPanelProps {
  onZoomToNode: (nodeId: string) => void;
  showHeader?: boolean;
}

type ActionTone = 'created' | 'updated' | 'deleted' | 'restored';

interface ActionDisplayMeta {
  verb: string;
  entityKind: 'node' | 'link';
  tone: ActionTone;
}

function getActionMeta(actionType: AuditActionType): ActionDisplayMeta {
  switch (actionType) {
    case 'NodeCreated':
      return { verb: 'created', entityKind: 'node', tone: 'created' };
    case 'NodeUpdated':
      return { verb: 'updated', entityKind: 'node', tone: 'updated' };
    case 'NodeDeleted':
      return { verb: 'deleted', entityKind: 'node', tone: 'deleted' };
    case 'NodeRestored':
      return { verb: 'restored', entityKind: 'node', tone: 'restored' };
    case 'EdgeCreated':
      return { verb: 'created', entityKind: 'link', tone: 'created' };
    case 'EdgeUpdated':
      return { verb: 'updated', entityKind: 'link', tone: 'updated' };
    case 'EdgeDeleted':
      return { verb: 'deleted', entityKind: 'link', tone: 'deleted' };
    case 'EdgeRestored':
      return { verb: 'restored', entityKind: 'link', tone: 'restored' };
  }
}

function formatRelativeTime(isoTimestamp: string, nowMs: number): string {
  const parsedMs = Date.parse(isoTimestamp);
  if (Number.isNaN(parsedMs)) {
    return '';
  }

  const diffSeconds = Math.max(0, Math.floor((nowMs - parsedMs) / 1000));
  if (diffSeconds < 45) {
    return 'just now';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }

  return new Date(parsedMs).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });
}

export function ActivityFeedPanel({
  onZoomToNode,
  showHeader = true,
}: ActivityFeedPanelProps) {
  const auditEvents = useGraphStore((state) => state.auditEvents);
  const nodesById = useGraphStore((state) => state.nodesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const currentUser = useGraphStore((state) => state.currentUser);
  const toggleVisibleType = useGraphStore((state) => state.toggleVisibleType);
  const selectNode = useGraphStore((state) => state.selectNode);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  function handleActivityClick(event: AuditEventDto) {
    if (event.entityType !== 'Node') {
      return;
    }
    const node = nodesById[event.entityId];
    if (!node) {
      return;
    }
    if (!visibleTypes[node.type]) {
      toggleVisibleType(node.type);
    }
    selectNode(node.id);
    onZoomToNode(node.id);
  }

  return (
    <section className="vg-activity-panel" aria-label="Workspace activity feed">
      {showHeader && (
        <header className="vg-panel-header">
          <div className="vg-panel-title-group">
            <Activity size={14} className="vg-panel-icon" aria-hidden="true" />
            <h2 className="vg-panel-title">Activity</h2>
          </div>
          <span className="vg-panel-subtitle">Recent edits</span>
        </header>
      )}

      <div className="vg-activity-list vg-scroll" role="list">
        {auditEvents.length === 0 ? (
          <div className="vg-chat-empty">
            No workspace changes recorded yet.
          </div>
        ) : (
          auditEvents.map((event) => {
            const actionMeta = getActionMeta(event.actionType);
            const liveNode =
              event.entityType === 'Node' ? nodesById[event.entityId] : undefined;
            const isClickable = Boolean(liveNode);
            const isSelf = event.actorUserId === currentUser?.id;
            const displayLabel = liveNode ? liveNode.name : event.entityLabel;
            const nodeMeta = liveNode ? NODE_TYPE_META[liveNode.type] : null;
            const relTime = formatRelativeTime(event.createdAt, nowMs);

            const content = (
              <>
                <div className="vg-activity-row-top">
                  <span className="vg-activity-actor">
                    {event.actorName}
                    {isSelf && <span className="vg-you-badge"> (You)</span>}
                  </span>
                  <time
                    className="vg-activity-time"
                    dateTime={event.createdAt}
                    title={new Date(event.createdAt).toLocaleString()}
                  >
                    {relTime}
                  </time>
                </div>

                <div className="vg-activity-row-bottom">
                  <span className={`vg-activity-badge is-${actionMeta.tone}`}>
                    {actionMeta.verb}
                  </span>
                  <span className="vg-activity-entity" title={displayLabel}>
                    {nodeMeta && (
                      <span
                        className="vg-type-dot"
                        style={{ backgroundColor: nodeMeta.color }}
                        aria-hidden="true"
                      />
                    )}
                    <span className="vg-activity-entity-label">
                      {displayLabel}
                    </span>
                  </span>
                  <span className="vg-activity-kind">
                    {actionMeta.entityKind}
                  </span>
                </div>
              </>
            );

            if (isClickable) {
              return (
                <button
                  key={event.id}
                  type="button"
                  role="listitem"
                  className="vg-activity-row is-clickable"
                  onClick={() => handleActivityClick(event)}
                  title={`Zoom to ${displayLabel}`}
                >
                  {content}
                </button>
              );
            }

            return (
              <div key={event.id} role="listitem" className="vg-activity-row">
                {content}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
