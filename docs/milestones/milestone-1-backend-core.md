# Milestone 1 — Backend Core, Auth, Database & SignalR Hub

- **Goal:** Deliver a tested, persistent C# / ASP.NET Core backend with Microsoft Entra ID + Dev Mock authentication, graph & chat REST APIs, real-time SignalR broadcasts, live presence tracking, and realistic 5-country Visco seed data.
- **Supports User Stories:** S1 (New Employee), S2 (Long-Term Employee), S3 (Project Manager)
- **Prerequisites:** [Milestone 0 — Scaffolding](./milestone-0-scaffolding.md)
- **Related Docs:** [Roadmap](../roadmap.md) · [v1 MVP Specification](../specification.md)

---

## 1. Backend Module Layout (`src/ViscoGraph.Api/`)

```text
src/ViscoGraph.Api/
├── Auth/
│   ├── CurrentUserContext.cs       # Resolves & upserts AppUser from ClaimsPrincipal
│   └── DevMockAuthHandler.cs       # Development-only auth scheme (X-Dev-User / ?dev_user=)
├── Controllers/
│   ├── MeController.cs             # GET /api/me
│   ├── GraphController.cs          # GET /api/graph
│   ├── NodesController.cs          # POST/PUT/DELETE /api/nodes
│   ├── EdgesController.cs          # POST/PUT/DELETE /api/edges
│   └── ChatController.cs           # GET /api/chat?limit=50
├── Data/
│   ├── ViscoGraphDbContext.cs      # EF Core DbContext + fluent index/relation config
│   ├── DbSeeder.cs                 # Idempotent 5-country Visco seed data
│   └── Migrations/
├── Dtos/
│   ├── GraphDtos.cs
│   ├── NodeDtos.cs
│   ├── EdgeDtos.cs
│   └── ChatAndPresenceDtos.cs
├── Hubs/
│   ├── GraphHub.cs                 # /hubs/graph (Presence + SendChatMessage)
│   └── PresenceTracker.cs          # Thread-safe multi-tab connection tracker
├── Models/
│   ├── AppUser.cs
│   ├── GraphNode.cs
│   ├── GraphEdge.cs
│   ├── ChatMessage.cs
│   ├── NodeType.cs
│   └── EdgeType.cs
└── Program.cs
```

---

## 2. Step-by-Step Implementation Guide

### Step 1.1 — ASP.NET Core Foundation (`Program.cs`)
- Configure JSON serialization globally with `JsonStringEnumConverter` (use `camelCase` or exact lowercase/snake_case names matching [specification.md](../specification.md) — e.g. `Organization`, `Office`, `Department`, `Client`, `Project`, `Person`, `Software`, `Skill` and `belongs_to`, `works_on`, `subproject_of`, `uses`, `has_skill`). Document the exact serialized string values so frontend TypeScript types match 1:1.
- Add `ProblemDetails` middleware for consistent `400 Bad Request`, `404 Not Found`, and `409 Conflict` JSON error payloads.
- Enable Swagger/OpenAPI in `IsDevelopment()` with an `X-Dev-User` / `Bearer` security definition so endpoints can be tested interactively.
- Configure CORS allowing `http://localhost:5173` with `AllowCredentials()` (required by SignalR).

### Step 1.2 — EF Core Data Layer
1. **Enums:**
   - `NodeType`: `Organization`, `Office`, `Department`, `Client`, `Project`, `Person`, `Software`, `Skill`
   - `EdgeType`: `belongs_to`, `works_on`, `subproject_of`, `uses`, `has_skill`
2. **Entities:**
   - `AppUser`: `Id (Guid)`, `EntraObjectId (string, unique)`, `DisplayName (string, max 120)`, `Email (string, max 200)`, `LinkedPersonNodeId (Guid?)`, `LastSeenAt (DateTimeOffset)`
   - `GraphNode`: `Id (Guid)`, `Type (NodeType)`, `Name (string, max 120)`, `Description (string?, max 1000)`, `CreatedByUserId (Guid)`, `CreatedAt`, `UpdatedAt`, `IsDeleted (bool)`
   - `GraphEdge`: `Id (Guid)`, `SourceNodeId (Guid)`, `TargetNodeId (Guid)`, `Type (EdgeType)`, `CreatedByUserId (Guid)`, `CreatedAt`, `IsDeleted (bool)`
   - `ChatMessage`: `Id (Guid)`, `UserId (Guid)`, `AuthorName (string, max 120)`, `Content (string, max 2000)`, `CreatedAt`
3. **`ViscoGraphDbContext` Configuration:**
   - Store enums as strings (`HasConversion<string>()`) for readable database rows and safe enum additions later.
   - Add a **filtered unique index** on `GraphEdges`:
     - Unique over `(SourceNodeId, TargetNodeId, Type)` where `IsDeleted = 0` (SQLite) / `IsDeleted = false` (PostgreSQL).
   - Set `DeleteBehavior.Restrict` on `GraphEdge -> GraphNode` foreign keys because deletions are soft (`IsDeleted = true`).
   - Configure provider selection via `Database:Provider` (`"Sqlite"` default in dev, `"Postgres"` for production) in `appsettings.json`.
