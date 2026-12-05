using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Identity.Web;
using ViscoGraph.Api.Auth;
using ViscoGraph.Api.Data;
using ViscoGraph.Api.Hubs;
using ViscoGraph.Api.Sync;

var builder = WebApplication.CreateBuilder(args);

builder.Services
    .AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

builder.Services
    .AddSignalR()
    .AddJsonProtocol(options =>
    {
        options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    });

builder.Services.AddProblemDetails();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var dbProvider = builder.Configuration["Database:Provider"] ?? "Sqlite";
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? "Data Source=viscograph.db";

builder.Services.AddDbContext<ViscoGraphDbContext>(options =>
{
    if (string.Equals(dbProvider, "Postgres", StringComparison.OrdinalIgnoreCase) ||
        string.Equals(dbProvider, "PostgreSQL", StringComparison.OrdinalIgnoreCase))
    {
        options.UseNpgsql(connectionString);
    }
    else
    {
        options.UseSqlite(connectionString);
    }
});

var authMode = builder.Configuration["Auth:Mode"] ?? "EntraId";
if (builder.Environment.IsDevelopment() &&
    string.Equals(authMode, "DevMock", StringComparison.OrdinalIgnoreCase))
{
    builder.Services
        .AddAuthentication(DevMockAuthHandler.SchemeName)
        .AddScheme<AuthenticationSchemeOptions, DevMockAuthHandler>(
            DevMockAuthHandler.SchemeName,
            _ => { });
}
else
{
    builder.Services
        .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
        .AddMicrosoftIdentityWebApi(
            jwtOptions =>
            {
                jwtOptions.Events ??= new JwtBearerEvents();
                var existingOnMessageReceived = jwtOptions.Events.OnMessageReceived;
                jwtOptions.Events.OnMessageReceived = async context =>
                {
                    if (existingOnMessageReceived is not null)
                    {
                        await existingOnMessageReceived(context);
                    }

                    var accessToken = context.Request.Query["access_token"];
                    var path = context.HttpContext.Request.Path;
                    if (!string.IsNullOrEmpty(accessToken) &&
                        path.StartsWithSegments("/hubs/graph"))
                    {
                        context.Token = accessToken;
                    }
                };
            },
            microsoftIdentityOptions =>
            {
                builder.Configuration.GetSection("AzureAd").Bind(microsoftIdentityOptions);
            });
}

builder.Services.AddAuthorization();

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
    {
        policy.WithOrigins("http://localhost:5173", "http://localhost:5174")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

builder.Services.AddOptions<DirectorySyncOptions>()
    .BindConfiguration(DirectorySyncOptions.SectionName);
builder.Services.AddHttpClient();
builder.Services.AddScoped<IDirectorySource, MicrosoftGraphDirectorySource>();
builder.Services.AddScoped<DirectorySyncService>();
builder.Services.AddHostedService<DirectorySyncHostedService>();

builder.Services.AddScoped<CurrentUserService>();
builder.Services.AddSingleton<PresenceTracker>();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<ViscoGraphDbContext>();
    await db.Database.EnsureCreatedAsync();

    // Ensure Phase 2 AuditEvents table exists when upgrading an existing v1 MVP database
    if (db.Database.IsSqlite())
    {
        await db.Database.ExecuteSqlRawAsync("""
            CREATE TABLE IF NOT EXISTS "AuditEvents" (
                "Id" TEXT NOT NULL CONSTRAINT "PK_AuditEvents" PRIMARY KEY,
                "ActorUserId" TEXT NOT NULL,
                "ActorName" TEXT NOT NULL,
                "ActionType" TEXT NOT NULL,
                "EntityType" TEXT NOT NULL,
                "EntityId" TEXT NOT NULL,
                "EntityLabel" TEXT NOT NULL,
                "BeforeJson" TEXT NULL,
                "AfterJson" TEXT NULL,
                "CreatedAt" INTEGER NOT NULL,
                CONSTRAINT "FK_AuditEvents_Users_ActorUserId" FOREIGN KEY ("ActorUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
            );
            CREATE INDEX IF NOT EXISTS "IX_AuditEvents_CreatedAt" ON "AuditEvents" ("CreatedAt");
            CREATE INDEX IF NOT EXISTS "IX_AuditEvents_ActorUserId" ON "AuditEvents" ("ActorUserId");
            """);
    }
    else if (db.Database.IsNpgsql())
    {
        await db.Database.ExecuteSqlRawAsync("""
            CREATE TABLE IF NOT EXISTS "AuditEvents" (
                "Id" uuid NOT NULL CONSTRAINT "PK_AuditEvents" PRIMARY KEY,
                "ActorUserId" uuid NOT NULL,
                "ActorName" character varying(120) NOT NULL,
                "ActionType" character varying(40) NOT NULL,
                "EntityType" character varying(20) NOT NULL,
                "EntityId" uuid NOT NULL,
                "EntityLabel" character varying(200) NOT NULL,
                "BeforeJson" text NULL,
                "AfterJson" text NULL,
                "CreatedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "FK_AuditEvents_Users_ActorUserId" FOREIGN KEY ("ActorUserId") REFERENCES "Users" ("Id") ON DELETE RESTRICT
            );
            CREATE INDEX IF NOT EXISTS "IX_AuditEvents_CreatedAt" ON "AuditEvents" ("CreatedAt");
            CREATE INDEX IF NOT EXISTS "IX_AuditEvents_ActorUserId" ON "AuditEvents" ("ActorUserId");
            """);
    }

    await DbSeeder.SeedAsync(db);
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHttpsRedirection();
}

app.UseCors("Frontend");
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHub<GraphHub>("/hubs/graph");

app.Run();

public partial class Program { }
