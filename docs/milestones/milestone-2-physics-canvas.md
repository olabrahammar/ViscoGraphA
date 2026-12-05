# Milestone 2 — Frontend Foundation & Interactive Physics Canvas

- **Goal:** Users can sign in, view the full Visco knowledge graph on a smooth, interactive `d3-force` SVG canvas, search and jump to any entity, filter by node type, and inspect 1-hop / 2-hop neighborhoods — with each user's layout running independently.
- **Supports User Stories:** S1 (orienting in Visco), S2 (discovering cross-office skills & software), S3 (checking project footprint & team workload)
- **Prerequisites:** [Milestone 1 — Backend Core](./milestone-1-backend-core.md)
- **Related Docs:** [Roadmap](../roadmap.md) · [v1 MVP Specification](../specification.md)

---

## 1. Frontend Module Layout (`src/viscograph-web/src/`)

```text
src/
├── types/
│   └── graph.ts                    # NodeType, EdgeType, DTOs, visual style config
├── api/
│   └── apiClient.ts                # Typed fetch wrapper attaching Auth token/header
├── auth/
│   ├── AuthProvider.tsx            # Entra ID (MSAL) + DevMock context
│   └── SignInScreen.tsx            # Visco sign-in & DevMock persona selector
├── store/
│   └── useGraphStore.ts            # Graph entities, selection, filters, focusDepth, mode
├── graph/
│   ├── GraphCanvas.tsx             # React wrapper hosting SVG + overlays
│   ├── useForceSimulation.ts       # d3-force + d3-zoom + d3-drag + tick DOM updates
│   ├── nodeShapes.ts               # Visual tokens & SVG rendering per NodeType
│   └── neighborhood.ts             # 1-hop & 2-hop BFS highlighting helpers
├── components/
│   ├── TopToolbar.tsx              # Search, Explore/Edit toggle, Fit/Labels, User badge
│   ├── SearchBox.tsx               # Typeahead search + keyboard navigation
│   └── FilterBar.tsx               # 8 node-type filter chips
├── App.tsx
└── main.tsx
```

---

## 2. Step-by-Step Implementation Guide

### Step 2.1 — Auth Shell & App Bootstrap
1. **Configure `AuthProvider`:**
   - Read `import.meta.env.VITE_AUTH_MODE` (`"EntraId"` or `"DevMock"`).
   - **EntraId mode:** Initialize `PublicClientApplication` from `@microsoft/msal-browser`; acquire access tokens silently (`acquireTokenSilent`) with fallback to `loginPopup` / `acquireTokenPopup` for the configured API scope.
   - **DevMock mode:** Display a clean sign-in card with one-click persona buttons matching the three user stories (**Maja Kowalska — Poland**, **Henrik Solberg — Norway**, **Sofia Lindqvist — PM**) plus a custom display name input. Persist chosen mock user in `sessionStorage` (using `sessionStorage` instead of `localStorage` lets you test **different users in different browser tabs** simultaneously!).
2. **Bootstrap Sequence:**
   - Once authenticated, call `GET /api/me` and `GET /api/graph` in parallel, hydrate `useGraphStore`, and render the canvas.

### Step 2.2 — Typed API Client & State Store
Keep server-synced graph data cleanly separated from local UI state:

- **Server Data:**
  - `currentUser: UserDto | null`
  - `nodesById: Record<string, NodeDto>`
  - `edgesById: Record<string, EdgeDto>`
- **Local UI & View State:**
  - `mode: 'explore' | 'edit'` (defaults to `'explore'` in M2)
  - `selectedNodeId: string | null`
  - `focusDepth: 1 | 2` (defaults to `1`)
  - `visibleTypes: Set<NodeType>` (all 8 enabled by default)
  - `showEdgeLabels: boolean`
  - `pinnedNodeIds: Set<string>` (local-only pins)

### Step 2.3 — `d3-force` SVG Graph Renderer

#### Reconciling Immutable State with Mutable D3 Simulation
- `d3-force` mutates `x`, `y`, `vx`, `vy`, `fx`, `fy` directly on node objects and resolves `link.source` / `link.target` to object references.
- Maintain a `Map<string, SimNode>` inside a React `useRef`. When `nodesById` or `edgesById` changes:
  - Reuse existing `SimNode` instances (updating `name`, `type`, `description` while preserving their current `x`, `y`, `vx`, `vy`, `fx`, `fy`).
  - Initialize brand-new nodes near the canvas center (or near a parent/click coordinate if supplied) so they don't fly in from `(0, 0)`.
  - Rebuild links from active edges whose both endpoints pass `visibleTypes`.

#### Recommended Starting Force Tuning
```ts
const simulation = d3.forceSimulation<SimNode>(simNodes)
  .force('link', d3.forceLink<SimNode, SimLink>(simLinks)
    .id(d => d.id)
    .distance(link => {
      switch (link.type) {
        case 'belongs_to': return 95;
        case 'subproject_of': return 80;
        case 'works_on': return 115;
        case 'uses': return 130;
        case 'has_skill': return 105;
      }
    })
    .strength(0.7))
  .force('charge', d3.forceManyBody().strength(-360).distanceMax(600))
  .force('collide', d3.forceCollide<SimNode>().radius(d => getCollideRadius(d.type) + 12).iterations(2))
  .force('x', d3.forceX(0).strength(0.04))
  .force('y', d3.forceY(0).strength(0.04));
```

