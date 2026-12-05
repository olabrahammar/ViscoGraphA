# Milestone 4 — Real-Time Sync, Presence, Group Chat & MVP Launch Readiness

- **Goal:** Connect SignalR for real-time multi-user graph synchronization, live online user presence, and open group chat — then verify all three user stories simultaneously across multiple sessions and document production deployment with Entra ID and PostgreSQL.
- **Supports User Stories:** S1 (seeing online colleagues & asking in chat), S2 (messaging a foreign-office developer spotted online), S3 (live collaborative graph updates & staffing discussion in chat)
- **Prerequisites:** [Milestone 3 — Authoring & Edit Mode](./milestone-3-authoring-and-edit-mode.md)
- **Related Docs:** [Roadmap](../roadmap.md) · [v1 MVP Specification](../specification.md)

---

## 1. Module Additions (`src/viscograph-web/src/`)

```text
src/
├── realtime/
│   └── graphHubClient.ts           # SignalR HubConnection wrapper, reconnect & resync
└── components/
    ├── RightSidebar.tsx            # Collapsible container (Presence + Group Chat)
    ├── OnlineUsersPanel.tsx        # Live online colleague list
    └── GroupChatPanel.tsx          # Chat history, live stream, input & unread badge
```

---

## 2. Step-by-Step Implementation Guide

### Step 4.1 — SignalR Client Lifecycle (`graphHubClient.ts`)
1. **Connection Setup:**
   - Build connection with `@microsoft/signalr`:
     - In `EntraId` mode: pass `accessTokenFactory: () => getAccessToken()` so SignalR appends `?access_token=...` on negotiate/WebSocket connect.
     - In `DevMock` mode: pass URL `/hubs/graph?dev_user=${encodeURIComponent(mockUserKey)}`.
   - Enable `.withAutomaticReconnect([0, 2000, 5000, 10000])`.
2. **Connection Status & Reconnect Resync:**
   - Track `connectionState: 'connected' | 'reconnecting' | 'disconnected'` in the store and show a tiny status dot next to **Online Now**.
   - Inside `connection.onreconnected(...)`, immediately fetch `GET /api/graph` and `GET /api/chat?limit=50` to reconcile any mutations that occurred while the client was offline.
3. **StrictMode Guard:**
   - In React 18/19 `StrictMode` (dev), effects mount → unmount → remount. Store the connection lifecycle carefully and ignore expected abort errors if `stop()` is called before negotiation finishes.

### Step 4.2 — Idempotent Graph Store Merge Rules
Because the client creating a node/edge receives **both** the HTTP response (`201 Created`) and the SignalR broadcast (`NodeCreated` / `EdgeCreated`), store reducers must be completely idempotent:

- `applyNodeCreated(node)`:
  - Insert or update `nodesById[node.id] = node`.
  - If `node.id` is genuinely new to the simulation, gently reheat `simulation.alpha(0.25).restart()` (never reset existing node positions, local pins, or camera zoom/pan!).
- `applyNodeUpdated(node)`:
  - Update `nodesById[node.id] = node` (updates shape/color/label in place without disturbing `(x, y)`).
- `applyNodeDeleted(nodeId, removedEdgeIds)`:
  - Delete `nodesById[nodeId]` and all `removedEdgeIds` from `edgesById`.
  - If `selectedNodeId === nodeId`, reset `selectedNodeId = null` and close any open node popover so the UI never references a deleted node.
- `applyEdgeCreated(edge)` / `applyEdgeUpdated(edge)` / `applyEdgeDeleted(edgeId)`:
  - Upsert or remove by `edge.id`, then update simulation links cleanly.

### Step 4.3 — Collapsible Right Sidebar (Presence & Group Chat)
1. **Collapsible Container (`RightSidebar.tsx`):**
   - Default width `300px`–`320px` on desktop, collapsible to a slim toggle tab so users can reclaim full canvas width anytime.
   - When collapsed, display a live badge showing `(OnlineCount)` and an unread chat message counter.
2. **Online Now (`OnlineUsersPanel.tsx`):**
   - Subscribe to `PresenceUpdated(users)` from SignalR.
   - Render count header (`Online (4)`), initials avatar, `DisplayName`, and a subtle `(You)` pill next to the current user.
3. **Open Group Chat (`GroupChatPanel.tsx`):**
   - Load initial 50 messages via `GET /api/chat?limit=50` on connect.
   - Subscribe to `ChatMessageReceived(message)`, appending by `message.id` (deduplicated).
   - Render messages with author name, compact local timestamp (`HH:mm`), and plain-text wrapped message content (no `dangerouslySetInnerHTML`, keeping chat XSS-safe).
   - Auto-scroll to bottom when a new message arrives if the user is already near the bottom; otherwise show a `"New messages ↓"` pill.
   - Input box submits via `connection.invoke('SendChatMessage', trimmedContent)` on `Enter` (disabled while empty or disconnected).

