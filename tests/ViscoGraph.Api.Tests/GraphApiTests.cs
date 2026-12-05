using System.Net;
using System.Net.Http.Json;
using ViscoGraph.Api.Dtos;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Tests;

public class GraphApiTests
{
    [Fact]
    public async Task GetGraph_WithoutDevUserHeader_ReturnsUnauthorized()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser(null);

        var response = await client.GetAsync("/api/graph");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetMe_WithoutDevUserHeader_ReturnsUnauthorized()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser(null);

        var response = await client.GetAsync("/api/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetMe_UnknownDevUser_ReturnsUnauthorized()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("unknown-user");

        var response = await client.GetAsync("/api/me");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetMe_CreatesAndUpsertsUsers_ForPresetAndCustomPersonas()
    {
        await using var factory = new TestWebApplicationFactory();

        using var henrikClient = factory.CreateClientForUser("henrik");
        var henrikFirst = await henrikClient.GetFromJsonAsync<UserDto>(
            "/api/me",
            TestWebApplicationFactory.JsonOptions);
        var henrikSecond = await henrikClient.GetFromJsonAsync<UserDto>(
            "/api/me",
            TestWebApplicationFactory.JsonOptions);

        Assert.NotNull(henrikFirst);
        Assert.NotNull(henrikSecond);
        Assert.NotEqual(Guid.Empty, henrikFirst.Id);
        Assert.Equal(henrikFirst.Id, henrikSecond.Id);
        Assert.Equal("Henrik Solberg", henrikFirst.DisplayName);
        Assert.Equal("henrik.solberg@visco.example", henrikFirst.Email);
        Assert.Null(henrikFirst.LinkedPersonNodeId);

        using var customClient = factory.CreateClientForUser("custom:Test User");
        var customFirst = await customClient.GetFromJsonAsync<UserDto>(
            "/api/me",
            TestWebApplicationFactory.JsonOptions);
        var customSecond = await customClient.GetFromJsonAsync<UserDto>(
            "/api/me",
            TestWebApplicationFactory.JsonOptions);

        Assert.NotNull(customFirst);
        Assert.NotNull(customSecond);
        Assert.NotEqual(Guid.Empty, customFirst.Id);
        Assert.NotEqual(henrikFirst.Id, customFirst.Id);
        Assert.Equal(customFirst.Id, customSecond.Id);
        Assert.Equal("Test User", customFirst.DisplayName);
        Assert.Equal("test-user@visco.example", customFirst.Email);
    }

    [Fact]
    public async Task GetGraph_ReturnsSeededFiveCountryDataset()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("henrik");

        var snapshot = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);

        Assert.NotNull(snapshot);

        var visco = Assert.Single(
            snapshot.Nodes,
            n => n.Type == NodeType.Organization && n.Name == "Visco");

        var offices = snapshot.Nodes.Where(n => n.Type == NodeType.Office).ToList();
        Assert.Equal(5, offices.Count);
        Assert.Equal(
            new[] { "Germany", "Norway", "Poland", "UK", "US" },
            offices.Select(o => o.Name).OrderBy(n => n).ToArray());

        foreach (var office in offices)
        {
            Assert.Contains(
                snapshot.Edges,
                e => e.SourceNodeId == office.Id &&
                     e.TargetNodeId == visco.Id &&
                     e.Type == EdgeType.belongs_to);
        }

