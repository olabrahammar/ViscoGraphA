# Milestone 0 — Workspace & Project Scaffolding

- **Goal:** Verify the local toolchain and establish a clean, reproducible repository layout for the C#/.NET backend, React/TypeScript frontend, and automated tests.
- **Prerequisites:** None (starting point).
- **Outputs:** Buildable `ViscoGraph.sln`, `src/ViscoGraph.Api`, `tests/ViscoGraph.Api.Tests`, `src/viscograph-web`, `.gitignore`, and root `README.md`.
- **Related Docs:** [Roadmap](../roadmap.md) · [v1 MVP Specification](../specification.md)

---

## 1. Target Repository Layout

```text
ViscoGraphAntigravity/
├── docs/
│   ├── README.md
│   ├── user-stories.md
│   ├── capabilities.md
│   ├── specification.md
│   ├── roadmap.md
│   └── milestones/
│       ├── milestone-0-scaffolding.md
│       ├── milestone-1-backend-core.md
│       ├── milestone-2-physics-canvas.md
│       ├── milestone-3-authoring-and-edit-mode.md
│       ├── milestone-4-realtime-and-launch.md
│       └── phase-2-post-mvp.md
├── src/
│   ├── ViscoGraph.Api/              # ASP.NET Core Web API + SignalR + EF Core
│   │   ├── ViscoGraph.Api.csproj
│   │   ├── Program.cs
│   │   ├── appsettings.json
│   │   ├── appsettings.Development.json
│   │   └── Properties/
│   │       └── launchSettings.json
│   └── viscograph-web/              # React + TypeScript + Vite frontend
│       ├── package.json
│       ├── tsconfig.json
│       ├── vite.config.ts
│       ├── .env.example
│       └── src/
├── tests/
│   └── ViscoGraph.Api.Tests/        # xUnit integration & unit tests
│       └── ViscoGraph.Api.Tests.csproj
├── ViscoGraph.sln
├── .gitignore
└── README.md
```

---

## 2. Step-by-Step Setup Guide

### Step 0.1 — Verify Local Environment
Run these checks in PowerShell before creating projects to make sure the required SDKs are installed and on `PATH`:

```powershell
dotnet --info
node --version      # Expect v20.x LTS or newer
npm --version
git --version
```

- **.NET SDK:** Target `.NET 9.0` (or `.NET 8.0 LTS` if `.NET 9` is not installed locally — keep `TargetFramework` consistent across `ViscoGraph.Api` and `ViscoGraph.Api.Tests`).
- **Node.js:** v20 LTS or v22 LTS recommended for Vite and `@microsoft/msal-browser`.

### Step 0.2 — Initialize Solution, Projects & Packages
Create the solution, backend Web API, xUnit test project, and Vite React+TypeScript frontend:

```powershell
# 1. Solution & .NET projects
dotnet new sln -n ViscoGraph
dotnet new webapi -n ViscoGraph.Api -o src/ViscoGraph.Api --use-controllers
dotnet new xunit -n ViscoGraph.Api.Tests -o tests/ViscoGraph.Api.Tests

dotnet sln ViscoGraph.sln add src/ViscoGraph.Api/ViscoGraph.Api.csproj
dotnet sln ViscoGraph.sln add tests/ViscoGraph.Api.Tests/ViscoGraph.Api.Tests.csproj
dotnet add tests/ViscoGraph.Api.Tests/ViscoGraph.Api.Tests.csproj reference src/ViscoGraph.Api/ViscoGraph.Api.csproj

# 2. Frontend Vite React + TypeScript scaffold
npm create vite@latest viscograph-web -- --template react-ts
Move-Item viscograph-web src/viscograph-web
```

#### Recommended NuGet Packages (`src/ViscoGraph.Api`)
- `Microsoft.EntityFrameworkCore.Sqlite` — zero-config local database
- `Npgsql.EntityFrameworkCore.PostgreSQL` — production PostgreSQL provider
- `Microsoft.EntityFrameworkCore.Design` — EF Core migration tooling (`dotnet ef`)
- `Microsoft.Identity.Web` — Microsoft Entra ID JWT validation
- `Swashbuckle.AspNetCore` — Swagger/OpenAPI UI in Development