---

## 3. Step 4.4 — End-to-End Multi-User Verification Script

Open **three browser tabs** in `DevMock` mode and run through all three user stories simultaneously:

| Tab | Persona | Actions to Execute & Verify |
| :--- | :--- | :--- |
| **Tab A** | **Maja Kowalska** *(Story 1 — New Employee)* | 1. Sign in as `Maja`. Verify **Online** list shows Henrik & Sofia.<br>2. Search `Poland`, expand neighborhood to see department & projects.<br>3. Select `3D Visuals (PL)` → floating menu → **Add child node** → create `Maja Kowalska` (`Person`, `belongs_to`).<br>4. Switch to **Edit Mode**, connect `Maja` → `3D Designer` (`has_skill`), `Maja` → `Blender` (`uses`), `Maja` → `Turbine Rigging 3D` (`works_on`).<br>5. Post a question in **Group Chat** about `Turbine Rigging 3D`. |
| **Tab B** | **Henrik Solberg** *(Story 2 — Long-Term Employee)* | 1. Verify Maja's new node, links, and chat message appeared live in Tab B **without refreshing** and without moving Henrik's pan/zoom!<br>2. Filter or search `Tester` / `Unreal Engine` to inspect cross-office colleagues.<br>3. Right-click empty canvas → **Add independent node** (`Software`: `Rider`).<br>4. In **Edit Mode**, draw `Henrik` → `Rider` (`uses`).<br>5. Reply in **Group Chat**. |
| **Tab C** | **Sofia Lindqvist** *(Story 3 — Project Manager)* | 1. Verify `Rider` and Henrik's chat reply appear live.<br>2. Select `Nordic Energy` (`Client`), expand **2-hop** focus to see projects + assigned people.<br>3. On `Nordic Energy`, **Add child node** (`Project`: `Grid Telemetry`).<br>4. On `Grid Telemetry`, **Add child node** (`Sub-project`: `3D Substation View`, `subproject_of`).<br>5. In **Edit Mode**, link proposed team members (`works_on`) and `Unreal Engine` (`uses`), then test deleting a temporary test node and confirming incident edge cleanup across all 3 tabs. |

**Persistence Check:** Restart `ViscoGraph.Api`, refresh all tabs, and confirm all newly created nodes, edges, and chat messages remain intact.

---

## 4. Step 4.5 — Production Readiness & Entra ID Deployment Guide

Document and verify the production configuration checklist in `README.md` / deployment notes:

1. **Azure Entra ID App Registration:**
   - Register **ViscoGraph API** (expose scope e.g. `api://<api-client-id>/Graph.Access`).
   - Register **ViscoGraph Web (SPA)** with Redirect URI(s) (`https://viscograph.visco.../`) and grant API permission to `Graph.Access`.
   - Set backend `Auth:Mode = "EntraId"` and populate `AzureAd:TenantId`, `AzureAd:ClientId`, `AzureAd:Audience`.
   - Set frontend `.env.production` (`VITE_AUTH_MODE=EntraId`, `VITE_ENTRA_CLIENT_ID`, `VITE_ENTRA_TENANT_ID`, `VITE_ENTRA_API_SCOPE`).
2. **PostgreSQL Database:**
   - Set `Database:Provider = "Postgres"` and `ConnectionStrings:DefaultConnection`.
   - Apply EF Core migrations against PostgreSQL (`dotnet ef database update`).
3. **Scaling Note (SignalR):**
   - A single ASP.NET Core instance handles hundreds of concurrent users cleanly with in-memory `PresenceTracker`. If scaling horizontally across multiple instances later, enable **Azure SignalR Service** (or Redis backplane) and move `PresenceTracker` to a shared store.

---

## 5. Verification Checklist & MVP Sign-Off Criteria

- [ ] Multi-tab live sync verified for all `NodeCreated/Updated/Deleted` and `EdgeCreated/Updated/Deleted` events.
- [ ] Remote edits preserve each user's local camera pan/zoom and pinned nodes.
- [ ] `Online Now` accurately reflects connecting, multi-tabbing, and closing tabs.
- [ ] Group chat loads history, broadcasts live messages, and shows unread count when collapsed.
- [ ] Full Story 1, Story 2, and Story 3 walkthrough passes with zero browser console errors and zero unhandled server exceptions.
- [ ] Backend restart retains all persisted graph data and chat history.
