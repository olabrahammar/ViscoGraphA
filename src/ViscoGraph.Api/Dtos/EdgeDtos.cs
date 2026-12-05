using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Dtos;

public record EdgeDto(
    Guid Id,
    Guid SourceNodeId,
    Guid TargetNodeId,
    EdgeType Type,
    Guid CreatedByUserId,
    DateTimeOffset CreatedAt);

public record CreateEdgeRequest(
    Guid SourceNodeId,
    Guid TargetNodeId,
    EdgeType Type);

public record UpdateEdgeRequest(EdgeType Type);
