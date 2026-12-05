using System.Security.Claims;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace ViscoGraph.Api.Auth;

public class DevMockAuthHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "DevMock";
    public const string HeaderName = "X-Dev-User";
    public const string QueryParamName = "dev_user";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var rawUser = Request.Headers[HeaderName].FirstOrDefault();
        if (string.IsNullOrWhiteSpace(rawUser))
        {
            rawUser = Request.Query[QueryParamName].FirstOrDefault();
        }

        if (string.IsNullOrWhiteSpace(rawUser))
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        var trimmed = rawUser.Trim();
        if (!TryResolvePersona(trimmed, out var oid, out var displayName, out var email))
        {
            return Task.FromResult(AuthenticateResult.Fail($"Unknown dev user '{trimmed}'."));
        }

        var claims = new[]
        {
            new Claim("oid", oid),
            new Claim(ClaimTypes.NameIdentifier, oid),
            new Claim("name", displayName),
            new Claim(ClaimTypes.Name, displayName),
            new Claim("preferred_username", email),
            new Claim(ClaimTypes.Email, email)
        };

        var identity = new ClaimsIdentity(claims, SchemeName);
        var principal = new ClaimsPrincipal(identity);
        var ticket = new AuthenticationTicket(principal, SchemeName);

        return Task.FromResult(AuthenticateResult.Success(ticket));
    }

    private static bool TryResolvePersona(
        string value,
        out string oid,
        out string displayName,
        out string email)
    {
        switch (value.ToLowerInvariant())
        {
            case "maja":
                oid = "dev-maja";
                displayName = "Maja Kowalska";
                email = "maja.kowalska@visco.example";
                return true;

            case "henrik":
                oid = "dev-henrik";
                displayName = "Henrik Solberg";
                email = "henrik.solberg@visco.example";
                return true;

            case "sofia":
                oid = "dev-sofia";
                displayName = "Sofia Lindqvist";
                email = "sofia.lindqvist@visco.example";
                return true;
        }

        if (value.StartsWith("custom:", StringComparison.OrdinalIgnoreCase))
        {
            var customName = value["custom:".Length..].Trim();
            if (string.IsNullOrWhiteSpace(customName))
            {
                oid = string.Empty;
                displayName = string.Empty;
                email = string.Empty;
                return false;
            }

            if (customName.Length > 120)
            {
                customName = customName[..120];
            }

            var slug = Slugify(customName);
            oid = $"dev-custom-{slug}";
            displayName = customName;
            email = $"{slug}@visco.example";
            return true;
        }

        oid = string.Empty;
        displayName = string.Empty;
        email = string.Empty;
        return false;
    }

    private static string Slugify(string name)
    {
        var sb = new StringBuilder(name.Length);
        var prevHyphen = false;

        foreach (var ch in name.ToLowerInvariant())
        {
            if (char.IsAsciiLetterOrDigit(ch))
            {
                sb.Append(ch);
                prevHyphen = false;
            }
            else if (!prevHyphen && sb.Length > 0)
            {
                sb.Append('-');
                prevHyphen = true;
            }
        }

        var result = sb.ToString().Trim('-');
        return string.IsNullOrEmpty(result) ? "user" : result;
    }
}
