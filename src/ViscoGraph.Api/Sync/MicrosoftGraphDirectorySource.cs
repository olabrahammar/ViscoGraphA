using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace ViscoGraph.Api.Sync;

public sealed class MicrosoftGraphDirectorySource(
    IHttpClientFactory httpClientFactory,
    IOptions<DirectorySyncOptions> options) : IDirectorySource
{
    private const string UsersQueryUrl =
        "https://graph.microsoft.com/v1.0/users?$select=id,displayName,mail,userPrincipalName,officeLocation,country,department";

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public async Task<IReadOnlyList<DirectoryUserRecord>> FetchUsersAsync(CancellationToken cancellationToken)
    {
        var syncOptions = options.Value;
        if (string.IsNullOrWhiteSpace(syncOptions.TenantId) ||
            string.IsNullOrWhiteSpace(syncOptions.ClientId) ||
            string.IsNullOrWhiteSpace(syncOptions.ClientSecret))
        {
            throw new InvalidOperationException(
                "DirectorySync requires TenantId, ClientId, and ClientSecret when Microsoft Graph sync is enabled.");
        }

        var client = httpClientFactory.CreateClient(nameof(MicrosoftGraphDirectorySource));
        var accessToken = await AcquireAccessTokenAsync(client, syncOptions, cancellationToken);

        var users = new List<DirectoryUserRecord>();
        string? nextUrl = UsersQueryUrl;

        while (!string.IsNullOrWhiteSpace(nextUrl))
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, nextUrl);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

            using var response = await client.SendAsync(request, cancellationToken);
            response.EnsureSuccessStatusCode();

            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            var page = await JsonSerializer.DeserializeAsync<GraphUsersPage>(stream, JsonOptions, cancellationToken);
            if (page?.Value is not null)
            {
                foreach (var item in page.Value)
                {
                    if (string.IsNullOrWhiteSpace(item.Id) || string.IsNullOrWhiteSpace(item.DisplayName))
                    {
                        continue;
                    }

                    users.Add(new DirectoryUserRecord(
                        EntraObjectId: item.Id.Trim(),
                        DisplayName: item.DisplayName.Trim(),
                        Email: FirstNonEmpty(item.Mail, item.UserPrincipalName) ?? string.Empty,
                        Office: FirstNonEmpty(item.OfficeLocation, item.Country),
                        Department: FirstNonEmpty(item.Department)));
                }
            }

            nextUrl = page?.NextLink;
        }

        return users;
    }

    private static async Task<string> AcquireAccessTokenAsync(
        HttpClient client,
        DirectorySyncOptions syncOptions,
        CancellationToken cancellationToken)
    {
        var tokenEndpoint =
            $"https://login.microsoftonline.com/{Uri.EscapeDataString(syncOptions.TenantId.Trim())}/oauth2/v2.0/token";

        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = syncOptions.ClientId.Trim(),
            ["client_secret"] = syncOptions.ClientSecret,
            ["scope"] = "https://graph.microsoft.com/.default",
            ["grant_type"] = "client_credentials"
        });

        using var response = await client.PostAsync(tokenEndpoint, form, cancellationToken);
        response.EnsureSuccessStatusCode();

        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        var tokenPayload = await JsonSerializer.DeserializeAsync<GraphTokenResponse>(
            stream,
            JsonOptions,
            cancellationToken);

        if (string.IsNullOrWhiteSpace(tokenPayload?.AccessToken))
        {
            throw new InvalidOperationException("Microsoft Entra token endpoint returned an empty access_token.");
        }

        return tokenPayload.AccessToken;
    }

    private static string? FirstNonEmpty(params string?[] candidates)
    {
        foreach (var candidate in candidates)
        {
            if (!string.IsNullOrWhiteSpace(candidate))
            {
                return candidate.Trim();
            }
        }

        return null;
    }

    private sealed record GraphTokenResponse(
        [property: JsonPropertyName("access_token")] string? AccessToken);

    private sealed record GraphUsersPage(
        [property: JsonPropertyName("value")] List<GraphUserItem>? Value,
        [property: JsonPropertyName("@odata.nextLink")] string? NextLink);

    private sealed record GraphUserItem(
        string? Id,
        string? DisplayName,
        string? Mail,
        string? UserPrincipalName,
        string? OfficeLocation,
        string? Country,
        string? Department);
}
