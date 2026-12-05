using Microsoft.EntityFrameworkCore;
using ViscoGraph.Api.Models;

namespace ViscoGraph.Api.Data;

public static class DbSeeder
{
    public static async Task SeedAsync(ViscoGraphDbContext db)
    {
        if (await db.GraphNodes.AnyAsync())
        {
            return;
        }

        var now = DateTimeOffset.UtcNow;

        var seedUser = await db.Users.FirstOrDefaultAsync(u => u.EntraObjectId == "seed-system");
        if (seedUser is null)
        {
            seedUser = new AppUser
            {
                Id = Guid.NewGuid(),
                EntraObjectId = "seed-system",
                DisplayName = "Visco Seed System",
                Email = "system@visco.example",
                LastSeenAt = now
            };
            db.Users.Add(seedUser);
        }

        var nodes = new List<GraphNode>();
        var edges = new List<GraphEdge>();

        GraphNode AddNode(NodeType type, string name, string? description = null)
        {
            var node = new GraphNode
            {
                Id = Guid.NewGuid(),
                Type = type,
                Name = name,
                Description = description,
                CreatedByUserId = seedUser.Id,
                CreatedAt = now,
                UpdatedAt = now,
                IsDeleted = false
            };
            nodes.Add(node);
            return node;
        }

        void AddEdge(GraphNode source, GraphNode target, EdgeType type)
        {
            edges.Add(new GraphEdge
            {
                Id = Guid.NewGuid(),
                SourceNodeId = source.Id,
                TargetNodeId = target.Id,
                Type = type,
                CreatedByUserId = seedUser.Id,
                CreatedAt = now,
                IsDeleted = false
            });
        }

        // Organization
        var visco = AddNode(NodeType.Organization, "Visco", "Visco Global Digital Twin & 3D Visualization Studio");

        // Offices (5 countries)
        var norway = AddNode(NodeType.Office, "Norway", "Stavanger & Oslo Engineering Hub");
        var poland = AddNode(NodeType.Office, "Poland", "Warsaw 3D & Visualization Studio");
        var uk = AddNode(NodeType.Office, "UK", "London Simulation & QA Center");
        var germany = AddNode(NodeType.Office, "Germany", "Hamburg Client Solutions Office");
        var us = AddNode(NodeType.Office, "US", "Houston Delivery & PM Office");

        foreach (var office in new[] { norway, poland, uk, germany, us })
        {
            AddEdge(office, visco, EdgeType.belongs_to);
        }

        // Departments
        var dept3d = AddNode(NodeType.Department, "3D Visuals (PL)", "3D modeling, rigging, and real-time rendering");
        var deptCore = AddNode(NodeType.Department, "Core Engineering (NO)", "Platform architecture, APIs, and web tools");
        var deptQa = AddNode(NodeType.Department, "Simulation & QA (UK)", "Physics validation and automated testing");
        var deptClient = AddNode(NodeType.Department, "Client Solutions (DE)", "Customer integration and frontend delivery");
        var deptPm = AddNode(NodeType.Department, "Delivery & PM (US)", "Program governance and client delivery");

        AddEdge(dept3d, poland, EdgeType.belongs_to);
        AddEdge(deptCore, norway, EdgeType.belongs_to);
        AddEdge(deptQa, uk, EdgeType.belongs_to);
        AddEdge(deptClient, germany, EdgeType.belongs_to);
        AddEdge(deptPm, us, EdgeType.belongs_to);

        // Clients
        var nordicEnergy = AddNode(NodeType.Client, "Nordic Energy", "Offshore wind and energy infrastructure");
        var apexMaritime = AddNode(NodeType.Client, "Apex Maritime", "Autonomous port logistics and vessel simulation");
        var metroRail = AddNode(NodeType.Client, "Metro Rail", "Urban transit digital twins");

        // Projects & Sub-projects
        var offshoreTwin = AddNode(NodeType.Project, "Offshore Twin", "Digital twin platform for offshore wind turbines");
        var turbineRigging = AddNode(NodeType.Project, "Turbine Rigging 3D", "High-fidelity 3D rigging and PBR asset pipeline");
        var harborSim = AddNode(NodeType.Project, "Harbor Sim", "Real-time maritime harbor traffic and crane simulator");
        var physicsSolver = AddNode(NodeType.Project, "Physics Solver v2", "Next-gen hydrodynamic and collision solver");
        var stationTwin = AddNode(NodeType.Project, "Station Digital Twin", "Interactive 3D passenger flow and station twin");

        AddEdge(offshoreTwin, nordicEnergy, EdgeType.belongs_to);
        AddEdge(turbineRigging, offshoreTwin, EdgeType.subproject_of);
        AddEdge(harborSim, apexMaritime, EdgeType.belongs_to);
        AddEdge(physicsSolver, harborSim, EdgeType.subproject_of);
        AddEdge(stationTwin, metroRail, EdgeType.belongs_to);

        // Skills
        var skillDev = AddNode(NodeType.Skill, "Developer");
        var skill3d = AddNode(NodeType.Skill, "3D Designer");
        var skillTester = AddNode(NodeType.Skill, "Tester");
        var skillPm = AddNode(NodeType.Skill, "Project Manager");

        // Software
        var swBlender = AddNode(NodeType.Software, "Blender");
        var swUnreal = AddNode(NodeType.Software, "Unreal Engine");
        var swDotNet = AddNode(NodeType.Software, ".NET");
        var swReact = AddNode(NodeType.Software, "React");
        var swPlaywright = AddNode(NodeType.Software, "Playwright");

        // Software used by projects
        AddEdge(offshoreTwin, swUnreal, EdgeType.uses);
        AddEdge(turbineRigging, swBlender, EdgeType.uses);
        AddEdge(harborSim, swDotNet, EdgeType.uses);
        AddEdge(harborSim, swReact, EdgeType.uses);
        AddEdge(stationTwin, swReact, EdgeType.uses);

        // People (Leave Maja Kowalska uncreated so Story 1 can be demoed naturally)
        var henrik = AddNode(NodeType.Person, "Henrik Solberg", "Senior full-stack engineer in Norway");
        AddEdge(henrik, deptCore, EdgeType.belongs_to);
        AddEdge(henrik, skillDev, EdgeType.has_skill);
        AddEdge(henrik, harborSim, EdgeType.works_on);
        AddEdge(henrik, swDotNet, EdgeType.uses);
        AddEdge(henrik, swReact, EdgeType.uses);

        var sofia = AddNode(NodeType.Person, "Sofia Lindqvist", "Lead project manager overseeing global delivery");
        AddEdge(sofia, deptPm, EdgeType.belongs_to);
        AddEdge(sofia, skillPm, EdgeType.has_skill);
        AddEdge(sofia, offshoreTwin, EdgeType.works_on);

        var piotr = AddNode(NodeType.Person, "Piotr Zielinski", "Lead 3D technical artist in Poland");
        AddEdge(piotr, dept3d, EdgeType.belongs_to);
        AddEdge(piotr, skill3d, EdgeType.has_skill);
        AddEdge(piotr, turbineRigging, EdgeType.works_on);
        AddEdge(piotr, swBlender, EdgeType.uses);
        AddEdge(piotr, swUnreal, EdgeType.uses);

        var anna = AddNode(NodeType.Person, "Anna Nowak", "3D environment & asset specialist in Poland");
        AddEdge(anna, dept3d, EdgeType.belongs_to);
        AddEdge(anna, skill3d, EdgeType.has_skill);
        AddEdge(anna, stationTwin, EdgeType.works_on);
        AddEdge(anna, swBlender, EdgeType.uses);

        var oliver = AddNode(NodeType.Person, "Oliver Bennett", "QA automation lead in the UK");
        AddEdge(oliver, deptQa, EdgeType.belongs_to);
        AddEdge(oliver, skillTester, EdgeType.has_skill);
        AddEdge(oliver, harborSim, EdgeType.works_on);
        AddEdge(oliver, swPlaywright, EdgeType.uses);
        AddEdge(oliver, swDotNet, EdgeType.uses);

        var chloe = AddNode(NodeType.Person, "Chloe Patel", "Simulation systems developer in the UK");
        AddEdge(chloe, deptQa, EdgeType.belongs_to);
        AddEdge(chloe, skillDev, EdgeType.has_skill);
        AddEdge(chloe, physicsSolver, EdgeType.works_on);
        AddEdge(chloe, swUnreal, EdgeType.uses);
        AddEdge(chloe, swDotNet, EdgeType.uses);

        var lukas = AddNode(NodeType.Person, "Lukas Weber", "Solutions engineer in Germany");
        AddEdge(lukas, deptClient, EdgeType.belongs_to);
        AddEdge(lukas, skillDev, EdgeType.has_skill);
        AddEdge(lukas, stationTwin, EdgeType.works_on);
        AddEdge(lukas, swReact, EdgeType.uses);
        AddEdge(lukas, swDotNet, EdgeType.uses);

        var ingrid = AddNode(NodeType.Person, "Ingrid Haugen", "Backend & physics developer in Norway");
        AddEdge(ingrid, deptCore, EdgeType.belongs_to);
        AddEdge(ingrid, skillDev, EdgeType.has_skill);
        AddEdge(ingrid, physicsSolver, EdgeType.works_on);
        AddEdge(ingrid, swDotNet, EdgeType.uses);
        AddEdge(ingrid, swUnreal, EdgeType.uses);

        var marcus = AddNode(NodeType.Person, "Marcus Reed", "Delivery & QA coordinator in the US");
        AddEdge(marcus, deptPm, EdgeType.belongs_to);
        AddEdge(marcus, skillTester, EdgeType.has_skill);
        AddEdge(marcus, offshoreTwin, EdgeType.works_on);
        AddEdge(marcus, swPlaywright, EdgeType.uses);

        db.GraphNodes.AddRange(nodes);
        db.GraphEdges.AddRange(edges);
        await db.SaveChangesAsync();
    }
}
