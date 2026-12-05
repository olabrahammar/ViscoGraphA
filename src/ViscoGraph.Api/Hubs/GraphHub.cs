using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using ViscoGraph.Api.Auth;
using ViscoGraph.Api.Data;
using ViscoGraph.Api.Dtos;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Hubs;

[Authorize]
public class GraphHub(
    ViscoGraphDbContext db,
    CurrentUserService currentUserService,
    PresenceTracker presenceTracker) : Hub
{
    public override async Task OnConnectedAsync()
    {
        if (Context.User is null)
        {
            throw new HubException("Authentication required.");
        }

        var user = await currentUserService.GetOrCreateUserAsync(Context.User, Context.ConnectionAborted);
        var onlineUsers = presenceTracker.AddConnection(
            new OnlineUserDto(user.Id, user.DisplayName, user.Email),
            Context.ConnectionId);

        await Clients.All.SendAsync("PresenceUpdated", onlineUsers, Context.ConnectionAborted);
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var onlineUsers = presenceTracker.RemoveConnection(Context.ConnectionId);
        await Clients.All.SendAsync("PresenceUpdated", onlineUsers);
        await base.OnDisconnectedAsync(exception);
    }

    public async Task SendChatMessage(string content)
    {
        if (Context.User is null)
        {
            throw new HubException("Authentication required.");
        }

        var trimmed = content?.Trim() ?? string.Empty;
        if (trimmed.Length == 0)
        {
            throw new HubException("Message content cannot be empty.");
        }

        if (trimmed.Length > 2000)
        {
            throw new HubException("Message content cannot exceed 2000 characters.");
        }

        var user = await currentUserService.GetOrCreateUserAsync(Context.User, Context.ConnectionAborted);

        var message = new ChatMessage
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            AuthorName = user.DisplayName,
            Content = trimmed,
            CreatedAt = DateTimeOffset.UtcNow
        };

        db.ChatMessages.Add(message);
        await db.SaveChangesAsync(Context.ConnectionAborted);

        await Clients.All.SendAsync("ChatMessageReceived", message.ToDto(), Context.ConnectionAborted);
    }
}
