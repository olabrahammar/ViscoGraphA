using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using ViscoGraph.Api.Auth;
using ViscoGraph.Api.Data;
using ViscoGraph.Api.Dtos;
using ViscoGraph.Api.Hubs;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class NodesController(
    ViscoGraphDbContext db,
    CurrentUserService currentUserService,
    IHubContext<GraphHub> hubContext) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<CreateNodeResponse>> CreateNode(
        [FromBody] CreateNodeRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryValidateNodeInput(
                request.Type,
                request.Name,
                request.Description,
                out var trimmedName,
                out var trimmedDescription,
                out var validationError))
        {
            return validationError!;
        }

        string? normalizedDirection = null;
        if (request.InitialEdge is not null)
        {
            if (!Enum.IsDefined(request.InitialEdge.Type))
            {
                return Problem(
                    title: "Invalid initial edge type.",
                    statusCode: StatusCodes.Status400BadRequest);
            }

            normalizedDirection = request.InitialEdge.Direction?.Trim().ToLowerInvariant();
            if (normalizedDirection is not ("outgoing" or "incoming"))
            {
                return Problem(
                    title: "InitialEdge direction must be 'outgoing' or 'incoming'.",
                    statusCode: StatusCodes.Status400BadRequest);
            }
        }

        var user = await currentUserService.GetOrCreateUserAsync(User, cancellationToken);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        if (request.InitialEdge is not null)
        {
            var otherExists = await db.GraphNodes.AnyAsync(
                n => n.Id == request.InitialEdge.OtherNodeId && !n.IsDeleted,
                cancellationToken);

            if (!otherExists)
            {
                return Problem(
                    title: "Target node for initial edge was not found.",
                    statusCode: StatusCodes.Status404NotFound);
            }
        }

        var now = DateTimeOffset.UtcNow;
        var node = new GraphNode
        {
            Id = Guid.NewGuid(),
            Type = request.Type,
            Name = trimmedName,
            Description = trimmedDescription,
            CreatedByUserId = user.Id,
            CreatedAt = now,
            UpdatedAt = now,
            IsDeleted = false
        };

        db.GraphNodes.Add(node);

        GraphEdge? edge = null;
        if (request.InitialEdge is not null)
        {
            var isOutgoing = normalizedDirection == "outgoing";
            edge = new GraphEdge
            {
                Id = Guid.NewGuid(),
                SourceNodeId = isOutgoing ? node.Id : request.InitialEdge.OtherNodeId,
                TargetNodeId = isOutgoing ? request.InitialEdge.OtherNodeId : node.Id,
                Type = request.InitialEdge.Type,
                CreatedByUserId = user.Id,
                CreatedAt = now,
                IsDeleted = false
            };

            db.GraphEdges.Add(edge);
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        var nodeDto = node.ToDto();
        var edgeDto = edge?.ToDto();

        await hubContext.Clients.All.SendAsync("NodeCreated", nodeDto, cancellationToken);
        if (edgeDto is not null)
        {
            await hubContext.Clients.All.SendAsync("EdgeCreated", edgeDto, cancellationToken);
        }

        return Created($"/api/nodes/{node.Id}", new CreateNodeResponse(nodeDto, edgeDto));
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<NodeDto>> UpdateNode(
        Guid id,
        [FromBody] UpdateNodeRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryValidateNodeInput(
                request.Type,
                request.Name,
                request.Description,
                out var trimmedName,
                out var trimmedDescription,
                out var validationError))
        {
            return validationError!;
        }

        var node = await db.GraphNodes.FirstOrDefaultAsync(
            n => n.Id == id && !n.IsDeleted,
            cancellationToken);

        if (node is null)
        {
            return Problem(
                title: "Node not found.",
                statusCode: StatusCodes.Status404NotFound);
        }

        node.Type = request.Type;
        node.Name = trimmedName;
        node.Description = trimmedDescription;
        node.UpdatedAt = DateTimeOffset.UtcNow;

        await db.SaveChangesAsync(cancellationToken);

        var nodeDto = node.ToDto();
        await hubContext.Clients.All.SendAsync("NodeUpdated", nodeDto, cancellationToken);

        return Ok(nodeDto);
    }

    [HttpDelete("{id:guid}")]
    public async Task<ActionResult<DeleteNodeResponse>> DeleteNode(
        Guid id,
        CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        var node = await db.GraphNodes.FirstOrDefaultAsync(
            n => n.Id == id && !n.IsDeleted,
            cancellationToken);

        if (node is null)
        {
            return Problem(
                title: "Node not found.",
                statusCode: StatusCodes.Status404NotFound);
        }

        node.IsDeleted = true;
        node.UpdatedAt = DateTimeOffset.UtcNow;

        var incidentEdges = await db.GraphEdges
            .Where(e => !e.IsDeleted && (e.SourceNodeId == id || e.TargetNodeId == id))
            .ToListAsync(cancellationToken);

        var removedEdgeIds = new List<Guid>(incidentEdges.Count);
        foreach (var edge in incidentEdges)
        {
            edge.IsDeleted = true;
            removedEdgeIds.Add(edge.Id);
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        var response = new DeleteNodeResponse(node.Id, removedEdgeIds);
        await hubContext.Clients.All.SendAsync("NodeDeleted", response, cancellationToken);

        return Ok(response);
    }

    private bool TryValidateNodeInput(
        NodeType type,
        string? name,
        string? description,
        out string trimmedName,
        out string? trimmedDescription,
        out ActionResult? errorResult)
    {
        trimmedName = string.Empty;
        trimmedDescription = null;

        if (!Enum.IsDefined(type))
        {
            errorResult = Problem(
                title: "Invalid node type.",
                statusCode: StatusCodes.Status400BadRequest);
            return false;
        }

        trimmedName = name?.Trim() ?? string.Empty;
        if (trimmedName.Length is < 1 or > 120)
        {
            errorResult = Problem(
                title: "Node name must be between 1 and 120 characters.",
                statusCode: StatusCodes.Status400BadRequest);
            return false;
        }

        trimmedDescription = string.IsNullOrWhiteSpace(description)
            ? null
            : description.Trim();
        if (trimmedDescription?.Length > 1000)
        {
            errorResult = Problem(
                title: "Node description cannot exceed 1000 characters.",
                statusCode: StatusCodes.Status400BadRequest);
            return false;
        }

        errorResult = null;
        return true;
    }
}
