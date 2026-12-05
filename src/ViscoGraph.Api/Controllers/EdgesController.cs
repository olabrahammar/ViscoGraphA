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
public class EdgesController(
    ViscoGraphDbContext db,
    CurrentUserService currentUserService,
    IHubContext<GraphHub> hubContext) : ControllerBase
{
    [HttpPost]
    public async Task<ActionResult<EdgeDto>> CreateEdge(
        [FromBody] CreateEdgeRequest request,
        CancellationToken cancellationToken)
    {
        if (!Enum.IsDefined(request.Type))
        {
            return Problem(
                title: "Invalid edge type.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (request.SourceNodeId == request.TargetNodeId)
        {
            return Problem(
                title: "Self-loop edges are not allowed.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var endpoints = await db.GraphNodes
            .AsNoTracking()
            .Where(n => !n.IsDeleted && (n.Id == request.SourceNodeId || n.Id == request.TargetNodeId))
            .Select(n => new { n.Id, n.Name })
            .ToListAsync(cancellationToken);

        if (endpoints.Count != 2)
        {
            return Problem(
                title: "One or both endpoint nodes were not found.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var duplicateExists = await db.GraphEdges.AnyAsync(
            e => !e.IsDeleted &&
                 e.SourceNodeId == request.SourceNodeId &&
                 e.TargetNodeId == request.TargetNodeId &&
                 e.Type == request.Type,
            cancellationToken);

        if (duplicateExists)
        {
            return Problem(
                title: "An active edge with the same source, target, and type already exists.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var user = await currentUserService.GetOrCreateUserAsync(User, cancellationToken);
        var now = DateTimeOffset.UtcNow;

        var edge = new GraphEdge
        {
            Id = Guid.NewGuid(),
            SourceNodeId = request.SourceNodeId,
            TargetNodeId = request.TargetNodeId,
            Type = request.Type,
            CreatedByUserId = user.Id,
            CreatedAt = now,
            IsDeleted = false
        };

        var edgeDto = edge.ToDto();
        var sourceName = endpoints.First(n => n.Id == request.SourceNodeId).Name;
        var targetName = endpoints.First(n => n.Id == request.TargetNodeId).Name;
        var auditEvent = AuditLogHelper.CreateEvent(
            user,
            AuditActionType.EdgeCreated,
            "Edge",
            edge.Id,
            AuditLogHelper.FormatEdgeLabel(sourceName, targetName),
            beforeJson: null,
            afterJson: AuditLogHelper.Serialize(edgeDto),
            createdAt: now);

        db.GraphEdges.Add(edge);
        db.AuditEvents.Add(auditEvent);
        await db.SaveChangesAsync(cancellationToken);

        await hubContext.Clients.All.SendAsync("EdgeCreated", edgeDto, cancellationToken);
        await hubContext.Clients.All.SendAsync("AuditEventCreated", auditEvent.ToDto(), cancellationToken);

        return Created($"/api/edges/{edge.Id}", edgeDto);
    }

    [HttpPut("{id:guid}")]
    public async Task<ActionResult<EdgeDto>> UpdateEdge(
        Guid id,
        [FromBody] UpdateEdgeRequest request,
        CancellationToken cancellationToken)
    {
        if (!Enum.IsDefined(request.Type))
        {
            return Problem(
                title: "Invalid edge type.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        var edge = await db.GraphEdges
            .Include(e => e.SourceNode)
            .Include(e => e.TargetNode)
            .FirstOrDefaultAsync(
                e => e.Id == id && !e.IsDeleted,
                cancellationToken);

        if (edge is null)
        {
            return Problem(
                title: "Edge not found.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var duplicateExists = await db.GraphEdges.AnyAsync(
            e => !e.IsDeleted &&
                 e.Id != id &&
                 e.SourceNodeId == edge.SourceNodeId &&
                 e.TargetNodeId == edge.TargetNodeId &&
                 e.Type == request.Type,
            cancellationToken);

        if (duplicateExists)
        {
            return Problem(
                title: "An active edge with the same source, target, and type already exists.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var user = await currentUserService.GetOrCreateUserAsync(User, cancellationToken);
        var beforeDto = edge.ToDto();
        var now = DateTimeOffset.UtcNow;

        edge.Type = request.Type;

        var edgeDto = edge.ToDto();
        var auditEvent = AuditLogHelper.CreateEvent(
            user,
            AuditActionType.EdgeUpdated,
            "Edge",
            edge.Id,
            AuditLogHelper.FormatEdgeLabel(edge.SourceNode?.Name, edge.TargetNode?.Name),
            beforeJson: AuditLogHelper.Serialize(beforeDto),
            afterJson: AuditLogHelper.Serialize(edgeDto),
            createdAt: now);

        db.AuditEvents.Add(auditEvent);
        await db.SaveChangesAsync(cancellationToken);

        await hubContext.Clients.All.SendAsync("EdgeUpdated", edgeDto, cancellationToken);
        await hubContext.Clients.All.SendAsync("AuditEventCreated", auditEvent.ToDto(), cancellationToken);

        return Ok(edgeDto);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteEdge(Guid id, CancellationToken cancellationToken)
    {
        var edge = await db.GraphEdges
            .Include(e => e.SourceNode)
            .Include(e => e.TargetNode)
            .FirstOrDefaultAsync(
                e => e.Id == id && !e.IsDeleted,
                cancellationToken);

        if (edge is null)
        {
            return Problem(
                title: "Edge not found.",
                statusCode: StatusCodes.Status404NotFound);
        }

        var user = await currentUserService.GetOrCreateUserAsync(User, cancellationToken);
        var beforeDto = edge.ToDto();
        var now = DateTimeOffset.UtcNow;

        edge.IsDeleted = true;

        var auditEvent = AuditLogHelper.CreateEvent(
            user,
            AuditActionType.EdgeDeleted,
            "Edge",
            edge.Id,
            AuditLogHelper.FormatEdgeLabel(edge.SourceNode?.Name, edge.TargetNode?.Name),
            beforeJson: AuditLogHelper.Serialize(beforeDto),
            afterJson: null,
            createdAt: now);

        db.AuditEvents.Add(auditEvent);
        await db.SaveChangesAsync(cancellationToken);

        await hubContext.Clients.All.SendAsync("EdgeDeleted", id, cancellationToken);
        await hubContext.Clients.All.SendAsync("AuditEventCreated", auditEvent.ToDto(), cancellationToken);

        return NoContent();
    }

    [HttpPost("{id:guid}/restore")]
    public async Task<ActionResult<EdgeDto>> RestoreEdge(
        Guid id,
        CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

        var edge = await db.GraphEdges
            .Include(e => e.SourceNode)
            .Include(e => e.TargetNode)
            .FirstOrDefaultAsync(e => e.Id == id, cancellationToken);

        if (edge is null)
        {
            return Problem(
                title: "Edge not found.",
                statusCode: StatusCodes.Status404NotFound);
        }

        if (edge.SourceNode is null || edge.SourceNode.IsDeleted ||
            edge.TargetNode is null || edge.TargetNode.IsDeleted)
        {
            return Problem(
                title: "Cannot restore edge because one or both endpoint nodes are deleted.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var duplicateExists = await db.GraphEdges.AnyAsync(
            e => e.Id != id &&
                 !e.IsDeleted &&
                 e.SourceNodeId == edge.SourceNodeId &&
                 e.TargetNodeId == edge.TargetNodeId &&
                 e.Type == edge.Type,
            cancellationToken);

        if (duplicateExists)
        {
            return Problem(
                title: "An active edge with the same source, target, and type already exists.",
                statusCode: StatusCodes.Status409Conflict);
        }

        var user = await currentUserService.GetOrCreateUserAsync(User, cancellationToken);
        var now = DateTimeOffset.UtcNow;

        edge.IsDeleted = false;

        var edgeDto = edge.ToDto();
        var auditEvent = AuditLogHelper.CreateEvent(
            user,
            AuditActionType.EdgeRestored,
            "Edge",
            edge.Id,
            AuditLogHelper.FormatEdgeLabel(edge.SourceNode.Name, edge.TargetNode.Name),
            beforeJson: null,
            afterJson: AuditLogHelper.Serialize(edgeDto),
            createdAt: now);

        db.AuditEvents.Add(auditEvent);

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        await hubContext.Clients.All.SendAsync("EdgeCreated", edgeDto, cancellationToken);
        await hubContext.Clients.All.SendAsync("AuditEventCreated", auditEvent.ToDto(), cancellationToken);

        return Ok(edgeDto);
    }
}
