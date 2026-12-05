# ViscoGraph

**ViscoGraph** is a multi-user, real-time web application that visualizes Visco as an interactive, physics-simulated company knowledge graph across our five country offices, departments, clients, projects, sub-projects, people, software tools, and skills.

## Tech Stack (Planned v1 MVP)

- **Backend & Real-Time:** C# / ASP.NET Core, SignalR, EF Core (SQLite for local dev, PostgreSQL for production)
- **Authentication:** Microsoft 365 / Entra ID (`Microsoft.Identity.Web` + `@azure/msal-browser`) with a local Dev Mock mode
- **Frontend & Graph:** React, TypeScript, Vite, and D3 (`d3-force`, `d3-zoom`, `d3-drag`)

## Getting Started (Local Development)

### Prerequisites
- [.NET 10 SDK](https://dotnet.microsoft.com/)
- [Node.js 20+](https://nodejs.org/) (with `npm`)

### Run Locally
Start the backend and frontend in two separate terminals:

1. **Backend API (`http://localhost:5180`):**
   ```powershell
   dotnet run --project src/ViscoGraph.Api
   ```

2. **Frontend Dev Server (`http://localhost:5173`, proxying `/api` and `/hubs`):**
   ```powershell
   npm --prefix src/viscograph-web run dev
   ```

### Build & Test
```powershell
dotnet build ViscoGraph.sln
dotnet test ViscoGraph.sln
npm --prefix src/viscograph-web run build
```

## Production Deployment (Entra ID & PostgreSQL)

### 1. Azure Entra ID App Registration
1. **Register the API app (`ViscoGraph API`):**
   - Expose an API scope (for example `api://<api-client-id>/Graph.Access`).
2. **Register the SPA app (`ViscoGraph Web`):**
   - Add Single-Page Application redirect URIs (for example `https://viscograph.example.com/`).
   - Grant delegated API permission to `ViscoGraph API` (`Graph.Access`).
3. **Configure the Backend (`ViscoGraph.Api`):**
   - Set `Auth:Mode` to `"EntraId"`.
   - Set `AzureAd:TenantId`, `AzureAd:ClientId`, and `AzureAd:Audience` (e.g. `api://<api-client-id>` or `<api-client-id>` matching your exposed token audience).
   ```json
   {
     "Auth": { "Mode": "EntraId" },
     "AzureAd": {
       "Instance": "https://login.microsoftonline.com/",
       "TenantId": "<your-entra-tenant-id>",
       "ClientId": "<api-client-id>",
       "Audience": "api://<api-client-id>"
     }
   }
   ```
4. **Configure the Frontend (`src/viscograph-web/.env.production`):**
   ```env
   VITE_AUTH_MODE=EntraId
   VITE_ENTRA_TENANT_ID=<your-entra-tenant-id>
   VITE_ENTRA_CLIENT_ID=<spa-client-id>
   VITE_ENTRA_API_SCOPE=api://<api-client-id>/Graph.Access
   ```

### 2. PostgreSQL Database
Configure `ViscoGraph.Api` to use PostgreSQL via `Database:Provider` and `ConnectionStrings:DefaultConnection` (via `appsettings.Production.json` or environment variables):
```json
{
  "Database": {
    "Provider": "Postgres"
  },
  "ConnectionStrings": {
    "DefaultConnection": "Host=<pg-host>;Port=5432;Database=viscograph;Username=<pg-user>;Password=<pg-password>;SSL Mode=Require"
  }
}
```
A single ASP.NET Core instance supports hundreds of concurrent SignalR users using the in-memory `PresenceTracker`. If scaling horizontally across multiple backend instances, enable Azure SignalR Service (or a Redis backplane) and move presence tracking to a shared store.

## Phase 2 Capabilities

- **Clickable `@node` Mentions:** Type `@` in group chat to tag graph nodes (`@[Name](node:<guid>)`) and click rendered pills to focus and highlight them on the canvas.
- **Activity Feed & Undo/Redo:** Append-only `AuditEvents` log streamed live to the sidebar Activity tab, paired with personal `Ctrl+Z` / `Ctrl+Y` undo/redo for node and edge mutations.
- **Workload & Allocation Cues:** Visual project-load badges on `Person` nodes (`works_on` counts) with quick filtering to spot capacity and available skills.
- **Saved Views & Filter Presets:** Built-in quick views (*All Visco*, *People & Skills*, *Clients & Projects*, *Software Stack*) and user-saved filter presets.
- **Shortest-Path Finder & Export:** Highlight the shortest relationship path between any two nodes and export the full graph or filtered subgraph as JSON or CSV.
- **Entra ID / Microsoft Graph Directory Sync:** Optional background worker synchronizing `Office`, `Department`, `Person`, and `belongs_to` org structure while preserving all manually curated project, client, skill, and software links.

## Docker Compose Quickstart

Run PostgreSQL 17, the ASP.NET Core API, and the Nginx-hosted web app together:

```powershell
docker compose up --build
```

Then open `http://localhost:8080`. Pass Entra ID, PostgreSQL, and Directory Sync settings via environment variables (or a `.env` file alongside `docker-compose.yml`), such as `POSTGRES_PASSWORD`, `ENTRA_TENANT_ID`, `ENTRA_API_CLIENT_ID`, `ENTRA_AUDIENCE`, `VITE_AUTH_MODE`, `VITE_ENTRA_CLIENT_ID`, and `VITE_ENTRA_API_SCOPE`.

## Directory Sync Configuration

Enable scheduled read-only Microsoft Graph synchronization (`User.Read.All` application permission) in `appsettings.json` or via environment variables (`DirectorySync__*`):

```json
{
  "DirectorySync": {
    "Enabled": true,
    "IntervalMinutes": 60,
    "TenantId": "<your-entra-tenant-id>",
    "ClientId": "<sync-app-client-id>",
    "ClientSecret": "<sync-app-client-secret>",
    "RootOrganizationName": "Visco"
  }
}
```

Directory sync only creates/updates `Organization`, `Office`, `Department`, `Person`, and `belongs_to` edges (plus linking `AppUser.LinkedPersonNodeId`), and never modifies or deletes `Client`, `Project`, `Skill`, `Software`, `works_on`, `uses`, `has_skill`, or `subproject_of` data.

## Documentation

- [Documentation Index](./docs/README.md)
- [User Stories](./docs/user-stories.md)
- [Capabilities & Key Decisions](./docs/capabilities.md)
- [v1 MVP Specification](./docs/specification.md)
- [Implementation Roadmap](./docs/roadmap.md)
