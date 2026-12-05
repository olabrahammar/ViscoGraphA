using System.ComponentModel.DataAnnotations;

namespace ViscoGraph.Api.Models;

public class AppUser
{
    public Guid Id { get; set; }

    [MaxLength(128)]
    public string EntraObjectId { get; set; } = string.Empty;

    [MaxLength(120)]
    public string DisplayName { get; set; } = string.Empty;

    [MaxLength(200)]
    public string Email { get; set; } = string.Empty;

    public Guid? LinkedPersonNodeId { get; set; }

    public GraphNode? LinkedPersonNode { get; set; }

    public DateTimeOffset LastSeenAt { get; set; }
}
