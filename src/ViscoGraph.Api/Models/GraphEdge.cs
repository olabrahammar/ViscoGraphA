namespace ViscoGraph.Api.Models;

public class GraphEdge
{
    public Guid Id { get; set; }

    public Guid SourceNodeId { get; set; }

    public GraphNode? SourceNode { get; set; }

    public Guid TargetNodeId { get; set; }

    public GraphNode? TargetNode { get; set; }

    public EdgeType Type { get; set; }

    public Guid CreatedByUserId { get; set; }

    public AppUser? CreatedByUser { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public bool IsDeleted { get; set; }
}
