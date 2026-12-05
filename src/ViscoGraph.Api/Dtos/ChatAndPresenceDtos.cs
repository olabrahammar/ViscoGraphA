namespace ViscoGraph.Api.Dtos;

public record OnlineUserDto(
    Guid UserId,
    string DisplayName,
    string Email);

public record ChatMessageDto(
    Guid Id,
    Guid UserId,
    string AuthorName,
    string Content,
    DateTimeOffset CreatedAt);
