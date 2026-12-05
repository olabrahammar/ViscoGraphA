using System.Net;
using System.Net.Http.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR.Client;
using ViscoGraph.Api.Dtos;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Tests;

public class AuditAndRestoreTests
{
    private static readonly TimeSpan EventTimeout = TimeSpan.FromSeconds(10);

    [Fact]
    public async Task GetAudit_WithoutDevUserHeader_ReturnsUnauthorized()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser(null);

        var response = await client.GetAsync("/api/audit");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task NodeMutations_RecordOrderedAuditEventsNewestFirst()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("henrik");

        var createResponse = await client.PostAsJsonAsync(
            "/api/nodes",
            new CreateNodeRequest(NodeType.Project, "Audit Alpha", "Initial", null),
            TestWebApplicationFactory.JsonOptions);
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var created = await createResponse.Content.ReadFromJsonAsync<CreateNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(created);

        var updateResponse = await client.PutAsJsonAsync(
            $"/api/nodes/{created.Node.Id}",
            new UpdateNodeRequest(NodeType.Project, "Audit Alpha v2", "Updated"),
            TestWebApplicationFactory.JsonOptions);
        Assert.Equal(HttpStatusCode.OK, updateResponse.StatusCode);

        var deleteResponse = await client.DeleteAsync($"/api/nodes/{created.Node.Id}");
        Assert.Equal(HttpStatusCode.OK, deleteResponse.StatusCode);

        var events = await client.GetFromJsonAsync<List<AuditEventDto>>(
            "/api/audit?limit=50",
            TestWebApplicationFactory.JsonOptions);

        Assert.NotNull(events);
        Assert.Equal(3, events.Count);

        // Newest-first ordering: NodeDeleted -> NodeUpdated -> NodeCreated
        Assert.Equal(AuditActionType.NodeDeleted, events[0].ActionType);
        Assert.Equal("Node", events[0].EntityType);
        Assert.Equal(created.Node.Id, events[0].EntityId);
        Assert.Equal("Audit Alpha v2", events[0].EntityLabel);
        Assert.Equal("Henrik Solberg", events[0].ActorName);
        Assert.NotNull(events[0].BeforeJson);
        Assert.Null(events[0].AfterJson);

        Assert.Equal(AuditActionType.NodeUpdated, events[1].ActionType);
        Assert.Equal(created.Node.Id, events[1].EntityId);
        Assert.Equal("Audit Alpha v2", events[1].EntityLabel);
        Assert.NotNull(events[1].BeforeJson);
        Assert.Contains("Audit Alpha", events[1].BeforeJson);
        Assert.NotNull(events[1].AfterJson);
        Assert.Contains("Audit Alpha v2", events[1].AfterJson);

