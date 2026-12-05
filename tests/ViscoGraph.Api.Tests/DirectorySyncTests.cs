using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using ViscoGraph.Api.Data;
using ViscoGraph.Api.Models;
using ViscoGraph.Api.Sync;

namespace ViscoGraph.Api.Tests;

public class DirectorySyncTests
{
    [Fact]
    public async Task SyncAsync_FirstRun_CreatesOrgHierarchyAndLinksExistingAppUser()
    {
        await using var harness = await CreateHarnessAsync();
        var existingUser = new AppUser
        {
            Id = Guid.NewGuid(),
            EntraObjectId = "entra-maja-001",
            DisplayName = "Maja Kowalska",
            Email = "maja.kowalska@visco.example",
            LastSeenAt = DateTimeOffset.UtcNow
        };
        harness.Db.Users.Add(existingUser);
        await harness.Db.SaveChangesAsync();

        harness.Source.Records =
        [
            new DirectoryUserRecord(
                "entra-maja-001",
                "Maja Kowalska",
                "maja.kowalska@visco.example",
                "Poland",
                "3D Visuals"),
            new DirectoryUserRecord(
                "entra-erik-002",
                "Erik Lind",
                "erik.lind@visco.example",
                "Norway",
                null)
        ];

        var result = await harness.Service.SyncAsync();

        // Visco (Org) + Poland, Norway (Offices) + 3D Visuals (Dept) + Maja, Erik (People) = 6 nodes
        Assert.Equal(6, result.NodesCreated);
        Assert.Equal(0, result.NodesUpdated);
        // Poland->Visco, Norway->Visco, 3D Visuals->Poland, Maja->3D Visuals, Erik->Norway = 5 edges
        Assert.Equal(5, result.EdgesCreated);
        Assert.Equal(1, result.UsersLinked);

        var syncActor = await harness.Db.Users.SingleOrDefaultAsync(
            u => u.EntraObjectId == DirectorySyncService.SystemActorEntraObjectId);
        Assert.NotNull(syncActor);

        var org = await harness.Db.GraphNodes.SingleAsync(n => n.Type == NodeType.Organization && !n.IsDeleted);
        Assert.Equal("Visco", org.Name);

        var poland = await harness.Db.GraphNodes.SingleAsync(n => n.Type == NodeType.Office && n.Name == "Poland");
        var norway = await harness.Db.GraphNodes.SingleAsync(n => n.Type == NodeType.Office && n.Name == "Norway");
        var dept3d = await harness.Db.GraphNodes.SingleAsync(n => n.Type == NodeType.Department && n.Name == "3D Visuals");
        var maja = await harness.Db.GraphNodes.SingleAsync(n => n.Type == NodeType.Person && n.Name == "Maja Kowalska");
        var erik = await harness.Db.GraphNodes.SingleAsync(n => n.Type == NodeType.Person && n.Name == "Erik Lind");

        var reloadedUser = await harness.Db.Users.SingleAsync(u => u.EntraObjectId == "entra-maja-001");
        Assert.Equal(maja.Id, reloadedUser.LinkedPersonNodeId);

        var edges = await harness.Db.GraphEdges.Where(e => !e.IsDeleted).ToListAsync();
        Assert.All(edges, e => Assert.Equal(EdgeType.belongs_to, e.Type));
        Assert.Contains(edges, e => e.SourceNodeId == poland.Id && e.TargetNodeId == org.Id);
        Assert.Contains(edges, e => e.SourceNodeId == norway.Id && e.TargetNodeId == org.Id);
        Assert.Contains(edges, e => e.SourceNodeId == dept3d.Id && e.TargetNodeId == poland.Id);
        Assert.Contains(edges, e => e.SourceNodeId == maja.Id && e.TargetNodeId == dept3d.Id);
        Assert.Contains(edges, e => e.SourceNodeId == erik.Id && e.TargetNodeId == norway.Id);
    }

    [Fact]
    public async Task SyncAsync_RepeatedRunWithIdenticalRecords_IsIdempotent()
    {
        await using var harness = await CreateHarnessAsync();
        harness.Db.Users.Add(new AppUser
        {
            Id = Guid.NewGuid(),
            EntraObjectId = "entra-henrik-001",
            DisplayName = "Henrik Solberg",
            Email = "henrik@visco.example",
            LastSeenAt = DateTimeOffset.UtcNow
        });
        await harness.Db.SaveChangesAsync();

        harness.Source.Records =
        [
            new DirectoryUserRecord(
                "entra-henrik-001",
                "Henrik Solberg",
                "henrik@visco.example",
                "Norway",
                "Core Engineering"),
            new DirectoryUserRecord(
                "entra-anna-002",
                "Anna Nowak",
                "anna@visco.example",
                "Poland",
                "Core Engineering")
        ];

        var firstResult = await harness.Service.SyncAsync();
        Assert.True(firstResult.NodesCreated > 0);
        Assert.True(firstResult.EdgesCreated > 0);

        var nodeCountAfterFirst = await harness.Db.GraphNodes.CountAsync();
        var edgeCountAfterFirst = await harness.Db.GraphEdges.CountAsync();

        var secondResult = await harness.Service.SyncAsync();

        Assert.Equal(0, secondResult.NodesCreated);
        Assert.Equal(0, secondResult.NodesUpdated);
        Assert.Equal(0, secondResult.EdgesCreated);
        Assert.Equal(0, secondResult.UsersLinked);
        Assert.Equal(nodeCountAfterFirst, await harness.Db.GraphNodes.CountAsync());
        Assert.Equal(edgeCountAfterFirst, await harness.Db.GraphEdges.CountAsync());
    }

