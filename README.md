# Curated Index

A personal designer workbench and curated directory for design tools, GitHub skills and repositories, live Google Font pairings, click-to-copy color palettes, reusable UI component snippets, prompts, and reference notes.

## Key Capabilities

- **Curated Cards & Compact Table View**: Uniform card heights with an overlay reader for long prompts, notes, font specimens, palette swatches, and component code, plus a Notion-style table toggle.
- **GitHub Repos & Dual-Link Skills**: Standalone `repo` entries plus an optional top-right GitHub repository button on website/skill cards and a dedicated `Repos` filter.
- **Live Designer Previews**: Dynamic Google Fonts specimen cards, click-to-copy `#RRGGBB` swatch circles, and copyable UI snippets.
- **AI Magic Paste & Semantic Search**: Server-side `@google/genai` (`gemini-3.1-flash-lite`) auto-classification with bounded URL metadata fetching (`256 KB` cap, DNS IP pinning, max `3` redirects) and SQL-bounded semantic search backed by Cloud SQL caching and rate limiting.
- **Fail-Closed Curator Access**: Public visitors browse public entries (`is_public = true`); private entries and writes require a verified Firebase ID token on the unlinked `/login` view matching `ADMIN_UID` (primary) or verified `ADMIN_EMAIL`.

---

## Prerequisites

- **Node.js** `22+`
- **PostgreSQL** `15+` (or Google Cloud SQL for PostgreSQL)
- **Firebase project** with Firebase Authentication (**Google** sign-in provider enabled)
- **Gemini API key** (`GEMINI_API_KEY`)

---

## Required Configuration

### 1. Firebase Setup

1. **Web Client & Admin Project Config (`firebase-applet-config.json`)**:
   Ensure `firebase-applet-config.json` in the repository root contains your Firebase web app configuration (`projectId`, `appId`, `apiKey`, `authDomain`, `storageBucket`, `messagingSenderId`). Both the browser client and `firebase-admin` read `projectId` from this file.
2. **Enable Google Sign-In**:
   In the Firebase Console under **Authentication → Sign-in method**, enable **Google**.
3. **Authorized Domains**:
   Under **Authentication → Settings → Authorized domains**, add `localhost` and your deployed Cloud Run / custom domain.
4. **Server Credentials**:
   - **On Cloud Run**: Attach a service account with Firebase Admin token verification permissions (Application Default Credentials work automatically).
   - **Locally**: Export `GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json` (or authenticate via `gcloud auth application-default login`).
5. **Admin Identity (`ADMIN_UID` / `ADMIN_EMAIL`)**:
   - The server **fails closed** if neither `ADMIN_UID` nor `ADMIN_EMAIL` is set—public browsing stays online while all admin logins and mutations return `403`.
   - Set `ADMIN_UID` (recommended, immutable Firebase User ID) as your primary curator credential.
   - If you don't know your Firebase UID yet, temporarily visit `/login`, sign in with Google, and copy the UID shown in the denied helper box into `ADMIN_UID`.
   - When `ADMIN_UID` is unset, `ADMIN_EMAIL` is checked as a fallback and strictly requires Firebase `email_verified: true`.

### 2. Environment Variables (`.env`)

Copy `.env.example` to `.env` for local development (never commit `.env`):

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | Server | Gemini API key used for Magic Paste classification and semantic search. |
| `APP_URL` | Server | Public origin URL of the running app. |
| `ADMIN_UID` | Server | Primary Firebase UID authorized as curator (recommended). |
| `ADMIN_EMAIL` | Server | Verified fallback email when `ADMIN_UID` is unset. |
| `SQL_HOST` | Server | PostgreSQL host or Cloud SQL Unix socket path (e.g. `/cloudsql/<connection-name>`). |
| `SQL_DB_NAME` | Server | PostgreSQL database name. |
| `SQL_USER` | Server | Runtime database user used by the Express server. |
| `SQL_PASSWORD` | Server | Runtime database user password. |
| `SQL_ADMIN_USER` | CLI / Schema | Privileged database user required by `drizzle-kit` schema pushes. |
| `SQL_ADMIN_PASSWORD` | CLI / Schema | Password for `SQL_ADMIN_USER`. |
| `PORT` | Server | HTTP listening port (defaults to `3000`). |

---

## Database Initialization

The PostgreSQL schema defines four tables: `users`, `resources`, `search_rate_limits` (shared multi-instance rate limiting), and `ai_search_cache` (shared 60-second TTL semantic search cache).

1. Ensure `SQL_HOST`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, and `SQL_ADMIN_PASSWORD` are available in `.env` (or exported in your shell).
2. Push the Drizzle schema to PostgreSQL:

```bash
npm install
npx drizzle-kit push --config=src/db/drizzle.config.ts
```

---

## Development & Verification Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Starts Express + Vite middleware on `http://localhost:3000`. |
| `npm test` | Runs offline `tsx --test` checks for admin auth, private-resource visibility, and payload validation. |
| `npm run lint` | Runs `tsc --noEmit` across client, server, and test TypeScript files. |
| `npm run build` | Builds the production frontend bundle into `dist/`. |
| `npm start` | Starts the production Node.js server (`node server.ts`, Node 22 native type-stripping). |

---

## Automated Checks

`npm test` uses Node's built-in test runner via `tsx --test` with mocked token verification and in-memory HTTP stubs (no live database or network required):

- **Admin Authorization**: Verifies fail-closed behavior when `ADMIN_UID` and `ADMIN_EMAIL` are missing, `ADMIN_UID` precedence, `email_verified` enforcement on `ADMIN_EMAIL`, and `401`/`403` enforcement on protected routes.
- **Private-Resource Visibility**: Verifies `isPublic = false` entries never leak to anonymous or non-admin `GET /api/resources` or `POST /api/search` requests.
- **Payload Validation**: Verifies URL/GitHub `repoUrl` protocol checks, dual-link and standalone repo normalization, `#RRGGBB` palette parsing, Google Font family sanitization, component content rules, and canonical tag limits.

---

## Deployment (Google Cloud Run)

1. **Build & Start**:
   Cloud Run should build the frontend with `npm run build` and start the server with `npm start` (`NODE_ENV=production node server.ts`). The server binds to `0.0.0.0` on `process.env.PORT` (default `3000`).
2. **Cloud SQL Connection**:
   Attach your Cloud SQL PostgreSQL instance to the Cloud Run service and set `SQL_HOST` to `/cloudsql/<project>:<region>:<instance>`, along with `SQL_DB_NAME`, `SQL_USER`, and `SQL_PASSWORD`.
3. **Runtime Secrets**:
   Configure `GEMINI_API_KEY`, `ADMIN_UID` (or `ADMIN_EMAIL`), and `APP_URL` as Cloud Run environment variables/secrets.
4. **Post-Deploy Verification**:
   - Confirm `GET /api/health` returns `{"ok":true,...}`.
   - Add your Cloud Run service hostname to **Firebase Authentication → Authorized domains**.
   - Visit `/login` directly (intentionally unlinked from the header) to verify curator sign-in.