        Assert.Equal(AuditActionType.NodeCreated, events[2].ActionType);
        Assert.Equal(created.Node.Id, events[2].EntityId);
        Assert.Equal("Audit Alpha", events[2].EntityLabel);
        Assert.Null(events[2].BeforeJson);
        Assert.NotNull(events[2].AfterJson);
    }

    [Fact]
    public async Task RestoreNode_RestoresSoftDeletedNodeAndSpecifiedEdges_AndLogsAuditEvent()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("henrik");

        var initialGraph = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(initialGraph);

        var coreDept = initialGraph.Nodes.Single(n => n.Name == "Core Engineering (NO)");
        var henrik = initialGraph.Nodes.Single(n => n.Name == "Henrik Solberg");

        var createResponse = await client.PostAsJsonAsync(
            "/api/nodes",
            new CreateNodeRequest(
                NodeType.Project,
                "Restorable Project",
                "Will be deleted and restored",
                new InitialEdgeInput(coreDept.Id, "outgoing", EdgeType.belongs_to)),
            TestWebApplicationFactory.JsonOptions);
        createResponse.EnsureSuccessStatusCode();
        var created = await createResponse.Content.ReadFromJsonAsync<CreateNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(created);
        Assert.NotNull(created.Edge);

        var secondEdgeResponse = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, created.Node.Id, EdgeType.works_on),
            TestWebApplicationFactory.JsonOptions);
        secondEdgeResponse.EnsureSuccessStatusCode();
        var secondEdge = await secondEdgeResponse.Content.ReadFromJsonAsync<EdgeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(secondEdge);

        var deleteResponse = await client.DeleteAsync($"/api/nodes/{created.Node.Id}");
        deleteResponse.EnsureSuccessStatusCode();

        // Restore node and only the first edge (omit secondEdge.Id)
        var restoreResponse = await client.PostAsJsonAsync(
            $"/api/nodes/{created.Node.Id}/restore",
            new RestoreNodeRequest([created.Edge.Id]),
            TestWebApplicationFactory.JsonOptions);

        Assert.Equal(HttpStatusCode.OK, restoreResponse.StatusCode);
        var restored = await restoreResponse.Content.ReadFromJsonAsync<RestoreNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(restored);
        Assert.Equal(created.Node.Id, restored.Node.Id);
        var restoredEdge = Assert.Single(restored.RestoredEdges);
        Assert.Equal(created.Edge.Id, restoredEdge.Id);

        var afterRestoreGraph = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(afterRestoreGraph);
        Assert.Contains(afterRestoreGraph.Nodes, n => n.Id == created.Node.Id);
        Assert.Contains(afterRestoreGraph.Edges, e => e.Id == created.Edge.Id);
        Assert.DoesNotContain(afterRestoreGraph.Edges, e => e.Id == secondEdge.Id);

        var events = await client.GetFromJsonAsync<List<AuditEventDto>>(
            "/api/audit?limit=10",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(events);
        Assert.Equal(AuditActionType.NodeRestored, events[0].ActionType);
        Assert.Equal("Node", events[0].EntityType);
        Assert.Equal(created.Node.Id, events[0].EntityId);
        Assert.Equal("Restorable Project", events[0].EntityLabel);
    }

    [Fact]
    public async Task RestoreEdge_RestoresDeletedEdge_AndReturnsConflictIfDuplicateExists()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("maja");

        var graph = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(graph);

        var henrik = graph.Nodes.Single(n => n.Name == "Henrik Solberg");
        var blender = graph.Nodes.Single(n => n.Name == "Blender");

        var createResponse = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, blender.Id, EdgeType.uses),
            TestWebApplicationFactory.JsonOptions);
        createResponse.EnsureSuccessStatusCode();
        var originalEdge = await createResponse.Content.ReadFromJsonAsync<EdgeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(originalEdge);

        var deleteResponse = await client.DeleteAsync($"/api/edges/{originalEdge.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        // Restore while no duplicate exists -> succeeds
        var restoreResponse = await client.PostAsync($"/api/edges/{originalEdge.Id}/restore", null);
        Assert.Equal(HttpStatusCode.OK, restoreResponse.StatusCode);
        var restoredEdge = await restoreResponse.Content.ReadFromJsonAsync<EdgeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(restoredEdge);
        Assert.Equal(originalEdge.Id, restoredEdge.Id);

        // Delete again, then create a replacement active edge with the same endpoints & type
        var deleteAgainResponse = await client.DeleteAsync($"/api/edges/{originalEdge.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteAgainResponse.StatusCode);

        var replacementResponse = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, blender.Id, EdgeType.uses),
            TestWebApplicationFactory.JsonOptions);
        replacementResponse.EnsureSuccessStatusCode();

        // Attempting to restore the original edge now conflicts with the active duplicate
        var conflictResponse = await client.PostAsync($"/api/edges/{originalEdge.Id}/restore", null);
        Assert.Equal(HttpStatusCode.Conflict, conflictResponse.StatusCode);

        var events = await client.GetFromJsonAsync<List<AuditEventDto>>(
            "/api/audit?limit=10",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(events);
        Assert.Contains(events, e =>
            e.ActionType == AuditActionType.EdgeRestored &&
            e.EntityId == originalEdge.Id &&
            e.EntityLabel == "Henrik Solberg → Blender");
    }

    [Fact]
    public async Task CreateNodeViaRest_BroadcastsAuditEventCreatedToConnectedSignalRClients()
    {
        await using var factory = new TestWebApplicationFactory();
        await using var majaConnection = factory.CreateHubConnection("maja");

        var auditEvents = Channel.CreateUnbounded<AuditEventDto>();
        majaConnection.On<AuditEventDto>(
            "AuditEventCreated",
            evt => auditEvents.Writer.TryWrite(evt));

        await majaConnection.StartAsync();

        using var client = factory.CreateClientForUser("henrik");
        var response = await client.PostAsJsonAsync(
            "/api/nodes",
            new CreateNodeRequest(NodeType.Skill, "Shader Graph", "Visual shaders", null),
            TestWebApplicationFactory.JsonOptions);
        response.EnsureSuccessStatusCode();

        var created = await response.Content.ReadFromJsonAsync<CreateNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(created);

        using var cts = new CancellationTokenSource(EventTimeout);
        var broadcastAudit = await auditEvents.Reader.ReadAsync(cts.Token);

        Assert.Equal(AuditActionType.NodeCreated, broadcastAudit.ActionType);
        Assert.Equal("Node", broadcastAudit.EntityType);
        Assert.Equal(created.Node.Id, broadcastAudit.EntityId);
        Assert.Equal("Shader Graph", broadcastAudit.EntityLabel);
        Assert.Equal("Henrik Solberg", broadcastAudit.ActorName);
    }
}
