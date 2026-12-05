# Phase 2 — Post-MVP Expansion Tracks

Once the **v1 MVP** (Milestones 0–4) is live and validated with Visco teams across all five countries, Phase 2 evolves ViscoGraph along three focused, independent tracks.

---

## Track A — Enhanced Collaboration & Safety

**Trigger:** Teams actively use the graph daily and want richer context in chat plus an easy safety net for frequent edits.

### 1. Clickable `@node` Mentions in Group Chat
- **UX:** Typing `@` in the chat input opens a compact autocomplete list of graph nodes (`Projects`, `People`, `Offices`, `Skills`, `Software`).
- **Storage Format:** Store structured tokens such as `@[Offshore Twin](node:<guid>)` in `ChatMessage.Content` (or a `Mentions` JSON column) so renames or deleted nodes render gracefully.
- **Behavior:** Clicking a rendered mention pill in chat smoothly pans/zooms the canvas to that node and selects it (turning on its type filter automatically if hidden).

### 2. Visual Activity Feed & Undo/Redo
- **Backend:** Add an append-only `AuditEvents` table (`Id`, `ActorUserId`, `ActionType`, `EntityType`, `EntityId`, `BeforeJson`, `AfterJson`, `CreatedAt`) written inside node/edge mutation transactions.
- **UI:**
  - Collapsible **Recent Activity** tab in the sidebar (*"Henrik added Software 'Rider' 2m ago"* — click to jump to node).
  - Personal **Undo / Redo** (`Ctrl+Z` / `Ctrl+Y`) reversing the user's most recent node/edge creation, edit, or soft-delete via REST API.

---

## Track B — Richer Insights & Views

**Trigger:** Project managers (like Sofia) and leads want higher-level planning signals without leaving the graph.

### 1. Workload & Allocation Cues
- Compute active `works_on` project count (and optionally sub-project breakdown) on `Person` nodes.
- Render a clean visual indicator (e.g., segmented ring or color-coded badge: `1–2` normal, `3+` busy) plus a quick *"Available people with skill X"* filter helper.

### 2. Saved Filter Presets & Personal Views
- Allow saving combinations of active `visibleTypes` + focus root node + optional office scope as named presets:
  - Built-in quick views: **All Visco**, **People & Skills**, **Clients & Projects**, **Software Stack**.
  - User-saved local/profile views: e.g., *"Poland 3D Pipeline"*.

### 3. Relationship / Shortest-Path Finder & Export
- **Path Finder:** Select any two nodes (e.g., *Maja* and *Apex Maritime*) to highlight the shortest path(s) connecting them across departments, projects, or software.
- **Export:** Download filtered subgraph or full directory as **JSON** or **CSV** (nodes + edges tables) for reporting or slide decks.

---

## Track C — Enterprise Scale & Integration

**Trigger:** Company-wide adoption grows beyond manual updates, or node count approaches ~1,000+ simultaneous entities.

### 1. Optional Microsoft Graph / Entra ID Directory Sync
- Scheduled background worker (read-only Microsoft Graph permissions `User.Read.All`) synchronizing:
  - `Office` nodes from user `country` / `officeLocation`
  - `Department` nodes from `department`
  - `Person` nodes from active directory accounts, automatically linking `AppUser.LinkedPersonNodeId`.
- **Golden Rule:** Sync only directory-owned structure (`Office`, `Department`, `Person` + `belongs_to` org links) and **never overwrite** manually curated `works_on`, `uses`, `has_skill`, or `Client`/`Project` links.

### 2. Production CI/CD & Cloud Hosting
- GitHub Actions / Azure DevOps pipeline running `dotnet test`, `npm run build`, and container builds.
- Host on **Azure Container Apps** or **Azure App Service** + **Azure Database for PostgreSQL** (+ **Azure SignalR Service** if running multiple backend replicas).

### 3. High-Scale Graph Renderer Upgrade (If > 1,000 Nodes)
- Keep `d3-force` physics logic identical, and swap or hybridize the SVG DOM layer with **HTML5 `<canvas>`** (or **PixiJS / WebGL**) for edges and background nodes while keeping crisp HTML overlays for hovered/selected nodes and floating menus.
