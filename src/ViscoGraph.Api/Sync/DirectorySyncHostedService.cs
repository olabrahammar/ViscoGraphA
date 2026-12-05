using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace ViscoGraph.Api.Sync;

public sealed class DirectorySyncHostedService(
    IServiceScopeFactory scopeFactory,
    IOptions<DirectorySyncOptions> options,
    ILogger<DirectorySyncHostedService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var syncOptions = options.Value;
        if (!syncOptions.Enabled)
        {
            logger.LogDebug("Directory sync background service is disabled.");
            return;
        }

        var interval = TimeSpan.FromMinutes(Math.Max(5, syncOptions.IntervalMinutes));
        logger.LogInformation("Directory sync background service started with {IntervalMinutes} minute interval.", interval.TotalMinutes);

        using var timer = new PeriodicTimer(interval);

        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                await RunSyncTickAsync(stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Graceful shutdown.
        }
    }

    private async Task RunSyncTickAsync(CancellationToken stoppingToken)
    {
        try
        {
            await using var scope = scopeFactory.CreateAsyncScope();
            var syncService = scope.ServiceProvider.GetRequiredService<DirectorySyncService>();
            await syncService.SyncAsync(stoppingToken);
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // Graceful shutdown.
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Scheduled directory sync failed.");
        }
    }
}
