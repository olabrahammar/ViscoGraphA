using System.Net.Http.Json;
using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR.Client;
using ViscoGraph.Api.Dtos;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Tests;

public class GraphHubTests
{
    private static readonly TimeSpan EventTimeout = TimeSpan.FromSeconds(10);

    [Fact]
    public async Task Connect_TwoUsers_BroadcastsPresenceUpdatedWithBoth()
    {
        await using var factory = new TestWebApplicationFactory();
        await using var majaConnection = factory.CreateHubConnection("maja");
        await using var henrikConnection = factory.CreateHubConnection("henrik");

        var majaPresence = Channel.CreateUnbounded<IReadOnlyList<OnlineUserDto>>();
        var henrikPresence = Channel.CreateUnbounded<IReadOnlyList<OnlineUserDto>>();

        majaConnection.On<IReadOnlyList<OnlineUserDto>>(
            "PresenceUpdated",
            users => majaPresence.Writer.TryWrite(users));
        henrikConnection.On<IReadOnlyList<OnlineUserDto>>(
            "PresenceUpdated",
            users => henrikPresence.Writer.TryWrite(users));

        await majaConnection.StartAsync();
        await WaitForMatchAsync(
            majaPresence.Reader,
            users => users.Any(u => u.DisplayName == "Maja Kowalska"));

        await henrikConnection.StartAsync();

        var majaView = await WaitForMatchAsync(
            majaPresence.Reader,
            users => users.Any(u => u.DisplayName == "Maja Kowalska") &&
                     users.Any(u => u.DisplayName == "Henrik Solberg"));
        var henrikView = await WaitForMatchAsync(
            henrikPresence.Reader,
            users => users.Any(u => u.DisplayName == "Maja Kowalska") &&
                     users.Any(u => u.DisplayName == "Henrik Solberg"));

        Assert.Equal(2, majaView.Count);
        Assert.Equal(2, henrikView.Count);
    }

    [Fact]
    public async Task MultiTab_ClosingFirstConnection_KeepsUserOnlineUntilSecondCloses()
    {
        await using var factory = new TestWebApplicationFactory();
        await using var majaConnection = factory.CreateHubConnection("maja");
        await using var henrikTab1 = factory.CreateHubConnection("henrik");
        await using var henrikTab2 = factory.CreateHubConnection("henrik");

        var majaPresence = Channel.CreateUnbounded<IReadOnlyList<OnlineUserDto>>();
        majaConnection.On<IReadOnlyList<OnlineUserDto>>(
            "PresenceUpdated",
            users => majaPresence.Writer.TryWrite(users));

        await majaConnection.StartAsync();
        await WaitForMatchAsync(
            majaPresence.Reader,
            users => users.Count == 1 && users[0].DisplayName == "Maja Kowalska");

        await henrikTab1.StartAsync();
        await WaitForMatchAsync(
            majaPresence.Reader,
            users => users.Count == 2 && users.Any(u => u.DisplayName == "Henrik Solberg"));

        await henrikTab2.StartAsync();
        await WaitForMatchAsync(
            majaPresence.Reader,
            users => users.Count == 2 && users.Any(u => u.DisplayName == "Henrik Solberg"));

        DrainChannel(majaPresence.Reader);

        await henrikTab1.StopAsync();
        var afterFirstClose = await ReadNextAsync(majaPresence.Reader);
        Assert.Equal(2, afterFirstClose.Count);
        Assert.Contains(afterFirstClose, u => u.DisplayName == "Henrik Solberg");
        Assert.Contains(afterFirstClose, u => u.DisplayName == "Maja Kowalska");

        await henrikTab2.StopAsync();
        var afterSecondClose = await WaitForMatchAsync(
            majaPresence.Reader,
            users => users.All(u => u.DisplayName != "Henrik Solberg"));
        var remainingUser = Assert.Single(afterSecondClose);
        Assert.Equal("Maja Kowalska", remainingUser.DisplayName);
    }

