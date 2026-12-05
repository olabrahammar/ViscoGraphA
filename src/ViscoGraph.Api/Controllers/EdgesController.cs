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

        var activeEndpoints = await db.GraphNodes.CountAsync(
            n => !n.IsDeleted && (n.Id == request.SourceNodeId || n.Id == request.TargetNodeId),
            cancellationToken);

        if (activeEndpoints != 2)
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

        var edge = new GraphEdge
        {
            Id = Guid.NewGuid(),
            SourceNodeId = request.SourceNodeId,
            TargetNodeId = request.TargetNodeId,
            Type = request.Type,
            CreatedByUserId = user.Id,
            CreatedAt = DateTimeOffset.UtcNow,
            IsDeleted = false
        };

        db.GraphEdges.Add(edge);
        await db.SaveChangesAsync(cancellationToken);

        var edgeDto = edge.ToDto();
        await hubContext.Clients.All.SendAsync("EdgeCreated", edgeDto, cancellationToken);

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

        var edge = await db.GraphEdges.FirstOrDefaultAsync(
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

        edge.Type = request.Type;
        await db.SaveChangesAsync(cancellationToken);

        var edgeDto = edge.ToDto();
        await hubContext.Clients.All.SendAsync("EdgeUpdated", edgeDto, cancellationToken);

        return Ok(edgeDto);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteEdge(Guid id, CancellationToken cancellationToken)
    {
        var edge = await db.GraphEdges.FirstOrDefaultAsync(
            e => e.Id == id && !e.IsDeleted,
            cancellationToken);

        if (edge is null)
        {
            return Problem(
                title: "Edge not found.",
                statusCode: StatusCodes.Status404NotFound);
        }

        edge.IsDeleted = true;
        await db.SaveChangesAsync(cancellationToken);

        await hubContext.Clients.All.SendAsync("EdgeDeleted", id, cancellationToken);

        return NoContent();
    }
}
