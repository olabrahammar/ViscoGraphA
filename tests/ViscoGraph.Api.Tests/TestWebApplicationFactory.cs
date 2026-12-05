using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ViscoGraph.Api.Data;

namespace ViscoGraph.Api.Tests;

public sealed class TestWebApplicationFactory : WebApplicationFactory<Program>
{
    private readonly string _databasePath = Path.Combine(
        Path.GetTempPath(),
        $"viscograph-test-{Guid.NewGuid():N}.db");

    public static JsonSerializerOptions JsonOptions { get; } = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() }
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        var connectionString = $"Data Source={_databasePath};Pooling=False";

        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Auth:Mode"] = "DevMock",
                ["Database:Provider"] = "Sqlite",
                ["ConnectionStrings:DefaultConnection"] = connectionString
            });
        });

        builder.ConfigureServices(services =>
        {
            services.RemoveAll<DbContextOptions<ViscoGraphDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<ViscoGraphDbContext>>();
            services.AddDbContext<ViscoGraphDbContext>(options =>
            {
                options.UseSqlite(connectionString);
            });
        });
    }

    public HttpClient CreateClientForUser(string? devUser)
    {
        var client = CreateClient();
        if (!string.IsNullOrWhiteSpace(devUser))
        {
            client.DefaultRequestHeaders.Add("X-Dev-User", devUser);
        }

        return client;
    }

    public HubConnection CreateHubConnection(string devUser)
    {
        var hubUri = new Uri(Server.BaseAddress, $"/hubs/graph?dev_user={Uri.EscapeDataString(devUser)}");

        return new HubConnectionBuilder()
            .WithUrl(hubUri, options =>
            {
                options.Transports = HttpTransportType.LongPolling;
                options.HttpMessageHandlerFactory = _ => Server.CreateHandler();
            })
            .AddJsonProtocol(options =>
            {
                options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter());
            })
            .Build();
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing)
        {
            CleanupDatabaseFiles();
        }
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        CleanupDatabaseFiles();
    }

    private void CleanupDatabaseFiles()
    {
        SqliteConnection.ClearAllPools();

        foreach (var path in new[] { _databasePath, $"{_databasePath}-wal", $"{_databasePath}-shm" })
        {
            TryDeleteFile(path);
        }
    }

    private static void TryDeleteFile(string path)
    {
        if (!File.Exists(path))
        {
            return;
        }

        try
        {
            File.Delete(path);
        }
        catch (IOException)
        {
            // Ignore transient file locks during test teardown.
        }
    }
}
