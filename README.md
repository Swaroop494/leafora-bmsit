# Leafora

### A field-ready tree inventory and campus biodiversity platform

Leafora helps campus communities build a living record of their trees. Capture field observations, review health-screening results, explore tree records spatially, and estimate the ecosystem services provided by the campus canopy.

> **Project status:** Leafora is a working full-stack prototype: a TanStack Start frontend backed by a FastAPI + PostGIS API with USN-based student accounts, shared tree records and photo uploads. A vision model identifies ten campus species and screens leaves for disease; it has not been validated on BMSIT&M's own trees or by an arborist. See [Current capabilities and limitations](#current-capabilities-and-limitations) before using its results for operational decisions.

**Built for:** campus sustainability teams, facilities and grounds staff, student researchers, and community tree stewards.

---

## Contents

- [Why Leafora](#why-leafora)
- [What you can do](#what-you-can-do)
- [How it works](#how-it-works)
- [Architecture](#architecture)
- [Data model](#data-model)
- [Technology](#technology)
- [Get started](#get-started)
- [Available commands](#available-commands)
- [Project structure](#project-structure)
- [Configuration](#configuration)
- [Testing and quality checks](#testing-and-quality-checks)
- [Production-readiness checklist](#production-readiness-checklist)
- [Current capabilities and limitations](#current-capabilities-and-limitations)
- [Contributing](#contributing)
- [License](#license)

## Why Leafora

Trees provide shade, cooling, carbon storage, habitat, and other benefits, but those assets are difficult to manage without consistent records. Leafora brings tree observations and campus-level views together in one web experience:

- **Record:** create a tree entry with photographs, measurements, symptoms, location, and field notes.
- **Review:** see a per-tree health timeline, screening summary, and suggested follow-up.
- **Explore:** filter campus records by health category and inspect hazard, cooling, or biodiversity views.
- **Estimate:** calculate illustrative carbon and ecosystem-benefit metrics from tree measurements.
- **Engage:** support stewardship activities, QR identity tags, phenology observations, and multilingual field use.

## What you can do

| Area | Capabilities |
| --- | --- |
| **Guided capture** | Add leaf, bark, crown, and optional flower/fruit photos; record girth, height, symptoms, zone, GPS, notes, and a voice note. |
| **Tree identification** | A BioCLIP-based model reads the leaf photo, returns the three likeliest campus species, and says when the tree is none of them. |
| **Health screening** | Review organ-level scores, a 0–100 summary, health category, leaf-disease probability from the model, care suggestions, and a heatmap of what the model relied on. |
| **Tree number receipt** | Every logged tree gets a permanent number (`LF-0001`…) from the server, shown on an animated receipt that feeds out of a printer. The bottom of the slip tears off as a QR tag to print or download (PNG) and fix to the tree. Rescans print one too, and it can be reprinted from the tree's page. |
| **Tree records** | Browse a tree's measurements, scan history, health changes, QR identity, adoption status, and stewardship log. |
| **Campus inventory** | Explore health, hazard, cooling, and biodiversity layers; filter by health category; export CSV or GeoJSON. |
| **Ecosystem estimates** | Explore estimated biomass, carbon, CO₂ equivalent, oxygen, canopy, rainwater, cooling, and air-quality metrics. |
| **Community tools** | Try the native-planting advisor, phenology calendar, QR tag generator, adoption, and stewardship workflows. |
| **Field accessibility** | Use language selection, device geolocation where available, and browser-based voice recording. |

### Application routes

| Route | Access | Purpose |
| --- | --- | --- |
| `/` | Public | Product introduction and capture/map entry points |
| `/method` | Public | Methodology, model concepts, and project approach |
| `/roadmap` | Public | Feature showcase and future directions |
| `/login` | Public | Students sign in with USN + date of birth + ID card number (see [Student sign-in](#student-sign-in)); staff/admins use a password |
| `/register` | Public | Redirects to `/login`: the first student sign-in creates the account |
| `/dashboard` | Authenticated | The student's trees, adoptions, scans, care log, and trees that need a visit |
| `/capture` | Authenticated | Guided field capture and screening |
| `/map` | Authenticated | Live Leaflet satellite/OSM campus map, layers, filters, and exports |
| `/trees/:id` | Authenticated | Individual tree record, scan timeline, and stewardship |
| `/admin/campus` | Admin only | Leaflet-Geoman campus geometry editor (boundary, buildings, zones) |

### Student sign-in

Students type their USN, pick their date of birth (Day / Month / Year) and enter their college ID card number. The first sign-in creates the account (`POST /auth/student-login`). **The date of birth and ID card number are recorded but not yet verified, and the USN format isn't enforced on this form, so any non-blank USN (up to 16 characters), any real date and any ID number are accepted.** Wire them to the college's records (or enable `REQUIRE_ROSTER`) before relying on them. Admin accounts can't use this route; they sign in with a password through "Staff or admin? Sign in with a password".

### Student USN format

Accounts are keyed by the student's University Seat Number. Staff sign-in and `POST /auth/register` enforce the format below; student sign-in currently doesn't. The rule lives in `src/lib/usn.ts` (frontend) and `server/app/usn.py` (API); both are tested against the same table of cases.

| Part | Accepted values | Example |
| --- | --- | --- |
| College code | `1BY`, `1TD`, `1TE` | `1BY` |
| Admission year | `24`, `25`, `26` | `24` |
| Branch | `CS`/`CSE`, `IS`/`ISE`, `EC`/`ECE`, `EE`/`EEE`, `ET`/`ETE`/`TE`, `ME`/`MECH`, `CV`/`CIV`, `AI`/`AIML`, `AD`, `CB`/`CSBS`, `CD`, `CI`, `CY`, `IC` | `CS` |
| Roll number | three digits `001`–`999`, or four digits `1000`–`1200` | `308` |

Input is case-insensitive and spaces are ignored, so `1by24 ece1200` is stored as `1BY24ECE1200`. To add or remove a branch, edit both files and their tests.

## How it works

### Field capture flow

The capture screen guides a user through required photos and measurements, then saves a tree record through the API. GPS uses the browser's location API when the device reports a location within the configured campus bounds; otherwise the current demo supplies an approximate simulated campus coordinate.

```mermaid
flowchart TD
    A["Open Capture"] --> B["Add required photos<br/>leaf, bark, whole tree"]
    B --> C["Enter girth, height,<br/>symptoms and field notes"]
    C --> D["Get device GPS<br/>or demo campus coordinate"]
    D --> E{"Required inputs<br/>valid?"}
    E -- "No" --> B
    E -- "Yes" --> F["Model reads the leaf on the API;<br/>bark and crown scored by colour"]
    F --> G["Review candidates, score,<br/>care guidance and estimates"]
    G --> H["Save tree and scan to PostGIS<br/>and issue its tree number"]
    H --> I["Print the receipt, then<br/>open the tree record"]
    I --> J["Monitor, rescan,<br/>or log stewardship"]
```

### Screening and scoring concept

The current health-screening implementation turns the leaf model's disease probability, bark and crown colour, and selected symptoms into organ scores, applies a weighted score, assigns a category, and creates care guidance. The weights and category bands below describe the implemented scoring rule; they are not evidence of clinical or arboricultural validation.

```mermaid
flowchart LR
    A["Field symptoms"] --> B["Leaf score<br/>35%"]
    A --> C["Trunk score<br/>30%"]
    A --> D["Crown score<br/>25%"]
    A --> E["Site score<br/>10%"]
    B --> F["Weighted score<br/>0–100"]
    C --> F
    D --> F
    E --> F
    F --> G{"Category"}
    G --> H["Healthy<br/>80–100"]
    G --> I["Watch<br/>60–79"]
    G --> J["Stressed<br/>40–59"]
    G --> K["Critical<br/>0–39"]
    F --> L["Care suggestions<br/>and review flags"]
```

### Recognition model

`POST /ml/analyze` runs the [BioCLIP](https://huggingface.co/imageomics/bioclip) image encoder (MIT, int8 ONNX) on the CPU, followed by two small classifiers trained for this project:

| Tested on photos the model never trained on | Result |
| --- | --- |
| Field photos, right species first (670 photos, split by photographer) | 78% |
| Field photos, right species in the top three | 92% |
| Field photos of other trees correctly left unnamed | 84% |
| One picked leaf: Honge, first / top three (34 photos) | 74% / 97% |
| One picked leaf: Jamun, first / top three (32 photos) | 94% / 100% |
| One picked leaf of another plant correctly left unnamed | 55% |
| Diseased leaves caught (each plant unseen in training) | 83% |
| Healthy leaves cleared | 96% |

African Tulip is the weakest species (50% right first time). Full results: `server/app/ml/metrics.json`.

- **Heatmaps** come from hiding 25 patches of the photo in turn and measuring how much the answer weakens.
- **Weights:** the encoder (89 MB) is downloaded at a pinned revision and checksum while the Docker image builds. The classifiers are in `server/app/ml/heads.npz`.
- **If the model is missing,** the endpoint returns 503 and the user can choose the species by hand. It never invents a result.
- **Training data:** CC0 and CC BY iNaturalist photos, and Mendeley Data [hb74ynkjcn](https://doi.org/10.17632/hb74ynkjcn) (CC BY 4.0).

To retrain, run this from `server/` with `scikit-learn` installed:

```bash
python -m app.ml.encoder models/encoder.onnx
python -m training.fetch_species_photos training/data
python -m training.fetch_leaf_health training/data
python -m training.train_heads training/data models/encoder.onnx
```

### Ecosystem estimates

Tree dimensions and catalog wood-density values feed the app's allometric and derived-benefit calculations. Results are estimates and depend on assumptions in the implementation; they should not be represented as verified measurements, audited carbon credits, or financial valuations.

## Architecture

Leafora is a TypeScript React application using TanStack Start and file-based TanStack Router routes. The user interface and current domain calculations run in the browser. Persistence, auth and spatial queries live in a separate FastAPI service (`server/`) on PostgreSQL + PostGIS; in development Vite proxies `/api/*` to it so session cookies stay same-origin.

```mermaid
flowchart TB
    U["Campus user<br/>desktop or mobile browser"] --> UI

    subgraph APP["Leafora web application"]
        UI["React UI<br/>TanStack Router routes"]
        C["Reusable components<br/>capture, map, modals, charts"]
        D["Domain modules<br/>tree catalog, screening,<br/>carbon, biodiversity, phenology"]
        S["Browser storage<br/>localStorage + update event"]
        B["Browser capabilities<br/>geolocation, file input,<br/>MediaRecorder, downloads"]
        UI --> C
        UI --> D
        UI --> S
        UI --> B
        C --> D
    end

    UI --> SSR["TanStack Start<br/>server rendering / request entry"]
    SSR --> HOST["Deployment host"]
    S -. "per-browser data;<br/>not shared or synchronized" .-> UI
```

### Architectural boundaries

- **Routes:** `src/routes/` defines pages using TanStack Router's file-based routing.
- **Shared UI:** `src/components/` contains product components and the `ui/` component library.
- **Domain logic:** `src/lib/` contains tree types and catalog data, health scoring rules, the recognition client, and ecosystem calculations.
- **Client persistence:** tree inventory and related browser features use local storage; records do not synchronize between people or devices.
- **Server runtime:** `src/server.ts` wraps the TanStack Start server entry; route guards verify the session against the API during SSR.
- **Recognition model:** `server/app/ml/` runs inference; `server/training/` rebuilds the classifiers.
- **API:** `server/app/routers/` holds `ml` (leaf analysis), `auth` (USN accounts, JWT cookies, rate limits), `trees` (records, scans, photos, adoption, care log), `me` (the dashboard's activity feed) and `campus` (GeoJSON features, admin editing). Schema changes go through Alembic migrations in `server/alembic/versions/`.

## Data model

The main record is a **Tree**, with one or more **Scans** and optional stewardship information. The following diagram summarizes the central domain relationships; it is not a database schema.

```mermaid
classDiagram
    class Tree {
        +string id
        +string species
        +number lat
        +number lng
        +string zone
        +Scan[] scans
        +string adoptedBy
        +StewardshipEntry[] stewardshipLog
    }
    class Scan {
        +string id
        +string date
        +number girthCm
        +number heightM
        +SymptomKey[] symptoms
        +number score
        +HealthCategory category
        +PhotoKey[] photos
        +string notes
    }
    class StewardshipEntry {
        +string id
        +string date
        +string stewardName
        +string actionType
        +string notes
    }
    Tree "1" o-- "1..*" Scan : has history
    Tree "1" o-- "0..*" StewardshipEntry : records care
```

## Technology

- **Runtime and language:** React 19, TypeScript, Node.js-compatible tooling
- **Application framework:** TanStack Start, TanStack Router, Vite
- **Styling:** Tailwind CSS v4
- **UI primitives:** Radix UI and locally composed components
- **Data and charts:** browser storage, Recharts, TanStack Query
- **Testing and linting:** Vitest, Testing Library, ESLint
- **Browser APIs:** Geolocation, MediaRecorder, file input, Blob downloads, and localStorage

## Get started

### Requirements

- Node.js **20.19+** or **22.12+** and `pnpm` (or `npm`)
- Docker Desktop / Docker Engine with `docker compose`

### Quick setup (7 commands)

```bash
cp .env.example .env
pnpm install
pnpm campus:fetch
docker compose up -d --build
docker compose exec api sh -c "alembic upgrade head && python -m scripts.bootstrap_admin && python -m scripts.seed"
pnpm dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`). Vite proxies `/api/*` directly to the FastAPI backend (`API_PROXY_TARGET`, default `http://localhost:8010`), keeping auth cookies same-origin in development.

### Campus map data & attribution

`pnpm campus:fetch` runs `scripts/fetch-campus.mjs`, which geocodes BMS Institute of Technology and Management (Avalahalli, Yelahanka, Bengaluru 560064) via Nominatim and queries Overpass once to build `public/data/campus.geojson`.

- Map data attribution: **© OpenStreetMap contributors (ODbL)**
- Satellite base layer: **Esri World Imagery**
- Missing buildings or boundary edits can be drawn at `/admin/campus` (admin role required) and saved to PostGIS `campus_features` (`source=manual`), or restored at any time with **Reset to OSM data**.

### Phone testing over HTTPS (Camera & GPS)

Mobile browsers (iOS Safari and Android Chrome) block **Camera** (`getUserMedia`), **GPS** (`navigator.geolocation`), and **`Secure` auth cookies** on plain HTTP LAN IP addresses because they require a **secure context (HTTPS)**.

**Option A — Built-in local HTTPS dev server (`@vitejs/plugin-basic-ssl`):**

```bash
pnpm dev:https
```

1. Ensure your phone and computer are on the same Wi-Fi network.
2. Open the `https://<your-lan-ip>:5173` URL printed by Vite on your phone and accept the local development certificate warning.

**Option B — Public HTTPS tunnel (no certificate warning on iOS/Android):**

```bash
# Using Cloudflare Tunnel (no account required):
cloudflared tunnel --url http://localhost:5173

# Or using ngrok:
ngrok http 5173
```

Open the generated `https://...` tunnel URL on your phone. Because Vite proxies `/api/*` on the same origin, authentication cookies, camera capture, and GPS all work over HTTPS without CORS issues.

### Production build and preview

```bash
pnpm build
pnpm preview
```

The production build is generated by Vite and TanStack Start. Configure the deployment platform to support the resulting TanStack Start server/runtime output; a static-file host alone may not provide the server-rendering behavior.

## Available commands

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the local Vite development server (with `/api` proxy) |
| `pnpm dev:https` | Start the HTTPS LAN dev server for phone camera/GPS testing |
| `pnpm campus:fetch` | Fetch BMSIT&M OpenStreetMap campus GeoJSON into `public/data/campus.geojson` |
| `pnpm build` | Create the production build |
| `pnpm build:dev` | Build using Vite's development mode |
| `pnpm preview` | Preview a production build locally |
| `pnpm typecheck` | Run TypeScript strict type-checking (`tsc --noEmit`) |
| `pnpm lint` | Run ESLint across the project |
| `pnpm format` | Format project files with Prettier |
| `pnpm test` | Run the Vitest suite once |
| `pnpm test:watch` | Run Vitest in watch mode |
| `docker compose exec api pytest` | Run FastAPI backend auth, role, and campus tests |

## Project structure

```text
.
├── public/                 # Public static assets
├── src/
│   ├── components/         # Product components and UI primitives
│   ├── hooks/              # Shared React hooks
│   ├── lib/                # Domain logic, catalog, and browser data layer
│   ├── routes/             # TanStack file-based routes
│   ├── routeTree.gen.ts    # Generated route tree; do not edit manually
│   ├── router.tsx          # Router and per-request QueryClient setup
│   ├── server.ts           # TanStack Start request wrapper
│   ├── start.ts            # Start server configuration
│   └── styles.css          # Global styles and design tokens
├── package.json            # Scripts and dependencies
├── pnpm-lock.yaml          # pnpm dependency lockfile
├── vite.config.ts          # Vite and TanStack Start configuration
├── vitest.config.ts        # Test configuration
└── tsconfig.json           # TypeScript configuration
```

## Configuration

Copy `.env.example` to `.env`. It configures PostgreSQL/PostGIS, JWT signing (`JWT_SECRET`—generate a real one outside local development), cookie security, optional roster enforcement (`REQUIRE_ROSTER`), the demo student and first admin accounts, and the dev proxy target. No third-party API keys are required. Never commit `.env`.

## Testing and quality checks

Run the available checks before submitting a change:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
docker compose exec api pytest
```

Prettier accepts either line ending (`endOfLine: auto`), so a Windows checkout with `core.autocrlf=true` lints cleanly.

## Production-readiness checklist

Leafora is not yet a multi-user commercial service. Before deploying it for real campus operations or offering it commercially, plan and implement the requirements appropriate to your deployment:

- **Backend and persistence:** replace browser-only storage with an authenticated API and durable database, including backups, migrations, access control, and synchronization.
- **Identity and authorization:** USN accounts with student and admin roles exist; connect them to the college's identity provider or turn on `REQUIRE_ROSTER` with an imported student roster before real use.
- **Model validation:** evaluate species and leaf-health accuracy on photos of BMSIT&M's own trees, and add species as the inventory grows.
- **Human review and safety:** make arborist validation and escalation workflows explicit; do not treat automated screening as diagnosis or a hazard clearance.
- **Privacy and consent:** define policies for location, photographs, voice recordings, retention, access, and deletion; obtain consent where required.
- **Reliable field capture:** implement and test offline queues, upload retry, duplicate handling, and conflict resolution if offline operation is required.
- **Security and operations:** configure HTTPS, secure sessions, input validation, monitoring, error reporting, rate limits, and incident response.
- **Accessibility and localization:** verify keyboard and screen-reader access, contrast, responsive behavior, and translation coverage.
- **Scientific validation:** document sources, units, assumptions, calibration, uncertainty, and independent validation for ecological and carbon estimates.
- **Legal and commercial review:** confirm ownership, data and dataset rights, privacy obligations, and the project's license before redistribution or paid use.

## Current capabilities and limitations

The interface includes ambitious AI and field-work workflows, but the implementation in this repository has important boundaries:

- **Recognition covers ten species.** Other trees should come back as "not one of these", and the user can type the species. See [Recognition model](#recognition-model) for measured accuracy.
- **Leaf health is healthy-or-diseased.** The model was trained on leaves photographed against a plain background. The named condition (leaf spot, chlorosis…) is a suggestion from leaf colour, not a diagnosis.
- **Bark and crown use colour rules,** not a trained model.
- **Quick rescans have no photo,** so they score only the signs you tick.
- **Saving needs the API.** Trees, scans, adoptions and care logs are stored in PostGIS through the FastAPI backend. The browser keeps a read cache for faster loads; when the API is unreachable, saves fail with a visible error instead of being kept locally.
- **Photos are stored on the API server's disk** (`MEDIA_ROOT`), not in object storage. Voice notes stay in the browser and are not uploaded.
- **Phenology observations and language choice are browser-local.**
- **Offline/PWA synchronization is not implemented.** The roadmap presents offline sync as a future/demo capability; there is no configured service worker and sync backend in this project.
- **Location fallback is simulated.** When device GPS is unavailable or outside the configured campus bounds, capture uses an approximate random coordinate within those bounds.
- **Map and metrics are illustrative.** Campus bounds, sample tree locations, hazard/cooling/biodiversity indicators, and ecosystem estimates require field verification and domain validation.
- **Care guidance is not professional advice.** Treatment decisions—especially chemical use, structural risk, pruning, and emergency response—must be reviewed by qualified professionals and follow local regulations.

## Contributing

Contributions are welcome. For a focused change:

1. Fork the repository and create a feature branch.
2. Keep changes scoped and follow the existing TypeScript and component conventions.
3. Add or update focused tests for behavior you change.
4. Run `pnpm lint`, `pnpm test`, and `pnpm build`.
5. Open a pull request describing the user impact, implementation, and any known limitations.

Do not commit credentials, private field data, or images without appropriate rights and consent. For model, dataset, or ecological-calculation changes, include sources and explain validation assumptions.

## License

No `LICENSE` file is currently present in this repository. Do not assume that the project is MIT-licensed or that commercial redistribution is permitted. Confirm the applicable license and third-party asset/model/data rights with the project maintainers before reuse.
