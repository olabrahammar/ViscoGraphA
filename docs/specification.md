# ViscoGraph — v1 MVP Specification

## 1. Architecture & Tech Stack

Pairing a **C# / ASP.NET Core** backend with a **TypeScript / React** frontend provides native Microsoft Entra ID + SignalR support on the server and smooth 60fps interactive graph rendering in the browser.

| Layer | Technology | Why it fits |
| :--- | :--- | :--- |
| **Backend API & Real-Time** | **ASP.NET Core (.NET)** + **SignalR** | First-class Entra ID auth (`Microsoft.Identity.Web`) and built-in WebSockets via SignalR for live graph sync, presence, and chat. |
| **ORM & Database** | **EF Core** + **PostgreSQL** *(SQLite for local dev)* | Single C# data model; zero-setup SQLite during local development, clean switch to PostgreSQL for deployment. |
| **Authentication** | **Microsoft Entra ID (OIDC / JWT)** + *Dev Mock Login* | Uses normal Visco MS 365 credentials via `@microsoft/msal-browser` + JWT Bearer validation. A dev-only mock sign-in mode lets us test multi-user flows locally before Azure app registration. |
| **Frontend** | **React + TypeScript (Vite)** | Fast component development for toolbars, floating context menus, search, presence, and chat. |
| **Graph Engine** | **D3 (`d3-force`, `d3-zoom`, `d3-drag`) on SVG** | Full control over custom shapes (bubbles vs. boxes), crisp labels, hit-testing, floating menus, and rubber-band edge drawing in Edit Mode. |

### Real-Time & Layout Flow
- **REST + Broadcast:** Graph CRUD mutations go through authenticated REST endpoints (clean validation + HTTP status codes), persist to the database, and immediately broadcast change events via `IHubContext<GraphHub>`.
- **Hub Channels:** Online presence (`OnConnectedAsync` / `OnDisconnectedAsync`) and open group chat run over the authenticated **SignalR** hub (`/hubs/graph`).
- **Independent Physics Layout:** Nodes and edges stay synchronized in real time across all users, while each browser tab runs its own `d3-force` simulation, zoom, pan, and node pins locally so nobody disrupts anyone else's screen.

---

## 2. Domain & Data Model

### 2.1 Node Types (Visual Language)

| Type | Shape | Visual Cue | Examples |
| :--- | :--- | :--- | :--- |
| `Organization` | Large rounded box | Anchor / dark neutral | Visco |
| `Office` | Box with location badge | Teal accent | Norway, Poland, UK, Germany, US |
| `Department` | Rounded box | Indigo / blue | Engineering, 3D Visuals, QA |
| `Client` | Chamfered / bordered box | Amber / gold | Client A, Client B |
| `Project` | Rounded box *(sub-projects render slightly smaller with a sub-node indicator)* | Emerald / green | Alpha Portal, Alpha Mobile Sub-project |
| `Person` | Circle (bubble) with initials | Soft blue / coral | Maja, Henrik, Sofia |
| `Software` | Pill / capsule bubble | Purple | Blender, Unreal, .NET, Jira |
| `Skill` | Circle / tag bubble | Rose / warm gray | Developer, 3D Designer, Tester, PM |

### 2.2 Connection (Edge) Types & Smart Defaults

| Type Key | Display Label | Typical Source → Target | Line Style |
| :--- | :--- | :--- | :--- |
| `belongs_to` | `is part of / belongs to` | Person → Department/Office; Department → Office/Org; Project → Client | Solid neutral arrow |
| `works_on` | `works on` | Person → Project | Solid green arrow |
| `subproject_of` | `is a sub-project of` | Project → Project | Dashed green arrow |
| `uses` | `uses` | Person / Project / Department → Software | Dotted purple arrow |
| `has_skill` | `has skill` | Person → Skill | Soft solid rose line |

**Edge Integrity Rules:**
- **No self-loops:** `SourceNodeId != TargetNodeId`.
- **No duplicate active edges:** Prevent two active (`IsDeleted == false`) edges with the same `(SourceNodeId, TargetNodeId, Type)`.
- **Smart defaults:** When drawing a connection in Edit Mode, the inline picker orders and pre-selects the best matching type(s) based on `(source.type, target.type)` (e.g., `Person → Software` defaults to `uses`), while allowing manual selection when multiple relations make sense.

### 2.3 Database Schema (EF Core Entities)

- **`Users`**
  - `Id` (`Guid`, PK)
  - `EntraObjectId` (`string`, unique)
  - `DisplayName` (`string`)
  - `Email` (`string`)
  - `LinkedPersonNodeId` (`Guid?`, nullable FK → `GraphNodes`)
  - `LastSeenAt` (`DateTimeOffset`)
- **`GraphNodes`**
  - `Id` (`Guid`, PK)
  - `Type` (`NodeType` enum)
  - `Name` (`string`, required)
  - `Description` (`string?`)
  - `CreatedByUserId` (`Guid`, FK → `Users`)
  - `CreatedAt` (`DateTimeOffset`)
  - `UpdatedAt` (`DateTimeOffset`)
  - `IsDeleted` (`bool`)
- **`GraphEdges`**
  - `Id` (`Guid`, PK)
  - `SourceNodeId` (`Guid`, FK → `GraphNodes`)
  - `TargetNodeId` (`Guid`, FK → `GraphNodes`)
  - `Type` (`EdgeType` enum)
  - `CreatedByUserId` (`Guid`, FK → `Users`)
  - `CreatedAt` (`DateTimeOffset`)
  - `IsDeleted` (`bool`)
