using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using ViscoGraph.Api.Data;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Auth;

public class CurrentUserService(ViscoGraphDbContext db)
{
    public async Task<AppUser> GetOrCreateUserAsync(
        ClaimsPrincipal principal,
        CancellationToken cancellationToken = default)
    {
        var entraObjectId = FirstClaim(principal, "oid", "sub", ClaimTypes.NameIdentifier)
            ?? throw new InvalidOperationException("Authenticated user is missing an object identifier claim.");

        if (entraObjectId.Length > 128)
        {
            entraObjectId = entraObjectId[..128];
        }

        var displayName = FirstClaim(principal, "name", ClaimTypes.Name) ?? "Visco User";
        if (displayName.Length > 120)
        {
            displayName = displayName[..120];
        }

        var email = FirstClaim(principal, "preferred_username", ClaimTypes.Email, "upn", ClaimTypes.Upn) ?? string.Empty;
        if (email.Length > 200)
        {
            email = email[..200];
        }

        var now = DateTimeOffset.UtcNow;

        var user = await db.Users.FirstOrDefaultAsync(
            u => u.EntraObjectId == entraObjectId,
            cancellationToken);

        if (user is null)
        {
            user = new AppUser
            {
                Id = Guid.NewGuid(),
                EntraObjectId = entraObjectId,
                DisplayName = displayName,
                Email = email,
                LastSeenAt = now
            };

            db.Users.Add(user);
            try
            {
                await db.SaveChangesAsync(cancellationToken);
                return user;
            }
            catch (DbUpdateException)
            {
                db.Entry(user).State = EntityState.Detached;
                user = await db.Users.FirstOrDefaultAsync(
                    u => u.EntraObjectId == entraObjectId,
                    cancellationToken);
                if (user is null)
                {
                    throw;
                }
            }
        }

        user.DisplayName = displayName;
        user.Email = email;
        user.LastSeenAt = now;
        await db.SaveChangesAsync(cancellationToken);

        return user;
    }

    private static string? FirstClaim(ClaimsPrincipal principal, params string[] claimTypes)
    {
        foreach (var claimType in claimTypes)
        {
            var value = principal.FindFirstValue(claimType);
            if (!string.IsNullOrWhiteSpace(value))
            {
                return value.Trim();
            }
        }

        return null;
    }
}
