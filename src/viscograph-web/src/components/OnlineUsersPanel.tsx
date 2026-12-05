import { useMemo, type ReactNode } from 'react';
import { getInitials } from '../graph/nodeShapes';
import { useGraphStore, type ConnectionState } from '../store/useGraphStore';

export interface OnlineUsersPanelProps {
  headerAction?: ReactNode;
}

const AVATAR_PALETTE = [
  'linear-gradient(135deg, #6366f1 0%, #38bdf8 100%)',
  'linear-gradient(135deg, #ec4899 0%, #a855f7 100%)',
  'linear-gradient(135deg, #10b981 0%, #14b8a6 100%)',
  'linear-gradient(135deg, #f59e0b 0%, #f97316 100%)',
  'linear-gradient(135deg, #3b82f6 0%, #818cf8 100%)',
];

function getAvatarBackground(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

function getConnectionMeta(state: ConnectionState): {
  label: string;
  dotClass: string;
} {
  switch (state) {
    case 'connected':
      return { label: 'Live sync connected', dotClass: 'is-connected' };
    case 'reconnecting':
      return { label: 'Reconnecting to live sync…', dotClass: 'is-reconnecting' };
    case 'disconnected':
      return { label: 'Disconnected from live sync', dotClass: 'is-disconnected' };
  }
}

export function OnlineUsersPanel({ headerAction }: OnlineUsersPanelProps) {
  const onlineUsers = useGraphStore((state) => state.onlineUsers);
  const currentUser = useGraphStore((state) => state.currentUser);
  const connectionState = useGraphStore((state) => state.connectionState);

  const sortedUsers = useMemo(() => {
    const currentId = currentUser?.id;
    return [...onlineUsers].sort((a, b) => {
      const aIsSelf = a.userId === currentId;
      const bIsSelf = b.userId === currentId;
      if (aIsSelf !== bIsSelf) {
        return aIsSelf ? -1 : 1;
      }
      return a.displayName.localeCompare(b.displayName, undefined, {
        sensitivity: 'base',
      });
    });
  }, [onlineUsers, currentUser?.id]);

  const statusMeta = getConnectionMeta(connectionState);

  return (
    <section className="vg-presence-panel" aria-label="Online users">
      <header className="vg-panel-header">
        <div className="vg-panel-title-group">
          <span
            className={`vg-status-dot ${statusMeta.dotClass}`}
            title={statusMeta.label}
            aria-label={statusMeta.label}
          />
          <h2 className="vg-panel-title">Online Now</h2>
        </div>
        <div className="vg-panel-header-right">
          <span className="vg-count-pill" aria-label={`${onlineUsers.length} online`}>
            {onlineUsers.length}
          </span>
          {headerAction}
        </div>
      </header>

      <div className="vg-presence-list vg-scroll" role="list">
        {sortedUsers.length === 0 ? (
          <div className="vg-panel-empty">
            {connectionState === 'connected'
              ? 'No other colleagues online right now.'
              : 'Waiting for live presence…'}
          </div>
        ) : (
          sortedUsers.map((user) => {
            const isSelf = user.userId === currentUser?.id;
            return (
              <div
                key={user.userId}
                className={`vg-presence-row ${isSelf ? 'is-self' : ''}`}
                role="listitem"
              >
                <div
                  className="vg-presence-avatar"
                  style={{ background: getAvatarBackground(user.userId || user.displayName) }}
                  aria-hidden="true"
                >
                  {getInitials(user.displayName)}
                </div>
                <div className="vg-presence-info">
                  <div className="vg-presence-name-row">
                    <span className="vg-presence-name" title={user.displayName}>
                      {user.displayName}
                    </span>
                    {isSelf && <span className="vg-you-badge">(You)</span>}
                  </div>
                  {user.email && (
                    <span className="vg-presence-email" title={user.email}>
                      {user.email}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
