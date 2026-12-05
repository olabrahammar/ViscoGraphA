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

## Documentation

- [Documentation Index](./docs/README.md)
- [User Stories](./docs/user-stories.md)
- [Capabilities & Key Decisions](./docs/capabilities.md)
- [v1 MVP Specification](./docs/specification.md)
- [Implementation Roadmap](./docs/roadmap.md)