        Assert.Contains(snapshot.Nodes, n => n.Type == NodeType.Person && n.Name == "Henrik Solberg");
        Assert.Contains(snapshot.Nodes, n => n.Type == NodeType.Person && n.Name == "Sofia Lindqvist");
        Assert.DoesNotContain(snapshot.Nodes, n => n.Type == NodeType.Person && n.Name == "Maja Kowalska");
    }

    [Fact]
    public async Task CreateNode_Standalone_ReturnsCreatedAndAppearsInGraph()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("maja");

        var request = new CreateNodeRequest(
            NodeType.Person,
            "Maja Kowalska",
            "3D Designer in Warsaw",
            null);

        var response = await client.PostAsJsonAsync(
            "/api/nodes",
            request,
            TestWebApplicationFactory.JsonOptions);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var created = await response.Content.ReadFromJsonAsync<CreateNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(created);
        Assert.Equal("Maja Kowalska", created.Node.Name);
        Assert.Equal(NodeType.Person, created.Node.Type);
        Assert.Equal("3D Designer in Warsaw", created.Node.Description);
        Assert.Null(created.Edge);

        var snapshot = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(snapshot);
        Assert.Contains(snapshot.Nodes, n => n.Id == created.Node.Id && n.Name == "Maja Kowalska");
    }

    [Fact]
    public async Task CreateNode_WithOutgoingAndIncomingInitialEdge_CreatesNodeAndEdgeAtomically()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("maja");

        var initialSnapshot = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(initialSnapshot);

        var dept3d = initialSnapshot.Nodes.Single(n => n.Type == NodeType.Department && n.Name == "3D Visuals (PL)");
        var henrik = initialSnapshot.Nodes.Single(n => n.Type == NodeType.Person && n.Name == "Henrik Solberg");

        var outgoingResponse = await client.PostAsJsonAsync(
            "/api/nodes",
            new CreateNodeRequest(
                NodeType.Person,
                "Maja Kowalska",
                "3D Designer",
                new InitialEdgeInput(dept3d.Id, "outgoing", EdgeType.belongs_to)),
            TestWebApplicationFactory.JsonOptions);

        Assert.Equal(HttpStatusCode.Created, outgoingResponse.StatusCode);
        var outgoingCreated = await outgoingResponse.Content.ReadFromJsonAsync<CreateNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(outgoingCreated);
        Assert.NotNull(outgoingCreated.Edge);
        Assert.Equal(outgoingCreated.Node.Id, outgoingCreated.Edge.SourceNodeId);
        Assert.Equal(dept3d.Id, outgoingCreated.Edge.TargetNodeId);
        Assert.Equal(EdgeType.belongs_to, outgoingCreated.Edge.Type);

        var incomingResponse = await client.PostAsJsonAsync(
            "/api/nodes",
            new CreateNodeRequest(
                NodeType.Project,
                "Arctic Twin",
                "Digital twin for Arctic vessels",
                new InitialEdgeInput(henrik.Id, "incoming", EdgeType.works_on)),
            TestWebApplicationFactory.JsonOptions);

        Assert.Equal(HttpStatusCode.Created, incomingResponse.StatusCode);
        var incomingCreated = await incomingResponse.Content.ReadFromJsonAsync<CreateNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(incomingCreated);
        Assert.NotNull(incomingCreated.Edge);
        Assert.Equal(henrik.Id, incomingCreated.Edge.SourceNodeId);
        Assert.Equal(incomingCreated.Node.Id, incomingCreated.Edge.TargetNodeId);
        Assert.Equal(EdgeType.works_on, incomingCreated.Edge.Type);

        var updatedSnapshot = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(updatedSnapshot);
        Assert.Contains(updatedSnapshot.Nodes, n => n.Id == outgoingCreated.Node.Id);
        Assert.Contains(updatedSnapshot.Edges, e => e.Id == outgoingCreated.Edge.Id);
        Assert.Contains(updatedSnapshot.Nodes, n => n.Id == incomingCreated.Node.Id);
        Assert.Contains(updatedSnapshot.Edges, e => e.Id == incomingCreated.Edge.Id);
    }

    [Fact]
    public async Task CreateNode_WithInvalidInitialEdgeOtherNodeId_ReturnsNotFoundAndRollsBack()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("henrik");

        var before = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(before);

        var response = await client.PostAsJsonAsync(
            "/api/nodes",
            new CreateNodeRequest(
                NodeType.Person,
                "Rolled Back Person",
                "Should never persist",
                new InitialEdgeInput(Guid.NewGuid(), "outgoing", EdgeType.belongs_to)),
            TestWebApplicationFactory.JsonOptions);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);

        var after = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(after);
        Assert.Equal(before.Nodes.Count, after.Nodes.Count);
        Assert.Equal(before.Edges.Count, after.Edges.Count);
        Assert.DoesNotContain(after.Nodes, n => n.Name == "Rolled Back Person");
    }

    [Fact]
    public async Task UpdateNode_AndDeleteNode_UpdatesAndSoftDeletesNodeWithIncidentEdges()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("henrik");

        var snapshot = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(snapshot);

        var deptCore = snapshot.Nodes.Single(n => n.Name == "Core Engineering (NO)");
        var henrik = snapshot.Nodes.Single(n => n.Name == "Henrik Solberg");

        var createResponse = await client.PostAsJsonAsync(
            "/api/nodes",
            new CreateNodeRequest(
                NodeType.Project,
                "Temp Project",
                "Initial description",
                new InitialEdgeInput(deptCore.Id, "outgoing", EdgeType.belongs_to)),
            TestWebApplicationFactory.JsonOptions);
        createResponse.EnsureSuccessStatusCode();
        var created = await createResponse.Content.ReadFromJsonAsync<CreateNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(created);
        Assert.NotNull(created.Edge);

        var incomingEdgeResponse = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, created.Node.Id, EdgeType.works_on),
            TestWebApplicationFactory.JsonOptions);
        incomingEdgeResponse.EnsureSuccessStatusCode();
        var incomingEdge = await incomingEdgeResponse.Content.ReadFromJsonAsync<EdgeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(incomingEdge);

        var updateResponse = await client.PutAsJsonAsync(
            $"/api/nodes/{created.Node.Id}",
            new UpdateNodeRequest(NodeType.Client, "Renamed Client", "Updated description"),
            TestWebApplicationFactory.JsonOptions);

        Assert.Equal(HttpStatusCode.OK, updateResponse.StatusCode);
        var updatedNode = await updateResponse.Content.ReadFromJsonAsync<NodeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(updatedNode);
        Assert.Equal(NodeType.Client, updatedNode.Type);
        Assert.Equal("Renamed Client", updatedNode.Name);
        Assert.Equal("Updated description", updatedNode.Description);

        var afterUpdate = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(afterUpdate);
        var nodeInGraph = Assert.Single(afterUpdate.Nodes, n => n.Id == created.Node.Id);
        Assert.Equal(NodeType.Client, nodeInGraph.Type);
        Assert.Equal("Renamed Client", nodeInGraph.Name);

        var deleteResponse = await client.DeleteAsync($"/api/nodes/{created.Node.Id}");
        Assert.Equal(HttpStatusCode.OK, deleteResponse.StatusCode);

        var deleted = await deleteResponse.Content.ReadFromJsonAsync<DeleteNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(deleted);
        Assert.Equal(created.Node.Id, deleted.NodeId);
        Assert.Equal(2, deleted.RemovedEdgeIds.Count);
        Assert.Contains(created.Edge.Id, deleted.RemovedEdgeIds);
        Assert.Contains(incomingEdge.Id, deleted.RemovedEdgeIds);

        var afterDelete = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(afterDelete);
        Assert.DoesNotContain(afterDelete.Nodes, n => n.Id == created.Node.Id);
        Assert.DoesNotContain(afterDelete.Edges, e => e.Id == created.Edge.Id || e.Id == incomingEdge.Id);
    }

    [Fact]
    public async Task CreateEdge_RejectsSelfLoopAndDuplicate_AllowsRecreateAfterDelete()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("henrik");

        var snapshot = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(snapshot);

        var henrik = snapshot.Nodes.Single(n => n.Name == "Henrik Solberg");
        var blender = snapshot.Nodes.Single(n => n.Name == "Blender");

        var selfLoopResponse = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, henrik.Id, EdgeType.uses),
            TestWebApplicationFactory.JsonOptions);
        Assert.Equal(HttpStatusCode.BadRequest, selfLoopResponse.StatusCode);

        var createResponse = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, blender.Id, EdgeType.uses),
            TestWebApplicationFactory.JsonOptions);
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        var createdEdge = await createResponse.Content.ReadFromJsonAsync<EdgeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(createdEdge);

        var duplicateResponse = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, blender.Id, EdgeType.uses),
            TestWebApplicationFactory.JsonOptions);
        Assert.Equal(HttpStatusCode.Conflict, duplicateResponse.StatusCode);

        var deleteResponse = await client.DeleteAsync($"/api/edges/{createdEdge.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var recreateResponse = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, blender.Id, EdgeType.uses),
            TestWebApplicationFactory.JsonOptions);
        Assert.Equal(HttpStatusCode.Created, recreateResponse.StatusCode);
        var recreatedEdge = await recreateResponse.Content.ReadFromJsonAsync<EdgeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(recreatedEdge);
        Assert.NotEqual(createdEdge.Id, recreatedEdge.Id);
    }

    [Fact]
    public async Task UpdateEdge_UpdatesType_AndRejectsConflictingDuplicate()
    {
        await using var factory = new TestWebApplicationFactory();
        using var client = factory.CreateClientForUser("henrik");

        var snapshot = await client.GetFromJsonAsync<GraphSnapshotDto>(
            "/api/graph",
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(snapshot);

        var henrik = snapshot.Nodes.Single(n => n.Name == "Henrik Solberg");
        var offshoreTwin = snapshot.Nodes.Single(n => n.Name == "Offshore Twin");

        var edge1Response = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, offshoreTwin.Id, EdgeType.works_on),
            TestWebApplicationFactory.JsonOptions);
        edge1Response.EnsureSuccessStatusCode();
        var edge1 = await edge1Response.Content.ReadFromJsonAsync<EdgeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(edge1);

        var updateResponse = await client.PutAsJsonAsync(
            $"/api/edges/{edge1.Id}",
            new UpdateEdgeRequest(EdgeType.belongs_to),
            TestWebApplicationFactory.JsonOptions);
        Assert.Equal(HttpStatusCode.OK, updateResponse.StatusCode);
        var updatedEdge = await updateResponse.Content.ReadFromJsonAsync<EdgeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(updatedEdge);
        Assert.Equal(EdgeType.belongs_to, updatedEdge.Type);

        var edge2Response = await client.PostAsJsonAsync(
            "/api/edges",
            new CreateEdgeRequest(henrik.Id, offshoreTwin.Id, EdgeType.works_on),
            TestWebApplicationFactory.JsonOptions);
        edge2Response.EnsureSuccessStatusCode();
        var edge2 = await edge2Response.Content.ReadFromJsonAsync<EdgeDto>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(edge2);

        var conflictResponse = await client.PutAsJsonAsync(
            $"/api/edges/{edge2.Id}",
            new UpdateEdgeRequest(EdgeType.belongs_to),
            TestWebApplicationFactory.JsonOptions);
        Assert.Equal(HttpStatusCode.Conflict, conflictResponse.StatusCode);
    }
}