- **`ChatMessages`**
  - `Id` (`Guid`, PK)
  - `UserId` (`Guid`, FK → `Users`)
  - `AuthorName` (`string`)
  - `Content` (`string`)
  - `CreatedAt` (`DateTimeOffset`)

*(Soft deletes via `IsDeleted` keep accidental deletions recoverable at the database level.)*

---

## 3. UI Layout & Core Interactions (MVP)

### 3.1 Screen Layout
1. **Top Toolbar**
   - App title (**ViscoGraph**)
   - **Search box:** Live search by node name/type; selecting a result smoothly pans/zooms to that node and selects it.
   - **Mode toggle:** `Explore` vs. `Edit Connections` (with an unmistakable visual banner when Edit Mode is active).
   - **Filter chips:** Quick toggles to show/hide node types (e.g., hide `Software` or isolate `People + Skills + Offices`).
   - **View controls:** Fit all nodes to screen, toggle edge labels.
   - **User badge:** Signed-in Visco user name + Sign out (or persona switcher in Dev Mock mode).
2. **Main Canvas (Full Viewport)**
   - Physics-simulated force graph (`d3-force`: link attraction, node repulsion, label collision avoidance, gentle centering).
   - Pan (drag empty space), Zoom (scroll wheel), Drag node (moves node locally; double-click or pin action toggles local pin).
3. **Collapsible Right Sidebar**
   - **Online Users:** Live count + list of currently signed-in colleagues.
   - **Open Group Chat:** Latest ~50 messages + message input box; broadcasts live to all connected users.

### 3.2 Explore Mode Interactions
- **Click a Node:**
  - Highlights the node and its **1-hop neighborhood** (dimming unrelated nodes/edges for readability).
  - Opens a compact **Floating Context Menu** anchored near the node:
    - **Add child node** → opens a small popover with smart pre-selected child type & auto-wired edge (e.g., on a *Department*: add *Person* (`belongs_to`); on a *Project*: add *Sub-project* (`subproject_of`) or *Software* (`uses`); on a *Client*: add *Project* (`belongs_to`)).
    - **Edit details** → edit Name, Type, Description.
    - **Expand focus (2-hop)** → expands highlight one hop further (e.g., *Client → Project → People*).
    - **Delete** → confirmation dialog showing how many connected links will also be removed.
- **Click empty space:** Clears selection and closes open menus.
- **Right-click empty space:** Opens a floating menu to **Add independent node** (pick any node type + enter name) spawned at the clicked canvas coordinates.

### 3.3 Edit Mode (Drawing Connections)
- Toggling **Edit Mode** switches node dragging from "move physics position" to **"draw connection"**:
  - Drag from **Node A** to **Node B** → renders a live rubber-band line.
  - Dropping onto **Node B** opens a tiny inline **Connection Type Picker** (pre-filtered/ordered by the pair's types — e.g., `Person → Software` defaults immediately to `uses`).
  - Clicking an existing **Edge** in Edit Mode opens a mini popover to **change relation type** or **delete connection**.

---

## 4. API & SignalR Contract (MVP)

### REST Endpoints (All require authenticated user)
- `GET /api/me` — returns current user info (creates/updates `Users` row on login).
- `GET /api/graph` — returns all active `Nodes` and `Edges`.
- `POST /api/nodes` — creates a node *(optionally with an initial parent/child edge in one atomic call for "Add child node")*.
- `PUT /api/nodes/{id}` — updates node name, type, or description.
- `DELETE /api/nodes/{id}` — soft-deletes node and its incident edges.
- `POST /api/edges` — creates a typed connection.
- `PUT /api/edges/{id}` — updates connection type.
- `DELETE /api/edges/{id}` — soft-deletes connection.
- `GET /api/chat?limit=50` — fetches recent group chat messages.

### SignalR Hub (`/hubs/graph`)
- **Server → Client broadcasts:**
  - `NodeCreated(node)`
  - `NodeUpdated(node)`
  - `NodeDeleted(nodeId, removedEdgeIds)`
  - `EdgeCreated(edge)`
  - `EdgeUpdated(edge)`
  - `EdgeDeleted(edgeId)`
  - `PresenceUpdated(onlineUsers[])`
  - `ChatMessageReceived(message)`
- **Client → Server methods:**
  - `SendChatMessage(string content)`

---

## 5. Scope Boundary: v1 MVP vs. Phase 2

| Included in **v1 MVP** | Deferred to **Phase 2** |
| :--- | :--- |
| MS 365 / Entra ID auth + local Dev Mock login | Entra ID automatic employee/department directory sync |
| All 8 node types (distinct bubbles/boxes) & 5 edge types | Custom user-defined node/edge types |
| Independent client-side physics layout (pan, zoom, drag, pin) | Saved layout snapshots / personal workspaces |
| Search & jump, type filters, 1-hop & 2-hop neighborhood focus | Advanced multi-criteria query / pathfinder |
| Floating node context menu (`Add child`, `Edit`, `Delete`) + right-click empty canvas | Visual undo/redo history & activity audit feed UI |
| Edit Mode for drawing, editing, and deleting connections | Bulk edit / multi-node select |
| Live graph sync, online presence list, open group chat | Clickable `@node` mentions in chat, DMs, or threads |
| Seed sample dataset (5 offices, sample projects/people/skills) | Project workload heatmaps / CSV & JSON export |
