# Milestone 3 — Graph Authoring, Context Menus & Edit Mode

- **Goal:** Enable any signed-in user to grow and maintain the company knowledge graph directly on the canvas — adding child nodes from a selected node's floating menu, spawning independent nodes via empty-space right-click, editing/deleting nodes safely, and drawing/editing typed connections in Edit Mode.
- **Supports User Stories:** S1 (Maja adds herself under her department and connects skills/projects/software), S2 (Henrik right-clicks to add a new Software node and links it), S3 (Sofia creates a Project under a Client, adds Sub-projects, and wires team `works_on` links)
- **Prerequisites:** [Milestone 2 — Interactive Physics Canvas](./milestone-2-physics-canvas.md)
- **Related Docs:** [Roadmap](../roadmap.md) · [v1 MVP Specification](../specification.md)

---

## 1. Smart Relation Matrix (Reference)

This matrix drives both **Add child node** presets (Explore Mode) and the **Connection Type Picker** ordering (Edit Mode).

### 1.1 "Add Child Node" Presets (When Clicking a Selected Node)
| Selected Parent Node | Default Child Type | Default Edge Type | Edge Direction (Created Edge) | Secondary Quick Options |
| :--- | :--- | :--- | :--- | :--- |
| `Organization` | `Office` | `belongs_to` | Child (`Office`) → Parent (`Organization`) | `Department` (`belongs_to`) |
| `Office` | `Department` | `belongs_to` | Child (`Department`) → Parent (`Office`) | `Person` (`belongs_to`) |
| `Department` | `Person` | `belongs_to` | Child (`Person`) → Parent (`Department`) | `Software` (`uses`: Dept → Software) |
| `Client` | `Project` | `belongs_to` | Child (`Project`) → Parent (`Client`) | — |
| `Project` | `Project` *(Sub-project)* | `subproject_of` | Child (`Sub-project`) → Parent (`Project`) | `Software` (`uses`: Project → Software) |
| `Person` | `Skill` | `has_skill` | Parent (`Person`) → Child (`Skill`) | `Software` (`uses`: Person → Software) |
| `Software` / `Skill` | *(Custom picker)* | *(User selects)* | *(User selects)* | Any valid type |

### 1.2 "Draw Connection" Smart Suggestions (`Source → Target` in Edit Mode)
| Source Type | Target Type | Suggested Primary `EdgeType` | Alternative Suggestions |
| :--- | :--- | :--- | :--- |
| `Person` | `Department` / `Office` | `belongs_to` | — |
| `Department` | `Office` / `Organization` | `belongs_to` | — |
| `Office` | `Organization` | `belongs_to` | — |
| `Project` | `Client` / `Department` | `belongs_to` | — |
| `Person` | `Project` | `works_on` | — |
| `Project` | `Project` | `subproject_of` | — |
| `Person` / `Project` / `Department` | `Software` | `uses` | — |
| `Person` | `Skill` | `has_skill` | — |
| *(Any other pair)* | *(Any other pair)* | Show all 5 `EdgeType` options with neutral ordering | User picks explicitly |

---

## 2. Step-by-Step Implementation Guide

### Step 3.1 — Floating Node Context Menu (`NodeContextMenu.tsx`)
1. **Screen-Space Anchoring:**
   - When `selectedNodeId` is set in `explore` mode, subscribe to a lightweight position callback (on zoom transform change and simulation tick while active) that converts the node's world `(x, y)` to screen coordinates:
     ```ts
     const screenX = zoomTransform.applyX(node.x);
     const screenY = zoomTransform.applyY(node.y);
     ```
   - Anchor the floating menu near the top-right edge of the node, and clamp `(left, top)` within the canvas bounding box so the menu never clips off-screen.
2. **Menu Actions:**
   - **Add child node** *(primary button)*
   - **Edit details** *(opens inline form/modal)*
   - **Expand 2-hop / 1-hop focus** *(toggles `focusDepth`)*
   - **Pin / Unpin locally** *(toggles `fx`/`fy`)*
   - **Delete** *(danger action, shows confirmation)*

### Step 3.2 — Node Creation, Editing & Safe Deletion Flows
1. **Add Child Node Popover (`AddChildNodePopover.tsx`):**
   - Pre-fills the child `NodeType`, `EdgeType`, and edge direction from the Smart Relation Matrix above (while letting the user override the child type or edge type if needed).
   - Focuses the `Name` input immediately (`Enter` submits).
   - Calls `POST /api/nodes` with `initialEdge` in one atomic request.
   - **Spawn Position Trick:** Before the new node arrives from the server/store, record an initial spawn hint `(parent.x + cos(angle)*85, parent.y + sin(angle)*85)` so the new node blooms gracefully outward from its parent instead of jumping in from `(0, 0)`.
2. **Edit Node Modal (`EditNodeModal.tsx`):**
   - Allows updating `Name`, `Type`, and `Description` via `PUT /api/nodes/{id}`.