4. **Migrations & Startup:**
   - Generate initial migration (`dotnet ef migrations add InitialCreate`).
   - Apply pending migrations (or `EnsureCreated` in isolated test DBs) and run `DbSeeder` on startup.

### Step 1.3 — Authentication Layer (Entra ID + Dev Mock)
Support switching cleanly via `Auth:Mode` in configuration:

- **Production / Staging (`Auth:Mode = "EntraId"`):**
  - Register `Microsoft.Identity.Web` JWT Bearer authentication (`AddMicrosoftIdentityWebApi(builder.Configuration.GetSection("AzureAd"))`).
  - Configure `JwtBearerEvents.OnMessageReceived` to read `?access_token=...` when the request path starts with `/hubs/graph` (browser WebSockets cannot set custom `Authorization` headers).
  - Read `oid` (Entra Object ID), `name`, and `preferred_username` / `upn` claims.
- **Local Development (`Auth:Mode = "DevMock"`):**
  - **Strictly guard registration** with `if (builder.Environment.IsDevelopment() && authMode == "DevMock")`. Never enable DevMock in Production.
  - Accept `X-Dev-User` HTTP header or `?dev_user=` query string (for SignalR).
  - Map well-known persona keys (`maja`, `henrik`, `sofia`) to realistic test identities, and allow `custom:<DisplayName>` so developers can spin up arbitrary extra tabs:
    - `maja` → `Maja Kowalska` (`maja.kowalska@visco.example`)
    - `henrik` → `Henrik Solberg` (`henrik.solberg@visco.example`)
    - `sofia` → `Sofia Lindqvist` (`sofia.lindqvist@visco.example`)
- **`CurrentUserService`:**
  - Resolves `AppUser` by `EntraObjectId` (creating the row automatically on first login, updating `DisplayName` / `Email` / `LastSeenAt` when returning).
  - `GET /api/me` returns `{ id, displayName, email, linkedPersonNodeId }`.

### Step 1.4 — REST API Endpoints & Validation Rules

| Method & Route | Request / Query | Response (`200`/`201`) | Validation & Side Effects |
| :--- | :--- | :--- | :--- |
| `GET /api/me` | — | `UserDto` | Upserts current `AppUser`, updates `LastSeenAt`. |
| `GET /api/graph` | — | `{ nodes: NodeDto[], edges: EdgeDto[] }` | Returns only `!IsDeleted` nodes and edges where both endpoints are active. |
| `POST /api/nodes` | `{ type, name, description?, initialEdge?: { otherNodeId, direction: "outgoing" \| "incoming", type } }` | `201 Created`: `{ node, edge? }` | Trims `name` (1–120 chars). If `initialEdge` is supplied, validates `otherNodeId` exists & is active, creates node + edge in one transaction, then broadcasts `NodeCreated` (and `EdgeCreated` if present). |
| `PUT /api/nodes/{id}` | `{ type, name, description? }` | `200 OK`: `NodeDto` | Checks node exists & `!IsDeleted`; updates `UpdatedAt`; broadcasts `NodeUpdated`. |
| `DELETE /api/nodes/{id}` | — | `200 OK`: `{ nodeId, removedEdgeIds }` | Soft-deletes node and all incident active edges in one transaction; broadcasts `NodeDeleted(nodeId, removedEdgeIds)`. |
| `POST /api/edges` | `{ sourceNodeId, targetNodeId, type }` | `201 Created`: `EdgeDto` | Rejects `sourceNodeId == targetNodeId` (`400`); checks both endpoints active (`404`); rejects duplicate active `(source, target, type)` (`409`); broadcasts `EdgeCreated`. |
| `PUT /api/edges/{id}` | `{ type }` | `200 OK`: `EdgeDto` | Rejects if new `(source, target, type)` already exists (`409`); broadcasts `EdgeUpdated`. |
| `DELETE /api/edges/{id}` | — | `204 No Content` | Soft-deletes edge; broadcasts `EdgeDeleted(id)`. |
| `GET /api/chat` | `?limit=50` | `ChatMessageDto[]` | Clamps `limit` (1–200); returns latest `N` messages ordered oldest → newest for display. |

### Step 1.5 — SignalR `GraphHub` & Live Presence
- **Route:** `/hubs/graph` with `[Authorize]`.
- **`PresenceTracker` (Singleton):**
  - Thread-safe map `ConcurrentDictionary<Guid, UserPresenceState>` holding `UserDto` + `HashSet<string> ConnectionIds`.
  - On `OnConnectedAsync`: resolve `AppUser`, add `Context.ConnectionId`. Broadcast `PresenceUpdated(onlineUsers)` to all clients.
  - On `OnDisconnectedAsync`: remove `Context.ConnectionId`; only remove user from online list when their last tab/connection closes. Broadcast `PresenceUpdated`.
