using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ViscoGraph.Api.Data;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Sync;

public sealed record DirectorySyncResult(
    int NodesCreated,
    int NodesUpdated,
    int EdgesCreated,
    int UsersLinked);

public sealed class DirectorySyncService(
    ViscoGraphDbContext db,
    IDirectorySource directorySource,
    IOptions<DirectorySyncOptions> options,
    ILogger<DirectorySyncService> logger)
{
    public const string SystemActorEntraObjectId = "directory-sync-system";

    public async Task<DirectorySyncResult> SyncAsync(CancellationToken cancellationToken = default)
    {
        var directoryUsers = await directorySource.FetchUsersAsync(cancellationToken);
        var now = DateTimeOffset.UtcNow;

        var syncActor = await EnsureSystemActorAsync(now, cancellationToken);

        var rootOrgName = string.IsNullOrWhiteSpace(options.Value.RootOrganizationName)
            ? "Visco"
            : Truncate(options.Value.RootOrganizationName.Trim(), 120);

        // Load only directory-owned active node types and belongs_to edges so non-directory
        // entities (Client, Project, Skill, Software) and edges (works_on, uses, has_skill,
        // subproject_of) are never modified or deleted.
        var activeDirectoryNodes = await db.GraphNodes
            .Where(n => !n.IsDeleted &&
                        (n.Type == NodeType.Organization ||
                         n.Type == NodeType.Office ||
                         n.Type == NodeType.Department ||
                         n.Type == NodeType.Person))
            .ToListAsync(cancellationToken);

        var activeBelongsToEdges = await db.GraphEdges
            .Where(e => !e.IsDeleted && e.Type == EdgeType.belongs_to)
            .ToListAsync(cancellationToken);

        var existingEdgeKeys = activeBelongsToEdges
            .Select(e => (e.SourceNodeId, e.TargetNodeId, e.Type))
            .ToHashSet();

        var existingUsers = await db.Users.ToListAsync(cancellationToken);
        var usersByEntraId = existingUsers
            .ToDictionary(u => u.EntraObjectId, StringComparer.Ordinal);
        var linkedPersonIds = existingUsers
            .Where(u => u.LinkedPersonNodeId.HasValue)
            .Select(u => u.LinkedPersonNodeId!.Value)
            .ToHashSet();

        var nodesCreated = 0;
        var nodesUpdated = 0;
        var edgesCreated = 0;
        var usersLinked = 0;

        GraphNode CreateDirectoryNode(NodeType type, string name)
        {
            var node = new GraphNode
            {
                Id = Guid.NewGuid(),
                Type = type,
                Name = Truncate(name, 120),
                Description = null,
                CreatedByUserId = syncActor.Id,
                CreatedAt = now,
                UpdatedAt = now,
                IsDeleted = false
            };

            db.GraphNodes.Add(node);
            activeDirectoryNodes.Add(node);
            nodesCreated++;
            return node;
        }

        void EnsureBelongsToEdge(GraphNode source, GraphNode target)
        {
            var key = (source.Id, target.Id, EdgeType.belongs_to);
            if (!existingEdgeKeys.Add(key))
            {
                return;
            }

            var edge = new GraphEdge
            {
                Id = Guid.NewGuid(),
                SourceNodeId = source.Id,
                TargetNodeId = target.Id,
                Type = EdgeType.belongs_to,
                CreatedByUserId = syncActor.Id,
                CreatedAt = now,
                IsDeleted = false
            };

            db.GraphEdges.Add(edge);
            activeBelongsToEdges.Add(edge);
            edgesCreated++;
        }

        var orgNode = activeDirectoryNodes.FirstOrDefault(
            n => n.Type == NodeType.Organization &&
                 string.Equals(n.Name, rootOrgName, StringComparison.OrdinalIgnoreCase));

        if (orgNode is null)
        {
            orgNode = CreateDirectoryNode(NodeType.Organization, rootOrgName);
        }

        foreach (var record in directoryUsers)
        {
            if (string.IsNullOrWhiteSpace(record.EntraObjectId) ||
                string.IsNullOrWhiteSpace(record.DisplayName))
            {
                continue;
            }

            var entraObjectId = Truncate(record.EntraObjectId.Trim(), 128);
            var displayName = Truncate(record.DisplayName.Trim(), 120);
            var officeName = string.IsNullOrWhiteSpace(record.Office)
                ? null
                : Truncate(record.Office.Trim(), 120);
            var departmentName = string.IsNullOrWhiteSpace(record.Department)
                ? null
                : Truncate(record.Department.Trim(), 120);

            GraphNode? officeNode = null;
            if (officeName is not null)
            {
                officeNode = activeDirectoryNodes.FirstOrDefault(
                    n => n.Type == NodeType.Office &&
                         string.Equals(n.Name, officeName, StringComparison.OrdinalIgnoreCase));

                if (officeNode is null)
                {
                    officeNode = CreateDirectoryNode(NodeType.Office, officeName);
                }

                EnsureBelongsToEdge(officeNode, orgNode);
            }

            var departmentParent = officeNode ?? orgNode;
            GraphNode? departmentNode = null;
            if (departmentName is not null)
            {
                departmentNode = FindMatchingDepartment(
                    activeDirectoryNodes,
                    existingEdgeKeys,
                    departmentName,
                    officeNode,
                    departmentParent);

                if (departmentNode is null)
                {
                    departmentNode = CreateDirectoryNode(NodeType.Department, departmentName);
                }

                EnsureBelongsToEdge(departmentNode, departmentParent);
            }

            usersByEntraId.TryGetValue(entraObjectId, out var appUser);

            GraphNode? personNode = null;
            if (appUser?.LinkedPersonNodeId is Guid linkedId)
            {
                personNode = activeDirectoryNodes.FirstOrDefault(
                    n => n.Type == NodeType.Person && n.Id == linkedId);
            }

            if (personNode is null)
            {
                personNode = activeDirectoryNodes.FirstOrDefault(
                    n => n.Type == NodeType.Person &&
                         !linkedPersonIds.Contains(n.Id) &&
                         string.Equals(n.Name, displayName, StringComparison.OrdinalIgnoreCase))
                    ?? activeDirectoryNodes.FirstOrDefault(
                        n => n.Type == NodeType.Person &&
                             string.Equals(n.Name, displayName, StringComparison.OrdinalIgnoreCase));
            }

            if (personNode is null)
            {
                personNode = CreateDirectoryNode(NodeType.Person, displayName);
            }
            else if (!string.Equals(personNode.Name, displayName, StringComparison.Ordinal))
            {
                personNode.Name = displayName;
                personNode.UpdatedAt = now;
                nodesUpdated++;
            }

            if (appUser is not null && appUser.LinkedPersonNodeId != personNode.Id)
            {
                appUser.LinkedPersonNodeId = personNode.Id;
                linkedPersonIds.Add(personNode.Id);
                usersLinked++;
            }

            var personParent = departmentNode ?? officeNode ?? orgNode;
            EnsureBelongsToEdge(personNode, personParent);
        }

        await db.SaveChangesAsync(cancellationToken);

        var result = new DirectorySyncResult(nodesCreated, nodesUpdated, edgesCreated, usersLinked);
        logger.LogInformation(
            "Directory sync completed: {UsersProcessed} directory users, {NodesCreated} nodes created, {NodesUpdated} nodes updated, {EdgesCreated} edges created, {UsersLinked} app users linked.",
            directoryUsers.Count,
            result.NodesCreated,
            result.NodesUpdated,
            result.EdgesCreated,
            result.UsersLinked);

        return result;
    }

    private async Task<AppUser> EnsureSystemActorAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        var syncActor = await db.Users.FirstOrDefaultAsync(
            u => u.EntraObjectId == SystemActorEntraObjectId,
            cancellationToken);

        if (syncActor is null)
        {
            syncActor = new AppUser
            {
                Id = Guid.NewGuid(),
                EntraObjectId = SystemActorEntraObjectId,
                DisplayName = "Entra Directory Sync",
                Email = "directory-sync@visco.example",
                LastSeenAt = now
            };
            db.Users.Add(syncActor);
        }
        else
        {
            syncActor.LastSeenAt = now;
        }

        return syncActor;
    }

    private static GraphNode? FindMatchingDepartment(
        List<GraphNode> activeDirectoryNodes,
        HashSet<(Guid SourceNodeId, Guid TargetNodeId, EdgeType Type)> existingEdgeKeys,
        string departmentName,
        GraphNode? officeNode,
        GraphNode departmentParent)
    {
        var nameMatches = activeDirectoryNodes
            .Where(n => n.Type == NodeType.Department &&
                        string.Equals(n.Name, departmentName, StringComparison.OrdinalIgnoreCase))
            .ToList();

        if (nameMatches.Count == 0)
        {
            return null;
        }

        // Prefer a department already connected to the target parent (office or root org).
        var parentMatch = nameMatches.FirstOrDefault(
            dept => existingEdgeKeys.Contains((dept.Id, departmentParent.Id, EdgeType.belongs_to)));
        if (parentMatch is not null)
        {
            return parentMatch;
        }

        if (officeNode is null)
        {
            return nameMatches[0];
        }

        var otherOfficeIds = activeDirectoryNodes
            .Where(n => n.Type == NodeType.Office && n.Id != officeNode.Id)
            .Select(n => n.Id)
            .ToHashSet();

        // Reuse an un-officed department of the exact same name, without merging across distinct offices.
        return nameMatches.FirstOrDefault(
            dept => !otherOfficeIds.Any(
                otherOfficeId => existingEdgeKeys.Contains((dept.Id, otherOfficeId, EdgeType.belongs_to))));
    }

    private static string Truncate(string value, int maxLength) =>
        value.Length <= maxLength ? value : value[..maxLength];
}
