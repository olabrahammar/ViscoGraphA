using System.Collections.Concurrent;
using ViscoGraph.Api.Dtos;

namespace ViscoGraph.Api.Hubs;

public class PresenceTracker
{
    private sealed class UserPresenceState
    {
        public required OnlineUserDto User { get; set; }
        public HashSet<string> ConnectionIds { get; } = new(StringComparer.Ordinal);
    }

    private readonly ConcurrentDictionary<Guid, UserPresenceState> _onlineUsers = new();
    private readonly ConcurrentDictionary<string, Guid> _connectionToUser = new(StringComparer.Ordinal);
    private readonly Lock _sync = new();

    public IReadOnlyList<OnlineUserDto> AddConnection(OnlineUserDto user, string connectionId)
    {
        lock (_sync)
        {
            var state = _onlineUsers.GetOrAdd(
                user.UserId,
                _ => new UserPresenceState { User = user });

            state.User = user;
            state.ConnectionIds.Add(connectionId);
            _connectionToUser[connectionId] = user.UserId;

            return SnapshotLocked();
        }
    }

    public IReadOnlyList<OnlineUserDto> RemoveConnection(string connectionId)
    {
        lock (_sync)
        {
            if (_connectionToUser.TryRemove(connectionId, out var userId) &&
                _onlineUsers.TryGetValue(userId, out var state))
            {
                state.ConnectionIds.Remove(connectionId);
                if (state.ConnectionIds.Count == 0)
                {
                    _onlineUsers.TryRemove(userId, out _);
                }
            }

            return SnapshotLocked();
        }
    }

    public IReadOnlyList<OnlineUserDto> GetOnlineUsers()
    {
        lock (_sync)
        {
            return SnapshotLocked();
        }
    }

    private OnlineUserDto[] SnapshotLocked() =>
        _onlineUsers.Values
            .Select(s => s.User)
            .OrderBy(u => u.DisplayName, StringComparer.OrdinalIgnoreCase)
            .ToArray();
}