    [Fact]
    public async Task SendChatMessage_BroadcastsAndPersistsChronologically()
    {
        await using var factory = new TestWebApplicationFactory();
        await using var majaConnection = factory.CreateHubConnection("maja");
        await using var henrikConnection = factory.CreateHubConnection("henrik");

        var majaMessages = Channel.CreateUnbounded<ChatMessageDto>();
        var henrikMessages = Channel.CreateUnbounded<ChatMessageDto>();

        majaConnection.On<ChatMessageDto>(
            "ChatMessageReceived",
            msg => majaMessages.Writer.TryWrite(msg));
        henrikConnection.On<ChatMessageDto>(
            "ChatMessageReceived",
            msg => henrikMessages.Writer.TryWrite(msg));

        await majaConnection.StartAsync();
        await henrikConnection.StartAsync();

        await henrikConnection.InvokeAsync("SendChatMessage", "  Hello Visco team!  ");

        var firstOnMaja = await ReadNextAsync(majaMessages.Reader);
        var firstOnHenrik = await ReadNextAsync(henrikMessages.Reader);

        Assert.Equal("Henrik Solberg", firstOnMaja.AuthorName);
        Assert.Equal("Hello Visco team!", firstOnMaja.Content);
        Assert.Equal(firstOnMaja.Id, firstOnHenrik.Id);

        await majaConnection.InvokeAsync("SendChatMessage", "Hi Henrik!");

        var secondOnMaja = await ReadNextAsync(majaMessages.Reader);
        var secondOnHenrik = await ReadNextAsync(henrikMessages.Reader);

        Assert.Equal("Maja Kowalska", secondOnMaja.AuthorName);
        Assert.Equal("Hi Henrik!", secondOnMaja.Content);
        Assert.Equal(secondOnMaja.Id, secondOnHenrik.Id);

        using var client = factory.CreateClientForUser("henrik");
        var history = await client.GetFromJsonAsync<List<ChatMessageDto>>(
            "/api/chat?limit=50",
            TestWebApplicationFactory.JsonOptions);

        Assert.NotNull(history);
        Assert.Equal(2, history.Count);
        Assert.Equal(firstOnMaja.Id, history[0].Id);
        Assert.Equal("Hello Visco team!", history[0].Content);
        Assert.Equal(secondOnMaja.Id, history[1].Id);
        Assert.Equal("Hi Henrik!", history[1].Content);
    }

    [Fact]
    public async Task CreateNodeViaRest_BroadcastsNodeCreatedToConnectedSignalRClients()
    {
        await using var factory = new TestWebApplicationFactory();
        await using var majaConnection = factory.CreateHubConnection("maja");

        var createdNodes = Channel.CreateUnbounded<NodeDto>();
        majaConnection.On<NodeDto>(
            "NodeCreated",
            node => createdNodes.Writer.TryWrite(node));

        await majaConnection.StartAsync();

        using var client = factory.CreateClientForUser("henrik");
        var response = await client.PostAsJsonAsync(
            "/api/nodes",
            new CreateNodeRequest(NodeType.Person, "Maja Kowalska", "Broadcast test", null),
            TestWebApplicationFactory.JsonOptions);
        response.EnsureSuccessStatusCode();

        var created = await response.Content.ReadFromJsonAsync<CreateNodeResponse>(
            TestWebApplicationFactory.JsonOptions);
        Assert.NotNull(created);

        var broadcastNode = await ReadNextAsync(createdNodes.Reader);
        Assert.Equal(created.Node.Id, broadcastNode.Id);
        Assert.Equal("Maja Kowalska", broadcastNode.Name);
        Assert.Equal(NodeType.Person, broadcastNode.Type);
        Assert.Equal("Broadcast test", broadcastNode.Description);
    }

    private static async Task<T> ReadNextAsync<T>(ChannelReader<T> reader)
    {
        using var cts = new CancellationTokenSource(EventTimeout);
        return await reader.ReadAsync(cts.Token);
    }

    private static async Task<T> WaitForMatchAsync<T>(ChannelReader<T> reader, Func<T, bool> predicate)
    {
        using var cts = new CancellationTokenSource(EventTimeout);
        while (await reader.WaitToReadAsync(cts.Token))
        {
            while (reader.TryRead(out var item))
            {
                if (predicate(item))
                {
                    return item;
                }
            }
        }

        throw new TimeoutException("Timed out waiting for matching SignalR event.");
    }

    private static void DrainChannel<T>(ChannelReader<T> reader)
    {
        while (reader.TryRead(out _))
        {
        }
    }
}