- **Chat Method:**
  - `SendChatMessage(string content)`: trim, reject empty or `> 2000` chars via `HubException`, save `ChatMessage` to DB, and broadcast `ChatMessageReceived(dto)` to `Clients.All`.
- **REST-to-Hub Broadcasts:**
  - Always call `await hubContext.Clients.All.SendAsync(...)` **after** `await dbContext.SaveChangesAsync()` succeeds so clients never receive phantom state on DB errors.

### Step 1.6 — 5-Country Seed Data & Automated Tests
1. **`DbSeeder` (runs only when `GraphNodes` is empty):**
   - **Organization:** `Visco`
   - **Offices (5 countries):** `Norway`, `Poland`, `UK`, `Germany`, `US` (each `belongs_to` `Visco`)
   - **Departments:** `3D Visuals (PL)`, `Core Engineering (NO)`, `Simulation & QA (UK)`, `Client Solutions (DE)`, `Delivery & PM (US)` (each `belongs_to` its Office)
   - **Clients:** `Nordic Energy`, `Apex Maritime`, `Metro Rail`
   - **Projects & Sub-projects:**
     - `Offshore Twin` (`belongs_to` `Nordic Energy`) + sub-project `Turbine Rigging 3D` (`subproject_of` `Offshore Twin`)
     - `Harbor Sim` (`belongs_to` `Apex Maritime`) + sub-project `Physics Solver v2` (`subproject_of` `Harbor Sim`)
     - `Station Digital Twin` (`belongs_to` `Metro Rail`)
   - **Skills:** `Developer`, `3D Designer`, `Tester`, `Project Manager`
   - **Software:** `Blender`, `Unreal Engine`, `.NET`, `React`, `Playwright`
   - **People:** Include `Henrik Solberg` (Norway, `Developer`, `works_on` `Harbor Sim`, `uses` `.NET`), `Sofia Lindqvist` (US/Norway, `Project Manager`, `works_on` `Offshore Twin`), plus 6–8 colleagues across Poland, UK, Germany, and US so all 5 offices feel populated on first launch.
   - *(Tip: Leave `Maja Kowalska` either unlinked or with a missing skill/project link in seed data so Story 1 can be walked through organically!)*
2. **xUnit Test Suite (`tests/ViscoGraph.Api.Tests`):**
   - Unauthenticated request returns `401 Unauthorized`.
   - `GET /api/graph` returns seeded nodes & edges and excludes soft-deleted items.
   - `POST /api/nodes` with `initialEdge` creates both node and edge atomically; invalid `otherNodeId` rolls back node creation (`400`/`404`).
   - `POST /api/edges` rejects self-loops (`400`) and duplicate active edges (`409`).
   - `DELETE /api/nodes/{id}` soft-deletes incident edges and returns `removedEdgeIds`.
   - `PUT /api/edges/{id}` updates type and rejects conflicting duplicate `(source, target, type)`.

---

## 3. Pitfalls & Guidance

- **SQLite vs. PostgreSQL filtered index syntax:** SQLite uses `IsDeleted = 0`, whereas PostgreSQL uses `"IsDeleted" = false`. If keeping a single migration set for dev/prod, keep `Migrations` targeted at the active provider or apply explicit `HasFilter` only when matching provider, and also enforce duplicate checks in C# inside the service/controller before `SaveChangesAsync`.
- **Never serialize EF navigation properties directly:** Always project to explicit `DTO` records (`NodeDto`, `EdgeDto`, `UserDto`, `ChatMessageDto`) to avoid circular references and accidental leakage of internal fields.
- **Presence across page refreshes:** A fast browser refresh can trigger `OnConnectedAsync` for the new socket milliseconds before `OnDisconnectedAsync` for the old socket. Tracking a `HashSet<string>` of `ConnectionId`s per `UserId` handles this cleanly without flickering the user offline.

---

## 4. Verification Checklist & Exit Criteria

- [ ] `dotnet ef database update --project src/ViscoGraph.Api` creates the SQLite DB cleanly.
- [ ] Starting `ViscoGraph.Api` seeds the 5-country dataset once (restarting does not duplicate rows).
- [ ] Swagger UI at `http://localhost:5180/swagger` returns `200` for `GET /api/graph` when passing `X-Dev-User: henrik`.
- [ ] `dotnet test ViscoGraph.sln` passes all integration and validation tests.
- [ ] SignalR hub `/hubs/graph` accepts connections with `?dev_user=henrik`, emits `PresenceUpdated`, and broadcasts `ChatMessageReceived` on `SendChatMessage`.
