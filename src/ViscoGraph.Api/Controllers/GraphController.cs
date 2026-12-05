using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ViscoGraph.Api.Data;
using ViscoGraph.Api.Dtos;

namespace ViscoGraph.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class GraphController(ViscoGraphDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<GraphSnapshotDto>> GetGraph(CancellationToken cancellationToken)
    {
        var nodes = await db.GraphNodes
            .AsNoTracking()
            .Where(n => !n.IsDeleted)
            .OrderBy(n => n.Name)
            .ToListAsync(cancellationToken);

        var edges = await db.GraphEdges
            .AsNoTracking()
            .Where(e => !e.IsDeleted &&
                        !e.SourceNode!.IsDeleted &&
                        !e.TargetNode!.IsDeleted)
            .ToListAsync(cancellationToken);

        return Ok(new GraphSnapshotDto(
            nodes.Select(n => n.ToDto()).ToList(),
            edges.Select(e => e.ToDto()).ToList()));
    }
}
