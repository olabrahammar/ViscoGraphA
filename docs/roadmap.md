# ViscoGraph — Implementation Roadmap

This roadmap breaks the build into concrete milestones from project scaffolding to a fully working **v1 MVP**, followed by **Phase 2** expansion tracks. Each milestone has a dedicated deep-dive guide with architecture details, implementation patterns, pitfalls, and verification checklists.

| Stage | Focus | Detailed Guide |
| :--- | :--- | :--- |
| **Milestone 0** | Toolchain check, `.sln`, Web API, React+Vite, proxy & `.gitignore` | [milestone-0-scaffolding.md](./milestones/milestone-0-scaffolding.md) |
| **Milestone 1** | EF Core, Entra ID + Dev Mock auth, REST APIs, SignalR Hub, 5-country seed data & tests | [milestone-1-backend-core.md](./milestones/milestone-1-backend-core.md) |
| **Milestone 2** | Auth shell, `d3-force` SVG renderer, bubbles/boxes, search, filters & 1/2-hop focus | [milestone-2-physics-canvas.md](./milestones/milestone-2-physics-canvas.md) |
| **Milestone 3** | Floating node context menu, empty-canvas right-click, Edit Mode rubber-band connections | [milestone-3-authoring-and-edit-mode.md](./milestones/milestone-3-authoring-and-edit-mode.md) |
| **Milestone 4** | Live SignalR graph sync, online presence, open group chat, E2E walkthrough & Entra ID deploy | [milestone-4-realtime-and-launch.md](./milestones/milestone-4-realtime-and-launch.md) |
| **Phase 2** | `@node` chat mentions, activity/undo, workload cues, Entra sync & high-scale rendering | [phase-2-post-mvp.md](./milestones/phase-2-post-mvp.md) |

---

## Milestone 0 — Workspace & Project Scaffolding

> **Full Guide:** [Milestone 0 — Workspace & Project Scaffolding](./milestones/milestone-0-scaffolding.md)

**Goal:** Verify the local toolchain and establish a clean, reproducible repository layout for backend, frontend, and tests.

### Steps
- **0.1 Verify local environment**
  - Confirm installed .NET SDK version, Node.js / npm versions, and Git setup.
- **0.2 Initialize repository structure**
  - Create solution and project folders:
    - `src/ViscoGraph.Api/` — ASP.NET Core Web API + SignalR + EF Core
    - `src/viscograph-web/` — React + TypeScript (Vite) frontend
    - `tests/ViscoGraph.Api.Tests/` — xUnit backend test suite
  - Add root `.gitignore` (ignoring `bin/`, `obj/`, `node_modules/`, `.env*`, local `*.db` SQLite files) and root `README.md` with local run commands.
- **0.3 Local development scripts**
  - Document and verify one-command startup for backend (`dotnet run`) and frontend (`npm run dev`) with Vite proxying `/api` and `/hubs` to the API.

**Exit Criteria:** Both `dotnet build` and `npm run build` succeed cleanly on a fresh checkout.

---

## Milestone 1 — Backend Core, Auth, Database & SignalR Hub

> **Full Guide:** [Milestone 1 — Backend Core, Auth, Database & SignalR Hub](./milestones/milestone-1-backend-core.md)

**Goal:** Deliver a tested, persistent C#/.NET backend with Entra ID + Dev Mock auth, full graph & chat REST APIs, real-time SignalR broadcasts, and realistic 5-country seed data.

### Steps
- **1.1 ASP.NET Core Web API Foundation**
  - Configure `Program.cs` with controllers/minimal APIs, `JsonStringEnumConverter`, CORS for local Vite origin, Swagger/OpenAPI (dev), and structured validation/problem-details error responses.
- **1.2 EF Core Data Layer**
  - Implement enums (`NodeType`, `EdgeType`) and entities (`AppUser`, `GraphNode`, `GraphEdge`, `ChatMessage`) matching [specification.md](./specification.md).
  - Configure `ViscoGraphDbContext` with relationships, required lengths, and filtered unique index on active edges `(SourceNodeId, TargetNodeId, Type)` where `IsDeleted = false`.
  - Support **SQLite** for zero-config local dev and **PostgreSQL** via configuration provider toggle; generate initial EF Core migrations.
