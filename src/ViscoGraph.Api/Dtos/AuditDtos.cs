using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Dtos;

public record AuditEventDto(
    Guid Id,
    Guid ActorUserId,
    string ActorName,
    AuditActionType ActionType,
    string EntityType,
    Guid EntityId,
    string EntityLabel,
    string? BeforeJson,
    string? AfterJson,
    DateTimeOffset CreatedAt);

public record RestoreNodeRequest(
    IReadOnlyList<Guid>? RestoreEdgeIds);

public record RestoreNodeResponse(
    NodeDto Node,
    IReadOnlyList<EdgeDto> RestoredEdges);