3. **Delete Confirmation (`DeleteNodeDialog.tsx`):**
   - Counts active incident edges for the selected node.
   - Displays a clear warning: e.g., *"Delete **Harbor Sim**? This will also remove **6 connected links**."*
   - On confirm, calls `DELETE /api/nodes/{id}` and clears selection.

### Step 3.3 — Right-Click Empty Canvas Menu (`CanvasContextMenu.tsx`)
1. Attach `onContextMenu` on the root `<svg>` (ignore if `event.target` belongs to a `.node` or `.edge` group).
2. Call `event.preventDefault()` to suppress the browser's default context menu.
3. Convert mouse client coordinates to SVG-local coordinates, then invert using the current `d3.ZoomTransform`:
   ```ts
   const rect = svgElement.getBoundingClientRect();
   const [worldX, worldY] = zoomTransform.invert([
     event.clientX - rect.left,
     event.clientY - rect.top,
   ]);
   ```
4. Show a compact menu at the cursor: **"Add independent node"** with quick-pick chips for all 8 node types (`Software`, `Skill`, `Client`, `Project`, `Person`, `Department`, `Office`, `Organization`), a `Name` field, and optional `Description`.
5. On submit (`POST /api/nodes` without `initialEdge`), seed the new node's initial position at `(worldX, worldY)` so it appears right where the user right-clicked.

### Step 3.4 — Edit Mode & Connection Drawing
1. **Mode Toggle & Unmistakable Visual Banner:**
   - Top toolbar segmented toggle: **`Explore`** | **`Edit Connections`**.
   - When `mode === 'edit'`, render a subtle colored border around the canvas and a floating top banner:
     > **Edit Mode** — Drag from one node to another to connect them, or click any link to change/delete it. *(Press `Esc` or click Done to return to Explore)*
2. **Rubber-Band Connection Drawing:**
   - In `edit` mode, node dragging switches from physics repositioning to connection drawing:
     - On `pointerdown` on **Source Node A**, record `draftEdge = { sourceId, x1: nodeA.x, y1: nodeA.y, x2: nodeA.x, y2: nodeA.y }`.
     - On `pointermove`, update `(x2, y2)` in world coordinates and hit-test nearby nodes (`distance < radius + 14`). Highlight the hovered candidate **Target Node B** with a crisp ring.
     - Render `<line className="draft-edge" strokeDasharray="5,4" />` in the SVG viewport layer.
     - On `pointerup` over **Target Node B** (`B !== A`): freeze the draft preview and open the **Connection Type Picker** popover at the midpoint/target!
3. **Inline Connection Type Picker (`EdgeTypePicker.tsx`):**
   - Shows `SourceName → TargetName` at the top, followed by the smart-suggested `EdgeType` highlighted at the top (plus the other options below, and a quick *"Flip direction"* button if the user dragged backwards, e.g., `Software → Person`).
   - Selecting an edge type calls `POST /api/edges`.
   - If the server returns `409 Conflict` (duplicate connection), show a non-blocking toast (`"That connection already exists"`) and clear the draft line cleanly.
4. **Editing / Deleting Existing Edges:**
   - Give edges an invisible wider hit-area `<line strokeWidth={14} stroke="transparent" />` underneath the visible stroke so thin lines are easy to click!
   - Clicking an edge in `edit` mode opens a mini popover anchored at the edge midpoint with:
     - Current connection type selector (`PUT /api/edges/{id}`)
     - **Delete connection** button (`DELETE /api/edges/{id}`).

---

## 3. Pitfalls & Guidance

- **Wide invisible edge hit-targets:** Standard `1.5px`–`2px` SVG lines are frustrating to click. Always pair the visible `<line>` with a transparent `14px`-wide hit `<line>` in the same `<g>` group.
- **Click vs. drag threshold:** Require at least `4px` of pointer movement before entering a drag/rubber-band state so tiny mouse jitter during a click doesn't accidentally look like a failed drag.
- **Escape key ergonomics:** Bind `Escape` globally to cancel in order: active rubber-band draft → open popover/modal → exit `edit` mode → clear `selectedNodeId`.
- **Preventing stale context menu positions:** If the user zooms/pans via trackpad while the floating node context menu is open, either reposition it smoothly via `requestAnimationFrame` or close popovers on zoom start if a form isn't open.

---

## 4. Verification Checklist & Exit Criteria

- [ ] Selecting a node opens the floating menu anchored near the node; **Add child node** pre-selects the right child type & edge and creates both atomically.
- [ ] **Edit details** updates node name/type/description and reflects immediately on the canvas.
- [ ] **Delete** shows exact connected link count and removes the node + incident edges cleanly.
- [ ] Right-clicking empty canvas spawns a new independent node at the clicked world position.
- [ ] Switching to **Edit Mode** displays the mode banner, draws a rubber-band line from Node A to Node B, suggests the smart relation type, persists the edge, and lets users re-type or delete existing edges.
- [ ] Refreshing the browser preserves all created/edited/deleted nodes and edges from the database.