    [Fact]
    public async Task SyncAsync_PreservesManualProjectsClientsSkillsSoftwareAndWorkEdges()
    {
        await using var harness = await CreateHarnessAsync();
        await DbSeeder.SeedAsync(harness.Db);

        var henrikNode = await harness.Db.GraphNodes.SingleAsync(
            n => n.Type == NodeType.Person && n.Name == "Henrik Solberg");

        var henrikUser = new AppUser
        {
            Id = Guid.NewGuid(),
            EntraObjectId = "entra-henrik-999",
            DisplayName = "Henrik Solberg",
            Email = "henrik.solberg@visco.example",
            LastSeenAt = DateTimeOffset.UtcNow
        };
        harness.Db.Users.Add(henrikUser);
        await harness.Db.SaveChangesAsync();

        var initialClients = await harness.Db.GraphNodes
            .Where(n => n.Type == NodeType.Client && !n.IsDeleted)
            .Select(n => new { n.Id, n.Name })
            .OrderBy(n => n.Id)
            .ToListAsync();

        var initialProjects = await harness.Db.GraphNodes
            .Where(n => n.Type == NodeType.Project && !n.IsDeleted)
            .Select(n => new { n.Id, n.Name })
            .OrderBy(n => n.Id)
            .ToListAsync();

        var initialManualEdges = await harness.Db.GraphEdges
            .Where(e => !e.IsDeleted &&
                        (e.Type == EdgeType.works_on ||
                         e.Type == EdgeType.uses ||
                         e.Type == EdgeType.has_skill ||
                         e.Type == EdgeType.subproject_of))
            .Select(e => new { e.Id, e.SourceNodeId, e.TargetNodeId, e.Type })
            .OrderBy(e => e.Id)
            .ToListAsync();

        Assert.NotEmpty(initialClients);
        Assert.NotEmpty(initialProjects);
        Assert.NotEmpty(initialManualEdges);

        // First sync matches Henrik Solberg by name and links AppUser; second sync renames Henrik via LinkedPersonNodeId.
        harness.Source.Records =
        [
            new DirectoryUserRecord(
                "entra-henrik-999",
                "Henrik Solberg",
                "henrik.solberg@visco.example",
                "Norway",
                "Core Engineering (NO)")
        ];
        await harness.Service.SyncAsync();

        harness.Source.Records =
        [
            new DirectoryUserRecord(
                "entra-henrik-999",
                "Henrik S. Solberg",
                "henrik.solberg@visco.example",
                "Norway",
                "Core Engineering (NO)")
        ];
        var secondResult = await harness.Service.SyncAsync();

        Assert.Equal(1, secondResult.NodesUpdated);
        var updatedHenrik = await harness.Db.GraphNodes.SingleAsync(n => n.Id == henrikNode.Id);
        Assert.Equal("Henrik S. Solberg", updatedHenrik.Name);

        var clientsAfter = await harness.Db.GraphNodes
            .Where(n => n.Type == NodeType.Client && !n.IsDeleted)
            .Select(n => new { n.Id, n.Name })
            .OrderBy(n => n.Id)
            .ToListAsync();

        var projectsAfter = await harness.Db.GraphNodes
            .Where(n => n.Type == NodeType.Project && !n.IsDeleted)
            .Select(n => new { n.Id, n.Name })
            .OrderBy(n => n.Id)
            .ToListAsync();

        var manualEdgesAfter = await harness.Db.GraphEdges
            .Where(e => !e.IsDeleted &&
                        (e.Type == EdgeType.works_on ||
                         e.Type == EdgeType.uses ||
                         e.Type == EdgeType.has_skill ||
                         e.Type == EdgeType.subproject_of))
            .Select(e => new { e.Id, e.SourceNodeId, e.TargetNodeId, e.Type })
            .OrderBy(e => e.Id)
            .ToListAsync();

        Assert.Equal(initialClients, clientsAfter);
        Assert.Equal(initialProjects, projectsAfter);
        Assert.Equal(initialManualEdges, manualEdgesAfter);
    }

    private static async Task<SyncTestHarness> CreateHarnessAsync()
    {
        var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();

        var dbOptions = new DbContextOptionsBuilder<ViscoGraphDbContext>()
            .UseSqlite(connection)
            .Options;

        var db = new ViscoGraphDbContext(dbOptions);
        await db.Database.EnsureCreatedAsync();

        var source = new FakeDirectorySource();
        var syncOptions = Options.Create(new DirectorySyncOptions
        {
            Enabled = true,
            RootOrganizationName = "Visco"
        });

        var service = new DirectorySyncService(
            db,
            source,
            syncOptions,
            NullLogger<DirectorySyncService>.Instance);

        return new SyncTestHarness(connection, db, source, service);
    }

    private sealed class FakeDirectorySource : IDirectorySource
    {
        public IReadOnlyList<DirectoryUserRecord> Records { get; set; } = [];

        public Task<IReadOnlyList<DirectoryUserRecord>> FetchUsersAsync(CancellationToken cancellationToken) =>
            Task.FromResult(Records);
    }

    private sealed class SyncTestHarness(
        SqliteConnection connection,
        ViscoGraphDbContext db,
        FakeDirectorySource source,
        DirectorySyncService service) : IAsyncDisposable
    {
        public ViscoGraphDbContext Db { get; } = db;
        public FakeDirectorySource Source { get; } = source;
        public DirectorySyncService Service { get; } = service;

        public async ValueTask DisposeAsync()
        {
            await Db.DisposeAsync();
            await connection.DisposeAsync();
        }
    }
}