- **1.3 Authentication Layer (Entra ID + Dev Mock)**
  - Configure **Microsoft Entra ID** JWT Bearer validation (`Microsoft.Identity.Web`) driven by `appsettings.json` (`TenantId`, `ClientId`, `Audience`).
  - Implement a **Development-only Mock Auth** handler (`IsDevelopment()` gated) supporting quick persona headers/tokens (e.g., *Maja — Poland*, *Henrik — Norway*, *Sofia — PM*) so all three user stories can be tested locally without an Azure tenant.
  - Ensure `GET /api/me` upserts the `Users` row and updates `LastSeenAt`.
- **1.4 Graph & Chat REST Endpoints**
  - `GET /api/graph`: Return all active (`!IsDeleted`) nodes and edges.
  - `POST /api/nodes`: Create node, optionally creating an initial edge atomically in the same transaction (for "Add child node").
  - `PUT /api/nodes/{id}`: Validate and update `Name`, `Type`, `Description`, `UpdatedAt`.
  - `DELETE /api/nodes/{id}`: Soft-delete node and cascade soft-delete all incident active edges; return removed edge IDs.
  - `POST /api/edges` & `PUT /api/edges/{id}`: Validate source/target existence, forbid self-loops (`SourceNodeId == TargetNodeId`), forbid duplicate active edges, persist, and return DTO.
  - `DELETE /api/edges/{id}`: Soft-delete edge.
  - `GET /api/chat?limit=50`: Return recent messages ordered chronologically.
- **1.5 SignalR `GraphHub` & Live Presence**
  - Implement authenticated `/hubs/graph` hub (accepting JWT via query string `access_token` for WebSockets).
  - Build thread-safe `PresenceTracker` tracking active connections per `UserId` (handling multiple tabs per user cleanly) and broadcasting `PresenceUpdated` on connect/disconnect.
  - Implement `SendChatMessage(string content)`: validate non-empty content, persist to `ChatMessages`, and broadcast `ChatMessageReceived`.
  - Inject `IHubContext<GraphHub>` into REST mutation handlers to broadcast `NodeCreated`, `NodeUpdated`, `NodeDeleted`, `EdgeCreated`, `EdgeUpdated`, and `EdgeDeleted`.
- **1.6 5-Country Seed Data & Backend Tests**
  - Create idempotent `DbSeeder` populating:
    - `Organization`: *Visco*
    - `Offices`: *Norway*, *Poland*, *UK*, *Germany*, *US*
    - Sample `Departments`, `Clients`, `Projects` + `Sub-projects`, `People`, `Software`, and `Skills` (`Developer`, `3D Designer`, `Tester`, `Project Manager`) with representative connections.
  - Write xUnit tests covering:
    - Atomic child-node creation (`POST /api/nodes` with initial edge)
    - Self-loop and duplicate-edge rejection
    - Soft-delete cascading incident edges
    - Auth guard (unauthenticated requests rejected with `401`)

**Exit Criteria:** Backend test suite passes; API + Swagger + SignalR hub start cleanly with seeded 5-country data in SQLite.

---

## Milestone 2 — Frontend Foundation & Interactive Physics Canvas

> **Full Guide:** [Milestone 2 — Frontend Foundation & Interactive Physics Canvas](./milestones/milestone-2-physics-canvas.md)

**Goal:** Users can sign in, view the full company knowledge graph in a smooth physics-simulated SVG canvas, search/filter/focus nodes, and pan/zoom/drag independently.

### Steps
- **2.1 React + TypeScript Scaffold & Auth Shell**
  - Set up Vite + React + TypeScript (`src/viscograph-web`) with clean styling setup and API/SignalR proxy in `vite.config.ts`.
  - Implement Auth provider supporting:
    - **MSAL (`@microsoft/msal-browser`)** for Visco Entra ID sign-in when configured.
    - **Dev Mock Sign-In screen** allowing instant selection of *Maja (Poland)*, *Henrik (Norway)*, *Sofia (PM)*, or a custom name during local development.
