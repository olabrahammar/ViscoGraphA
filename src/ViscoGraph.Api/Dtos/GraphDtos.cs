namespace ViscoGraph.Api.Dtos;

public record UserDto(
    Guid Id,
    string DisplayName,
    string Email,
    Guid? LinkedPersonNodeId);

public record GraphSnapshotDto(
    IReadOnlyList<NodeDto> Nodes,
    IReadOnlyList<EdgeDto> Edges);
