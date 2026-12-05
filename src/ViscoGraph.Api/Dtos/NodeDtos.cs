using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Dtos;

public record NodeDto(
    Guid Id,
    NodeType Type,
    string Name,
    string? Description,
    Guid CreatedByUserId,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public record InitialEdgeInput(
    Guid OtherNodeId,
    string Direction,
    EdgeType Type);

public record CreateNodeRequest(
    NodeType Type,
    string Name,
    string? Description,
    InitialEdgeInput? InitialEdge);

public record CreateNodeResponse(
    NodeDto Node,
    EdgeDto? Edge);

public record UpdateNodeRequest(
    NodeType Type,
    string Name,
    string? Description);

public record DeleteNodeResponse(
    Guid NodeId,
    IReadOnlyList<Guid> RemovedEdgeIds);
