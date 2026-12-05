using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Data;

public class ViscoGraphDbContext(DbContextOptions<ViscoGraphDbContext> options) : DbContext(options)
{
    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<GraphNode> GraphNodes => Set<GraphNode>();
    public DbSet<GraphEdge> GraphEdges => Set<GraphEdge>();
    public DbSet<ChatMessage> ChatMessages => Set<ChatMessage>();
    public DbSet<AuditEvent> AuditEvents => Set<AuditEvent>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<AppUser>(entity =>
        {
            entity.HasIndex(u => u.EntraObjectId).IsUnique();
            entity.Property(u => u.EntraObjectId).HasMaxLength(128).IsRequired();
            entity.Property(u => u.DisplayName).HasMaxLength(120).IsRequired();
            entity.Property(u => u.Email).HasMaxLength(200).IsRequired();
            entity.HasOne(u => u.LinkedPersonNode)
                .WithMany()
                .HasForeignKey(u => u.LinkedPersonNodeId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<GraphNode>(entity =>
        {
            entity.Property(n => n.Type).HasConversion<string>().HasMaxLength(32);
            entity.Property(n => n.Name).HasMaxLength(120).IsRequired();
            entity.Property(n => n.Description).HasMaxLength(1000);
            entity.HasOne(n => n.CreatedByUser)
                .WithMany()
                .HasForeignKey(n => n.CreatedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(n => n.IsDeleted);
        });

        modelBuilder.Entity<GraphEdge>(entity =>
        {
            entity.Property(e => e.Type).HasConversion<string>().HasMaxLength(32);
            entity.HasOne(e => e.SourceNode)
                .WithMany()
                .HasForeignKey(e => e.SourceNodeId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(e => e.TargetNode)
                .WithMany()
                .HasForeignKey(e => e.TargetNodeId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(e => e.CreatedByUser)
                .WithMany()
                .HasForeignKey(e => e.CreatedByUserId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(e => new { e.SourceNodeId, e.TargetNodeId, e.Type, e.IsDeleted });
        });

        modelBuilder.Entity<ChatMessage>(entity =>
        {
            entity.Property(m => m.AuthorName).HasMaxLength(120).IsRequired();
            entity.Property(m => m.Content).HasMaxLength(2000).IsRequired();
            entity.HasOne(m => m.User)
                .WithMany()
                .HasForeignKey(m => m.UserId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(m => m.CreatedAt);
        });

        modelBuilder.Entity<AuditEvent>(entity =>
        {
            entity.Property(e => e.ActorName).HasMaxLength(120).IsRequired();
            entity.Property(e => e.ActionType).HasConversion<string>().HasMaxLength(40);
            entity.Property(e => e.EntityType).HasMaxLength(20).IsRequired();
            entity.Property(e => e.EntityLabel).HasMaxLength(200).IsRequired();
            entity.HasOne(e => e.ActorUser)
                .WithMany()
                .HasForeignKey(e => e.ActorUserId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(e => e.CreatedAt);
        });

        if (Database.IsSqlite())
        {
            var converter = new DateTimeOffsetToBinaryConverter();
            foreach (var entityType in modelBuilder.Model.GetEntityTypes())
            {
                foreach (var property in entityType.GetProperties())
                {
                    if (property.ClrType == typeof(DateTimeOffset) ||
                        property.ClrType == typeof(DateTimeOffset?))
                    {
                        property.SetValueConverter(converter);
                    }
                }
            }
        }
    }
}