#### Visual Language by Node & Edge Type
| NodeType | SVG Geometry | Dimensions / Cue | Label Placement |
| :--- | :--- | :--- | :--- |
| `Organization` | Rounded `<rect>` (`rx=12`) | `140×48`, dark slate fill, subtle border | Centered bold white |
| `Office` | Rounded `<rect>` (`rx=10`) + country badge | `124×42`, teal accent | Centered |
| `Department` | Rounded `<rect>` (`rx=8`) | `120×38`, indigo fill | Centered |
| `Client` | Chamfered `<polygon>` or double-bordered `<rect>` | `124×40`, amber/gold accent | Centered |
| `Project` | Rounded `<rect>` (`rx=8`) *(if outgoing `subproject_of`, render `104×32` with `SUB` tag)* | `122×38`, emerald fill | Centered |
| `Person` | `<circle>` (`r=22`) | Soft blue/coral fill + 2-letter initials inside | Name below circle + subtle project-count pill |
| `Software` | Pill `<rect>` (`rx=16`) | `104×30`, purple tint | Centered |
| `Skill` | Tag pill / `<circle>` (`r=19`) | Rose / warm gray | Centered or below |

- **Edges:**
  - Define SVG `<defs><marker>` arrowheads per edge color.
  - Line styles: `belongs_to` (solid neutral), `works_on` (solid emerald), `subproject_of` (dashed emerald `stroke-dasharray="6,4"`), `uses` (dotted purple `stroke-dasharray="2,4"`), `has_skill` (soft rose solid, subtle arrow or none).
  - Compute start/end clipping offset so arrowheads land on the perimeter of circles/boxes rather than hiding behind the node center.

#### Local Pan, Zoom & Drag
- Attach `d3.zoom<SVGSVGElement, unknown>()` (`scaleExtent([0.15, 3.5])`) to the root `<svg>`, updating a single `<g class="viewport">` `transform` attribute.
- Attach `d3.drag()` to each node `<g>`:
  - On `start`: `event.sourceEvent.stopPropagation()` (prevents panning canvas while dragging node); if `!event.active`, `simulation.alphaTarget(0.25).restart()`; set `d.fx = d.x; d.fy = d.y`.
  - On `drag`: `d.fx = event.x; d.fy = event.y`.
  - On `end`: if `!event.active`, `simulation.alphaTarget(0)`; keep `fx`/`fy` only if the node is pinned, otherwise release `d.fx = null; d.fy = null`.
- Double-clicking a node (or clicking Pin in M3) toggles its local pin state (`fx = x, fy = y` vs `null`).

### Step 2.4 — Top Toolbar, Search, Filters & Neighborhood Focus
1. **Search Box (`SearchBox.tsx`):**
   - Filter `Object.values(nodesById)` client-side by substring match on `name` and `type` (prioritize prefix matches).
   - Selecting a result:
     - Ensures that node's `type` is enabled in `visibleTypes` (turns it back on if filtered out).
     - Sets `selectedNodeId` and computes target transform `d3.zoomIdentity.translate(width / 2 - node.x * k, height / 2 - node.y * k).scale(Math.max(currentK, 1.15))` with a smooth 450ms transition.
2. **Type Filter Chips (`FilterBar.tsx`):**
   - 8 compact color-coded chips showing node count per type (`Person (9)`, `Project (5)`, etc.) plus a quick *"All"* reset.
3. **1-Hop & 2-Hop Neighborhood Focus (`neighborhood.ts`):**
   - When `selectedNodeId` is set, run a tiny BFS up to `focusDepth` (`1` or `2`) over active edges.
   - Highlight nodes in the visited set (`opacity: 1`) and incident edges inside the focus subgraph; dim all other nodes (`opacity: 0.16`) and edges (`opacity: 0.08`) via CSS transitions.
   - Add a quick toggle pill (`1-hop` / `2-hop`) when a node is selected so Sofia (S3) can inspect *Client → Project → People* in one click.
4. **View Controls:**
   - **Fit All:** Compute bounding box of visible nodes (`minX..maxX, minY..maxY`), calculate zoom scale to fit with 64px padding, and smoothly transition.
   - **Edge Labels Toggle:** Show/hide small pill labels (`works on`, `uses`, etc.) at edge midpoints.
   - **Unpin All:** Clears all local `fx`/`fy` pins and gently reheats simulation.

---

## 3. Pitfalls & Guidance

- **60fps Performance Rule (Critical):** Do **not** store `(x, y)` coordinates in React state on every `d3-force` tick! React re-rendering hundreds of SVG elements 60 times per second causes jank. Let D3 update `transform="translate(x, y)"` on node `<g>` elements and `x1, y1, x2, y2` on edge `<line>`/`<path>` elements directly inside the `tick` handler via D3 selections, while React manages state transitions, toolbars, and floating menus.
- **`sessionStorage` for DevMock tabs:** Using `sessionStorage` instead of `localStorage` for the mock user token allows opening Tab 1 as *Maja*, Tab 2 as *Henrik*, and Tab 3 as *Sofia* on the same browser without them overwriting each other's credentials.
- **Fit-to-View edge cases:** Handle `0` nodes (center at `(0,0)`, scale `1`) and `1` node (`maxX === minX`) gracefully to avoid `Infinity` or `NaN` zoom transforms.

---

## 4. Verification Checklist & Exit Criteria

- [ ] Sign-in screen works in `DevMock` mode for Maja, Henrik, and Sofia (and MSAL Entra ID config compiles cleanly).
- [ ] All 8 node types render with distinct shapes/colors and readable labels; all 5 edge types render with distinct styles/arrowheads.
- [ ] Panning, zooming, dragging, and double-click local pinning run smoothly without layout jitter or console errors.
- [ ] Typing `"Blender"` or `"Norway"` in Search jumps and centers smoothly on the matching node.
- [ ] Toggling filter chips hides/shows node categories cleanly without leaving dangling edges.
- [ ] Selecting a node highlights its 1-hop neighborhood and expands cleanly to 2-hop when toggled.