- **2.2 Typed API Client & State Store**
  - Define TypeScript models matching backend DTOs and enums (`NodeType`, `EdgeType`).
  - Build typed `apiClient` attaching bearer/mock auth tokens automatically.
  - Manage client state: `nodes`, `edges`, `selectedNodeId`, `focusDepth` (`1` or `2` hops), `mode` (`explore` | `edit`), `visibleNodeTypes`, `showEdgeLabels`, `searchQuery`.
- **2.3 `d3-force` SVG Graph Renderer**
  - Build the SVG canvas with `d3-zoom` (pan/zoom) and `d3-force`:
    - `forceLink` (attraction along connections)
    - `forceManyBody` (repulsion for clean spacing)
    - `forceCollide` (prevents bubbles/boxes and labels from overlapping)
    - Gentle centering force (`forceX` / `forceY`)
  - Render distinct shapes & color palette per `NodeType` (boxes for Org/Office/Department/Client/Project, sub-project indicator, bubbles/pills for Person/Software/Skill) and connection count badge or subtle cue.
  - Render edges with directional SVG `<marker>` arrowheads and distinct line styles (`solid`, `dashed` for `subproject_of`, `dotted` for `uses`).
  - Implement local drag + double-click/button to pin or unpin a node locally (`fx`/`fy`) without broadcasting positions to other users.
- **2.4 Top Toolbar & Exploration Controls**
  - **Search bar:** Instant dropdown matching node names/types; selecting a node smoothly animates pan/zoom to center it and selects it.
  - **Type filter chips:** Toggle any of the 8 node types on/off (automatically hiding incident edges of hidden nodes).
  - **View controls:** *Fit All* button, *Show/Hide Edge Labels* toggle, *Reset Pins* button.
  - **1-hop / 2-hop Neighborhood Focus:** Selecting a node dims non-neighbor nodes and edges so dense areas remain readable.

**Exit Criteria:** Signed-in user can explore the seeded 5-country graph, search and jump to Maja/Henrik/clients/skills, filter node types, and expand 1-hop/2-hop neighborhoods smoothly.

---

## Milestone 3 — Graph Authoring, Context Menus & Edit Mode

> **Full Guide:** [Milestone 3 — Graph Authoring, Context Menus & Edit Mode](./milestones/milestone-3-authoring-and-edit-mode.md)

**Goal:** Any user can add child nodes, add independent nodes via right-click, edit/delete nodes safely, and draw or edit typed connections in Edit Mode.

### Steps
- **3.1 Floating Node Context Menu**
  - Anchor a crisp floating menu beside the currently selected node (updating smoothly with pan/zoom/simulation ticks, or clamping inside viewport bounds).
  - Actions: **Add child node**, **Edit details**, **Expand 2-hop focus**, **Pin/Unpin**, **Delete**.
- **3.2 Node Creation, Editing & Safe Deletion Flows**
  - **Add child node popover:** Given the parent node's type, pre-select the smartest child type and edge direction:
    - *Department* → add *Person* (`belongs_to`)
    - *Office* → add *Department* (`belongs_to`)
    - *Client* → add *Project* (`belongs_to`)
    - *Project* → add *Sub-project* (`subproject_of`) or *Software* (`uses`)
    - *(With dropdown to pick any other valid child type + relation)*
  - **Edit details modal/popover:** Update `Name`, `Type`, and `Description`.
  - **Delete confirmation:** Display how many active connections will be removed alongside the node before calling `DELETE /api/nodes/{id}`.
- **3.3 Right-Click Empty Canvas Menu**
  - Capture `contextmenu` on empty canvas space, convert screen coordinates to graph world coordinates, and show an **Add independent node** menu.
  - Spawn the newly created node at the clicked world coordinates (`x`, `y`) so it appears right where the user right-clicked.
