using System.ComponentModel.DataAnnotations;

namespace ViscoGraph.Api.Models;

public class ChatMessage
{
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public AppUser? User { get; set; }

    [MaxLength(120)]
    public string AuthorName { get; set; } = string.Empty;

    [MaxLength(2000)]
    public string Content { get; set; } = string.Empty;

    public DateTimeOffset CreatedAt { get; set; }
}
