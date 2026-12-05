using System.ComponentModel.DataAnnotations;

namespace ViscoGraph.Api.Models;

public class GraphNode
{
    public Guid Id { get; set; }

    public NodeType Type { get; set; }

    [MaxLength(120)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(1000)]
    public string? Description { get; set; }

    public Guid CreatedByUserId { get; set; }

    public AppUser? CreatedByUser { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public bool IsDeleted { get; set; }
}
