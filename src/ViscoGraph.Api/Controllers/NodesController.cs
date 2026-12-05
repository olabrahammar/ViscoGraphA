using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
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

        GraphNode? otherNode = null;
        if (request.InitialEdge is not null)
        {
            otherNode = await db.GraphNodes
                .AsNoTracking()
                .FirstOrDefaultAsync(
                    n => n.Id == request.InitialEdge.OtherNodeId && !n.IsDeleted,
                    cancellationToken);

            if (otherNode is null)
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

        var nodeDto = node.ToDto();
        var nodeAudit = AuditLogHelper.CreateEvent(
            user,
            AuditActionType.NodeCreated,
            "Node",
            node.Id,
            node.Name,
            beforeJson: null,
            afterJson: AuditLogHelper.Serialize(nodeDto),
            createdAt: now);
        db.AuditEvents.Add(nodeAudit);

        GraphEdge? edge = null;
        AuditEvent? edgeAudit = null;
        if (request.InitialEdge is not null && otherNode is not null)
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

            var sourceName = isOutgoing ? node.Name : otherNode.Name;
            var targetName = isOutgoing ? otherNode.Name : node.Name;
            edgeAudit = AuditLogHelper.CreateEvent(
                user,
                AuditActionType.EdgeCreated,
                "Edge",
                edge.Id,
                AuditLogHelper.FormatEdgeLabel(sourceName, targetName),
                beforeJson: null,
                afterJson: AuditLogHelper.Serialize(edge.ToDto()),
                createdAt: now.AddTicks(1));
            db.AuditEvents.Add(edgeAudit);
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        var edgeDto = edge?.ToDto();

        await hubContext.Clients.All.SendAsync("NodeCreated", nodeDto, cancellationToken);
        await hubContext.Clients.All.SendAsync("AuditEventCreated", nodeAudit.ToDto(), cancellationToken);

        if (edgeDto is not null && edgeAudit is not null)
        {
            await hubContext.Clients.All.SendAsync("EdgeCreated", edgeDto, cancellationToken);
            await hubContext.Clients.All.SendAsync("AuditEventCreated", edgeAudit.ToDto(), cancellationToken);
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

        var user = await currentUserService.GetOrCreateUserAsync(User, cancellationToken);
        var beforeDto = node.ToDto();
        var now = DateTimeOffset.UtcNow;

        node.Type = request.Type;
        node.Name = trimmedName;
        node.Description = trimmedDescription;
        node.UpdatedAt = now;

        var nodeDto = node.ToDto();
        var auditEvent = AuditLogHelper.CreateEvent(
            user,
            AuditActionType.NodeUpdated,
            "Node",
            node.Id,
            node.Name,
            beforeJson: AuditLogHelper.Serialize(beforeDto),
            afterJson: AuditLogHelper.Serialize(nodeDto),
            createdAt: now);

        db.AuditEvents.Add(auditEvent);
        await db.SaveChangesAsync(cancellationToken);

        await hubContext.Clients.All.SendAsync("NodeUpdated", nodeDto, cancellationToken);
        await hubContext.Clients.All.SendAsync("AuditEventCreated", auditEvent.ToDto(), cancellationToken);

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

        var user = await currentUserService.GetOrCreateUserAsync(User, cancellationToken);
        var now = DateTimeOffset.UtcNow;
        var beforeDto = node.ToDto();

        node.IsDeleted = true;
        node.UpdatedAt = now;

        var incidentEdges = await db.GraphEdges
            .Where(e => !e.IsDeleted && (e.SourceNodeId == id || e.TargetNodeId == id))
            .ToListAsync(cancellationToken);

        var removedEdgeIds = new List<Guid>(incidentEdges.Count);
        foreach (var edge in incidentEdges)
        {
            edge.IsDeleted = true;
            removedEdgeIds.Add(edge.Id);
        }

        var auditEvent = AuditLogHelper.CreateEvent(
            user,
            AuditActionType.NodeDeleted,
            "Node",
            node.Id,
            node.Name,
            beforeJson: AuditLogHelper.Serialize(new
            {
                beforeDto.Id,
                beforeDto.Type,
                beforeDto.Name,
                beforeDto.Description,
                beforeDto.CreatedByUserId,
                beforeDto.CreatedAt,
                beforeDto.UpdatedAt,
                RemovedEdgeIds = removedEdgeIds
            }),
            afterJson: null,
            createdAt: now);

        db.AuditEvents.Add(auditEvent);

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        var response = new DeleteNodeResponse(node.Id, removedEdgeIds);
        await hubContext.Clients.All.SendAsync("NodeDeleted", response, cancellationToken);
        await hubContext.Clients.All.SendAsync("AuditEventCreated", auditEvent.ToDto(), cancellationToken);

        return Ok(response);
    }

    [HttpPost("{id:guid}/restore")]
    public async Task<ActionResult<RestoreNodeResponse>> RestoreNode(
        Guid id,
        [FromBody(EmptyBodyBehavior = EmptyBodyBehavior.Allow)] RestoreNodeRequest? request = null,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        var node = await db.GraphNodes.FirstOrDefaultAsync(
            n => n.Id == id,
            cancellationToken);

        if (node is null)
        {
            return Problem(
                title: "Node not found.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var user = await currentUserService.GetOrCreateUserAsync(User, cancellationToken);
        var now = DateTimeOffset.UtcNow;

        if (node.IsDeleted)
        {
            node.IsDeleted = false;
            node.UpdatedAt = now;
        }

        var restoredEdges = new List<GraphEdge>();
        var requestedEdgeIds = request?.RestoreEdgeIds?
            .Where(edgeId => edgeId != Guid.Empty)
            .Distinct()
            .ToList();

        if (requestedEdgeIds is { Count: > 0 })
        {
            var candidateEdges = await db.GraphEdges
                .Where(e => e.IsDeleted &&
                            requestedEdgeIds.Contains(e.Id) &&
                            (e.SourceNodeId == id || e.TargetNodeId == id))
                .ToListAsync(cancellationToken);

            if (candidateEdges.Count > 0)
            {
                var otherNodeIds = candidateEdges
                    .Select(e => e.SourceNodeId == id ? e.TargetNodeId : e.SourceNodeId)
                    .Distinct()
                    .ToList();

                var activeOtherNodeIds = (await db.GraphNodes
                    .Where(n => !n.IsDeleted && otherNodeIds.Contains(n.Id))
                    .Select(n => n.Id)
                    .ToListAsync(cancellationToken))
                    .ToHashSet();

                var activeIncidentTuples = (await db.GraphEdges
                    .Where(e => !e.IsDeleted && (e.SourceNodeId == id || e.TargetNodeId == id))
                    .Select(e => new { e.SourceNodeId, e.TargetNodeId, e.Type })
                    .ToListAsync(cancellationToken))
                    .Select(e => (e.SourceNodeId, e.TargetNodeId, e.Type))
                    .ToHashSet();

                foreach (var edge in candidateEdges)
                {
                    var otherNodeId = edge.SourceNodeId == id ? edge.TargetNodeId : edge.SourceNodeId;
                    if (otherNodeId != id && !activeOtherNodeIds.Contains(otherNodeId))
                    {
                        continue;
                    }

                    if (!activeIncidentTuples.Add((edge.SourceNodeId, edge.TargetNodeId, edge.Type)))
                    {
                        continue;
                    }

                    edge.IsDeleted = false;
                    restoredEdges.Add(edge);
                }
            }
        }

        var nodeDto = node.ToDto();
        var restoredEdgeDtos = restoredEdges.Select(e => e.ToDto()).ToList();

        var auditEvent = AuditLogHelper.CreateEvent(
            user,
            AuditActionType.NodeRestored,
            "Node",
            node.Id,
            node.Name,
            beforeJson: null,
            afterJson: AuditLogHelper.Serialize(new
            {
                Node = nodeDto,
                RestoredEdgeIds = restoredEdgeDtos.Select(e => e.Id).ToList()
            }),
            createdAt: now);

        db.AuditEvents.Add(auditEvent);

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        await hubContext.Clients.All.SendAsync("NodeCreated", nodeDto, cancellationToken);
        foreach (var restoredEdgeDto in restoredEdgeDtos)
        {
            await hubContext.Clients.All.SendAsync("EdgeCreated", restoredEdgeDto, cancellationToken);
        }

        await hubContext.Clients.All.SendAsync("AuditEventCreated", auditEvent.ToDto(), cancellationToken);

        return Ok(new RestoreNodeResponse(nodeDto, restoredEdgeDtos));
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
