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

## Documentation

- [Documentation Index](./docs/README.md)
- [User Stories](./docs/user-stories.md)
- [Capabilities & Key Decisions](./docs/capabilities.md)
- [v1 MVP Specification](./docs/specification.md)
- [Implementation Roadmap](./docs/roadmap.md)
