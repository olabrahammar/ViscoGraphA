namespace ViscoGraph.Api.Sync;

public sealed record DirectoryUserRecord(
    string EntraObjectId,
    string DisplayName,
    string Email,
    string? Office,
    string? Department);

public interface IDirectorySource
{
    Task<IReadOnlyList<DirectoryUserRecord>> FetchUsersAsync(CancellationToken cancellationToken);
}
