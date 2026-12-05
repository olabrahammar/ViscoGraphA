using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ViscoGraph.Api.Data;
using ViscoGraph.Api.Dtos;

namespace ViscoGraph.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class AuditController(ViscoGraphDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<AuditEventDto>>> GetAuditEvents(
        [FromQuery] int limit = 50,
        CancellationToken cancellationToken = default)
    {
        var clampedLimit = Math.Clamp(limit, 1, 200);

        var events = await db.AuditEvents
            .AsNoTracking()
            .OrderByDescending(e => e.CreatedAt)
            .ThenByDescending(e => e.Id)
            .Take(clampedLimit)
            .ToListAsync(cancellationToken);

        return Ok(events.Select(e => e.ToDto()).ToList());
    }
}
