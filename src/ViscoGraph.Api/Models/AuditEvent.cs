using System.ComponentModel.DataAnnotations;

namespace ViscoGraph.Api.Models;

public class AuditEvent
{
    public Guid Id { get; set; }

    public Guid ActorUserId { get; set; }

    public AppUser? ActorUser { get; set; }

    [MaxLength(120)]
    public string ActorName { get; set; } = string.Empty;

    public AuditActionType ActionType { get; set; }

    [MaxLength(20)]
    public string EntityType { get; set; } = string.Empty;

    public Guid EntityId { get; set; }

    [MaxLength(200)]
    public string EntityLabel { get; set; } = string.Empty;

    public string? BeforeJson { get; set; }

    public string? AfterJson { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
