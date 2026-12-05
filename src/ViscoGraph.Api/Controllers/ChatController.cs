using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using ViscoGraph.Api.Data;
using ViscoGraph.Api.Dtos;

namespace ViscoGraph.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class ChatController(ViscoGraphDbContext db) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ChatMessageDto>>> GetMessages(
        [FromQuery] int limit = 50,
        CancellationToken cancellationToken = default)
    {
        var clampedLimit = Math.Clamp(limit, 1, 200);

        var latest = await db.ChatMessages
            .AsNoTracking()
            .OrderByDescending(m => m.CreatedAt)
            .ThenByDescending(m => m.Id)
            .Take(clampedLimit)
            .ToListAsync(cancellationToken);

        latest.Reverse();

        return Ok(latest.Select(m => m.ToDto()).ToList());
    }
}
