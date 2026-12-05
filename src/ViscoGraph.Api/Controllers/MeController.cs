using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ViscoGraph.Api.Auth;
using ViscoGraph.Api.Dtos;

namespace ViscoGraph.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class MeController(CurrentUserService currentUserService) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<UserDto>> GetMe(CancellationToken cancellationToken)
    {
        var user = await currentUserService.GetOrCreateUserAsync(User, cancellationToken);
        return Ok(user.ToDto());
    }
}
