# ViscoGraph — Capabilities & Key Decisions

This document translates the three user stories (**S1** New Employee, **S2** Long-Term Employee, **S3** Project Manager) into concrete product capabilities and records the confirmed design decisions.

---

## 1. Required Capabilities

### 1.1 Authentication & User Presence
- **Visco credential sign-in** *(S1, S2, S3)*: Users authenticate with their normal Visco Microsoft 365 / Entra ID credentials so there are no separate passwords to manage.
- **Online users list** *(S1, S2, S3)*: Compact presence panel showing who is currently signed in and viewing the graph (display name, initials/avatar, and optionally office).
- **"Find myself" / user-node link** *(S1)*: Optionally associates the signed-in user with their `Person` node (or helps them add themselves if missing).

### 1.2 Knowledge Graph Data Model
- **Distinct entity (node) types** *(S1, S2, S3)* — visually differentiated by shape (bubbles vs. boxes), color, and icon:
  - **Organization**
  - **Office (Country)** — Visco's 5 country offices
  - **Department / Division**
  - **Client**
  - **Project** (and **Sub-project**, modeled via `subproject_of` relationships and subtle sub-node styling)
  - **Person**
  - **Software / Tool**
  - **Skill** (e.g., Developer, 3D Designer, Tester, Project Manager)
- **Lightweight node details** *(S1, S2, S3)*: Name/title, type, optional short description, and audit metadata (`CreatedBy`, `CreatedAt`, `UpdatedAt`).
- **Typed connections (edges)** *(S1, S2, S3)* — visually distinct by line style, color, and directional arrow:
  - `belongs_to` (`is part of / belongs to`) — Person → Department/Office, Department → Office/Org, Project → Client
  - `works_on` (`works on`) — Person → Project / Sub-project
  - `subproject_of` (`is a sub-project of`) — Project → Project
  - `uses` (`uses`) — Person / Project / Department → Software
  - `has_skill` (`has skill`) — Person → Skill
- **Smart connection suggestions** *(S1, S2, S3)*: Automatically suggests valid/most-likely relationship types based on the source and target node types.

### 1.3 Physics Visualization & Exploration
- **Force-directed physics layout** *(S1, S2, S3)*: Node repulsion, link spring attraction, label collision avoidance, and smooth settling.
- **Canvas navigation** *(S1, S2, S3)*: Smooth pan, zoom, drag nodes locally, local pin/unpin, and fit-to-view reset.
- **Neighborhood focus / highlighting** *(S1, S2, S3)*: Selecting a node highlights its 1-hop (and expandable 2-hop, e.g., *Client → Project → People*) neighborhood while dimming unrelated nodes.
- **Search & jump-to-node** *(S1, S2, S3)*: Quick search bar to find any person, office, client, project, software, or skill and pan/zoom straight to it.
- **Type filters** *(S2, S3)*: Quick filter chips to show/hide node categories (e.g., isolating `Skills + Software + People + Offices` or hiding `Software`).
- **Visual density / load cues** *(S3)*: Connection count cues (e.g., showing at a glance how many active projects a person is linked to).

### 1.4 Interactive Editing (Open to All Users)
- **Node selection & floating context menu** *(S1, S3)*: Clicking a node opens a floating menu anchored near the node with:
  - **Add child node** (pre-wires the appropriate child type and edge)
  - **Edit details**
  - **Expand focus (2-hop)**
  - **Delete node**
- **Right-click on empty canvas** *(S2, S3)*: Context menu to **Add independent node** of any type spawned at the clicked coordinates.
- **Explicit Explore vs. Edit Mode** *(S1, S2, S3)*:
  - Clear mode toggle with an unmistakable visual indicator so users don't accidentally draw links while dragging nodes.
  - In **Edit Mode**, drag from source node to target node (rubber-band line) to create a typed connection, or click an existing edge to change its type or delete it.

### 1.5 Real-Time Collaboration & Group Chat
- **Live graph synchronization** *(S3)*: Node and edge additions, edits, and deletions broadcast immediately to all connected users.
- **Small open group chat** *(S1, S2, S3)*: Lightweight, collapsible chat panel for quick cross-office questions and live coordination.

### 1.6 Backend Persistence & Open-Editing Safeguards
- **Database backend** *(S1, S2, S3)*: Persistent storage for nodes, edges, user records, and recent chat messages.
- **Safe open editing** *(S1, S2, S3)*:
  - Confirmation prompt showing affected link count before deleting a connected node.
  - Soft deletes (`IsDeleted`) and audit timestamps so mistakes remain recoverable.

---

## 2. Key Confirmed Decisions

| Decision Area | Confirmed Choice | Rationale |
| :--- | :--- | :--- |
| **Authentication** | **Microsoft 365 / Entra ID** (+ local Dev Mock login) | Matches existing Visco credentials; Dev Mock enables local multi-user testing before Azure app registration. |
| **Physics Layout** | **Independent per-user simulation** | Graph data (nodes/edges) syncs live, while pan, zoom, drag, and physics positions stay local so one user never disrupts another's view. |
| **Tech Stack** | **C# / ASP.NET Core + SignalR + EF Core** (SQLite dev / PostgreSQL prod) + **React / TypeScript (Vite) + `d3-force`** | Plays to team C#/.NET strengths, gives first-class Entra ID & SignalR support, and provides full control over SVG bubbles/boxes and custom interactions. |
| **Delivery Scope** | **Start with v1 MVP** | Ship the core interactive knowledge graph, auth, live sync, and chat first; defer `@node` mentions, audit UI, and Entra directory sync to Phase 2. |
