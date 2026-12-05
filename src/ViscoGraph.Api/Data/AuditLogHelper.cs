using System.Text.Json;
using System.Text.Json.Serialization;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Data;

public static class AuditLogHelper
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    public static string Serialize<T>(T value) =>
        JsonSerializer.Serialize(value, JsonOptions);

    public static string FormatEdgeLabel(string? sourceName, string? targetName) =>
        TruncateLabel($"{sourceName ?? "Unknown"} → {targetName ?? "Unknown"}");

    public static AuditEvent CreateEvent(
        AppUser actor,
        AuditActionType actionType,
        string entityType,
        Guid entityId,
        string entityLabel,
        string? beforeJson = null,
        string? afterJson = null,
        DateTimeOffset? createdAt = null) =>
        new()
        {
            Id = Guid.NewGuid(),
            ActorUserId = actor.Id,
            ActorName = actor.DisplayName,
            ActionType = actionType,
            EntityType = entityType,
            EntityId = entityId,
            EntityLabel = TruncateLabel(entityLabel),
            BeforeJson = beforeJson,
            AfterJson = afterJson,
            CreatedAt = createdAt ?? DateTimeOffset.UtcNow
        };

    private static string TruncateLabel(string label) =>
        label.Length <= 200 ? label : label[..200];
}
