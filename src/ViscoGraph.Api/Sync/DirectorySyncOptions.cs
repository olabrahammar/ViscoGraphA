namespace ViscoGraph.Api.Sync;

public sealed class DirectorySyncOptions
{
    public const string SectionName = "DirectorySync";

    public bool Enabled { get; set; } = false;

    public int IntervalMinutes { get; set; } = 60;

    public string TenantId { get; set; } = string.Empty;

    public string ClientId { get; set; } = string.Empty;

    public string ClientSecret { get; set; } = string.Empty;

    public string RootOrganizationName { get; set; } = "Visco";
}
