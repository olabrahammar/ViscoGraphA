# ViscoGraph — User Stories

These three scenarios establish who uses ViscoGraph, why they open it, and what workflows the v1 MVP must support seamlessly across Visco's five country offices.

---

## Story 1 (S1): The New Employee — *"Finding my place across five countries"*

**Persona:** Maja, a newly hired 3D Designer in her first week at the Poland office. She knows her manager and two teammates, but has little sense of how the wider company is structured across the five countries.

**Scenario:**
1. Maja opens the app and signs in with her normal Visco credentials.
2. In the sidebar, she sees who else is currently online — including her team lead and several colleagues from other offices.
3. On the main canvas, the physics-driven graph settles into readable clusters of offices, departments, clients, projects, and people. She locates her **Department** and **Office** nodes and follows the connections outward to see which **Projects** her department contributes to, which **Clients** they serve, and what **Software** tools the team relies on.
4. She notices her own node isn't on the graph yet — or is missing her skills. She selects her department node, opens the floating context menu, and chooses **Add child node** to add herself (`is part of`), then switches to **Edit Mode** to connect herself to the **3D Designer** skill bubble, her first project (`works on`), and the design software she uses (`uses`).
5. Curious about an unfamiliar sub-project linked to her client, she notices its lead is online and asks a quick question in the open group chat.

**Goal:** Build a clear mental map of Visco in minutes instead of weeks, understand how her work connects to clients and other offices, and add herself to the living company map right away.

---

## Story 2 (S2): The Long-Term Employee — *"Seeing beyond my own office and division"*

**Persona:** Henrik, a senior developer who has worked for six years in one division at the Norway office. He knows his local team inside out, but rarely gets visibility into what the other four offices and other divisions are building or what tools they use.

**Scenario:**
1. Henrik's team is kicking off a technical sub-project that requires a software stack and testing expertise his local team hasn't used before. Before starting from scratch, he signs into the app to see if anyone else at Visco already has that experience.
2. Rather than browsing by office, he looks for the relevant **Software** node and **Skill** bubbles (e.g., *Tester*, *Developer*). Because related nodes pull toward each other in the physics layout, he immediately sees two colleagues in other countries connected to that software and working on a similar client project.
3. He clicks those colleagues' nodes to see which division, country office, and projects they belong to.
4. While he's there, he right-clicks on empty space to add a new **Software** node his team recently adopted, then enters **Edit Mode** to draw `uses` links from his project and teammates to it, keeping the shared knowledge graph accurate.
5. Spotting one of the foreign-office developers in the online users list, he drops a message in the group chat to connect and compare notes.

**Goal:** Break out of local/divisional silos, discover existing cross-country skills and tool expertise, and contribute updates back to the shared graph effortlessly.

---

## Story 3 (S3): The Project Manager — *"Mapping people, sub-projects, and dependencies"*

**Persona:** Sofia, a Project Manager preparing a new multi-phase delivery for an existing client. The work will span two departments and draw on developers, 3D designers, and testers across multiple offices.

**Scenario:**
1. Sofia signs in to get a bird's-eye view of the client's current footprint: existing **Projects**, their **Sub-projects**, and who currently `works on` them — quickly spotting people who are already pulled across too many projects.
2. She checks the **Skill** bubbles (*Developer*, *3D Designer*, *Tester*) alongside **Office** and **Department** connections to identify candidates who have the right mix of skills, software familiarity, and availability.
3. She selects the **Client** node and uses its floating context menu to create the new parent **Project** node, then uses the same menu on the project to add its **Sub-project** nodes (`is a sub-project of`).
4. She switches to **Edit Mode** to draw `works on` links from the proposed team members and `uses` links to the required software packages.
5. A department lead in another country is logged in at the same time; both see the graph update live and hash out a quick staffing adjustment in the group chat while looking at the same layout.

**Goal:** Plan and staff cross-office projects with full visibility into workload, skills, and project hierarchy, and collaboratively sketch out new project structures in real time.