- **3.4 Edit Mode & Connection Drawing**
  - Add prominent **Explore / Edit Connections** toggle in the top toolbar plus an unmistakable canvas banner/border tint when **Edit Mode** is active.
  - In **Edit Mode**, dragging from **Node A** draws a live SVG rubber-band line following the cursor and highlights valid drop targets.
  - Dropping on **Node B** opens a compact inline **Connection Type Picker** pre-ordered by smart defaults for `(NodeA.Type, NodeB.Type)` (e.g., `Person → Software` highlights `uses` first).
  - Clicking an existing edge in **Edit Mode** opens a mini popover to **change edge type** (`PUT /api/edges/{id}`) or **delete edge** (`DELETE /api/edges/{id}`).

**Exit Criteria:** All authoring flows from Stories 1, 2, and 3 work end-to-end and persist across full page reloads.

---

## Milestone 4 — Real-Time Sync, Presence, Group Chat & MVP Launch Readiness

> **Full Guide:** [Milestone 4 — Real-Time Sync, Presence, Group Chat & MVP Launch Readiness](./milestones/milestone-4-realtime-and-launch.md)

**Goal:** Connect multi-user real-time collaboration (live graph sync, online users, open group chat) and verify all three user stories end-to-end.

### Steps
- **4.1 SignalR Client Integration**
  - Connect `@microsoft/signalr` client to `/hubs/graph` with automatic reconnect and token factory.
  - Handle `NodeCreated`, `NodeUpdated`, `NodeDeleted`, `EdgeCreated`, `EdgeUpdated`, and `EdgeDeleted` idempotently (avoiding duplicate entries if the current user initiated the REST call).
  - Gently reheat `d3-force` (`alphaTarget` brief pulse) when remote nodes/edges arrive while preserving local zoom/pan and local node pins.
- **4.2 Collapsible Right Sidebar (Presence & Group Chat)**
  - **Online Now panel:** Display active user count and list of connected colleagues (with subtle "You" badge and current status).
  - **Open Group Chat panel:** Load initial history via `GET /api/chat?limit=50`, append incoming `ChatMessageReceived` events live, auto-scroll to newest messages, and show an unread badge when the sidebar is collapsed.
- **4.3 End-to-End Multi-User Verification & Deployment Docs**
  - Run simultaneous two-browser-tab verification (e.g., *Maja* in Tab A, *Sofia* in Tab B, *Henrik* in Tab C) walking through **Story 1**, **Story 2**, and **Story 3** step by step.
  - Verify DB persistence across backend restarts.
  - Document Azure Entra ID App Registration steps (`TenantId`, `ClientId`, redirect URI, exposed API scope) and PostgreSQL connection string setup for production deployment.

**Exit Criteria:** Multi-user sessions sync nodes, edges, presence, and chat in real time with zero console/server errors, and all 3 user stories are verified end-to-end.

---

## Phase 2 — Post-MVP Roadmap Tracks

> **Full Guide:** [Phase 2 — Post-MVP Expansion Tracks](./milestones/phase-2-post-mvp.md)

Once v1 MVP is live and validated with Visco users, expand along three prioritized tracks:

- **Track A — Enhanced Collaboration**
  - Clickable `@node` mentions in group chat (clicking jumps the canvas to the mentioned project/person/skill).
  - Visual activity feed & undo/redo stack for recent graph edits.
- **Track B — Richer Insights & Views**
  - Project workload indicators / over-allocation cues on `Person` nodes.
  - Saved filter presets & personal views (e.g., *"My Office"*, *"3D Pipeline"*).
  - Shortest-path / relationship finder between any two nodes and CSV/JSON export.
- **Track C — Enterprise Scale & Integration**
  - Optional Microsoft Graph / Entra ID read-only sync to pre-populate employees, offices, and departments automatically.
  - Production CI/CD & PostgreSQL hosting setup (e.g., Azure Container Apps / App Service).
  - Hybrid Canvas/WebGL renderer option if the graph grows beyond ~1,000+ simultaneous nodes.
