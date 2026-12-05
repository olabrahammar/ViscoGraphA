using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Dtos;

public static class DtoMappings
{
    public static UserDto ToDto(this AppUser user) =>
        new(user.Id, user.DisplayName, user.Email, user.LinkedPersonNodeId);

    public static NodeDto ToDto(this GraphNode node) =>
        new(
            node.Id,
            node.Type,
            node.Name,
            node.Description,
            node.CreatedByUserId,
            node.CreatedAt,
            node.UpdatedAt);

    public static EdgeDto ToDto(this GraphEdge edge) =>
        new(
            edge.Id,
            edge.SourceNodeId,
            edge.TargetNodeId,
            edge.Type,
            edge.CreatedByUserId,
            edge.CreatedAt);

    public static ChatMessageDto ToDto(this ChatMessage message) =>
        new(
            message.Id,
            message.UserId,
            message.AuthorName,
            message.Content,
            message.CreatedAt);
}