#### Recommended NuGet Packages (`tests/ViscoGraph.Api.Tests`)
- `Microsoft.AspNetCore.Mvc.Testing` — `WebApplicationFactory<Program>` in-memory integration tests
- `Microsoft.EntityFrameworkCore.Sqlite` — isolated per-test SQLite DB (`DataSource=:memory:` or temp file)

#### Recommended npm Packages (`src/viscograph-web`)
- `d3` and `@types/d3` — `d3-force`, `d3-zoom`, `d3-drag`, `d3-selection`
- `@microsoft/signalr` — real-time hub client
- `@microsoft/msal-browser` — Microsoft Entra ID browser sign-in
- `lucide-react` — crisp toolbar, node-type, and context-menu icons
- `zustand` *(optional, or React Context + `useReducer`)* — lightweight state management

### Step 0.3 — Local Dev Ports, Vite Proxy & `.gitignore`
Configure the dev servers so the frontend and backend talk seamlessly on localhost without fighting CORS or WebSocket upgrades:

1. **Fix the backend dev port** in `src/ViscoGraph.Api/Properties/launchSettings.json`:
   - Set HTTP profile `applicationUrl` to `http://localhost:5180` (and HTTPS if needed, e.g. `https://localhost:7180;http://localhost:5180`).
2. **Proxy `/api` and `/hubs` in `src/viscograph-web/vite.config.ts`:**
   ```ts
   import { defineConfig } from 'vite';
   import react from '@vitejs/plugin-react';

   export default defineConfig({
     plugins: [react()],
     server: {
       port: 5173,
       proxy: {
         '/api': {
           target: 'http://localhost:5180',
           changeOrigin: true,
         },
         '/hubs': {
           target: 'http://localhost:5180',
           changeOrigin: true,
           ws: true, // Required for SignalR WebSockets
         },
       },
     },
   });
   ```
3. **Create `src/viscograph-web/.env.example`:**
   ```ini
   VITE_AUTH_MODE=DevMock
   VITE_ENTRA_CLIENT_ID=
   VITE_ENTRA_TENANT_ID=
   VITE_ENTRA_API_SCOPE=
   ```
4. **Create root `.gitignore`:**
   - Exclude `.NET` artifacts (`bin/`, `obj/`, `.vs/`, `*.user`)
   - Exclude Node artifacts (`node_modules/`, `dist/`, `.vite/`)
   - Exclude local secrets and SQLite databases (`.env`, `.env.local`, `*.db`, `*.db-shm`, `*.db-wal`, `appsettings.Local.json`)
5. **Create root `README.md`:**
   - Document the 2-terminal local startup commands (`dotnet run --project src/ViscoGraph.Api` and `npm --prefix src/viscograph-web run dev`) and link to `docs/README.md`.

---

## 3. Pitfalls & Guidance

- **SignalR WebSocket proxy:** If `ws: true` is missing in `vite.config.ts`, SignalR silently falls back to Long Polling or fails during negotiation. Always set `ws: true` on `/hubs`.
- **Single-origin dev ergonomics:** Routing `/api` and `/hubs` through Vite (`http://localhost:5173`) means the browser sees one origin during local development, avoiding mixed-content and third-party cookie issues. Keep backend CORS configured for `http://localhost:5173` anyway in case someone hits the API directly.
- **Public `Program` class for tests:** Add `public partial class Program { }` at the bottom of `Program.cs` (or configure `InternalsVisibleTo`) so `WebApplicationFactory<Program>` works out of the box in `ViscoGraph.Api.Tests`.

---

## 4. Verification Checklist & Exit Criteria

- [ ] `dotnet --info` and `node --version` confirmed.
- [ ] `dotnet build ViscoGraph.sln` exits with code `0` and zero errors.
- [ ] `dotnet test ViscoGraph.sln` runs and passes the baseline test project.
- [ ] `npm --prefix src/viscograph-web run build` (TypeScript + Vite build) succeeds with zero errors.
- [ ] `git status` confirms no `bin/`, `obj/`, `node_modules/`, or `*.db` files are tracked.
