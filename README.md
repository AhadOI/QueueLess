# QueueLess

**Skip the waiting. Not your turn.**

QueueLess is a full-stack, multi-tenant digital queue management platform built for hospitals, clinics, banks, colleges, government offices, diagnostic laboratories, and service centres. Customers join queues digitally (remotely or as walk-ins), track their live position and estimated waiting time without refreshing, and receive real-time in-app notifications when their turn approaches or is called. Staff operate assigned service counters from a fast desk view, administrators configure services, queues, counters, staff, and analytics, and waiting rooms display live progress on a privacy-safe public TV screen.

---

## Architecture Overview

```text
queueless/
├── frontend/               # React 19 + TypeScript + Vite + Tailwind CSS v4 + Socket.IO Client + Recharts
│   └── src/
│       ├── components/     # Reusable UI primitives, NotificationBell, ProtectedRoute
│       ├── context/        # AuthContext, ThemeContext (light/dark), ToastContext
│       ├── hooks/          # useLiveRoom (Socket.IO subscription + reconnect resync)
│       ├── layouts/        # Responsive AppLayout shell
│       ├── pages/          # Landing, Auth, Customer, Staff, Admin (Overview/Services/Queues/Counters/Staff/Analytics/Settings), Display
│       ├── services/       # Axios API client & Socket.IO singleton
│       ├── types/          # Shared TypeScript interfaces
│       └── utils/          # Time/ETA/status formatters
│
├── backend/                # Node.js + Express + TypeScript + Prisma ORM + PostgreSQL + Socket.IO
│   ├── prisma/
│   │   ├── schema.prisma   # Multi-tenant relational schema
│   │   ├── migrations/     # SQL migrations (including partial unique indexes & CHECK constraints)
│   │   └── seed.ts         # 4 demo organisations + realistic live & 14-day history
│   ├── src/
│   │   ├── config/         # Validated environment config, Prisma client, constants
│   │   ├── controllers/    # Thin HTTP handlers
│   │   ├── middleware/     # JWT/cookie auth, RBAC, Zod validation, CSRF origin guard, rate limiters, error handler
│   │   ├── routes/         # REST API router
│   │   ├── services/       # Queue engine, state machine, ETA model, access control, analytics, notifications, display
│   │   ├── sockets/        # Authenticated Socket.IO gateway & event emitter
│   │   ├── utils/          # Operating-day timezone helpers, structured errors, token formatting
│   │   └── validators/     # Zod schemas for every endpoint
│   └── tests/              # Vitest + Supertest unit, integration, concurrency, security & Socket.IO tests
│
├── docker-compose.yml      # Local PostgreSQL 16
├── .env.example            # Template environment variables (no secrets)
└── package.json            # Monorepo npm workspaces scripts
```

### Key Architectural Decisions

1. **Multi-tenant isolation (`Organisation` as tenant root)**
   - Every operational table (`services`, `queues`, `counters`, `tokens`, `queue_events`) references `organisation_id`.
   - Global user roles (`CUSTOMER`, `STAFF`, `ADMIN`) control coarse routing, while `OrganisationMember` + `CounterAssignment` enforce per-organisation and per-counter authorisation in `backend/src/services/access.service.ts`. An administrator of Metro Bank can never read or modify CityCare Clinic records.
2. **Concurrency-safe Queue Engine (`backend/src/services/queueEngine.service.ts`)**
   - **Unique token generation**: `joinQueue` runs inside a PostgreSQL transaction and locks the queue row (`SELECT id FROM queues WHERE id = $1 FOR UPDATE`) before reading `next_token_number` and checking `max_capacity`. Operating-day rollover resets the sequence per organisation timezone. A composite unique constraint `(queue_id, operating_day, sequence)` plus a partial unique index (`tokens_one_active_per_customer_per_queue`) act as database-level backstops.
   - **Simultaneous multi-counter `call-next`**: `callNext` locks the counter row (`FOR UPDATE`), verifies the counter is open and idle, then claims the oldest eligible waiting token using `SELECT ... FOR UPDATE SKIP LOCKED`. Two operators clicking **Call Next** at the exact same instant are guaranteed to receive *different* customers.
   - **Strict state machine (`backend/src/services/tokenStateMachine.ts`)**: Enforces `WAITING → CALLED → SERVING → COMPLETED` (plus `SKIPPED`, `CANCELLED`, `NO_SHOW`, and counter-close release `CALLED → WAITING`). Terminal tokens can never re-enter the queue or be served again.
3. **Derived Queue Positions & Multi-Counter ETA (`backend/src/services/eta.ts`)**
   - Positions are always derived from live `WAITING` token rows rather than stored as mutable counters, so they never drift.
   - Waiting-time estimation models open counters as parallel servers (accounting for partially elapsed service at busy counters and blending observed 7-day service times once ≥ 5 samples exist). With one idle counter it reduces to `peopleAhead × averageServiceTime`. The UI always labels wait times as estimates.
4. **Real-Time Socket.IO Architecture (`backend/src/sockets/`)**
   - Rooms are scoped by purpose: `user:<userId>` (private notifications & token status), `org:<orgId>` (active org members only, verified on subscribe), `queue:<queueId>` (public queue change signals), and `display:<orgId>` (public waiting-room TV screens).
   - Broadcast events are lightweight invalidation signals (or public token/counter announcements on `display:call`) — never private customer PII. Clients automatically re-subscribe and re-fetch latest state on reconnect.
5. **Extensible Notifications (`backend/src/services/notification.service.ts`)**
   - In-app notifications are persisted in PostgreSQL and pushed live over Socket.IO. The service uses a `NotificationChannelAdapter` list so email, SMS, WhatsApp, or push providers can be plugged in later without touching queue logic. (Email/SMS are intentionally not faked in the MVP.)
6. **Security & Privacy**
   - Passwords hashed with `bcryptjs` (12 rounds); password hashes are never returned by API presenters.
   - Sessions use `httpOnly`, `SameSite` cookies (plus `Bearer` header support for API clients/tests) backed by a per-user `tokenVersion` column, enabling instant session revocation when a staff member is deactivated or changes their password.
   - State-changing requests are protected by a CSRF origin guard, Helmet headers, CORS allow-listing, Zod input validation, and tiered rate limiting (`authLimiter`, `joinLimiter`, `apiLimiter`).
   - The public display endpoint (`GET /api/display/:slug`) returns only token numbers, counter names, queue statuses, and organisation announcements — never customer names, emails, or phone numbers.

---

## Prerequisites

- **Node.js** 20+ (tested on Node 22) and **npm** 10+
- **PostgreSQL** 15+ (or **Docker** to run PostgreSQL locally via `docker-compose.yml`)

---

## Quick Start (Local Development)

### 1. Clone and install dependencies

```bash
git clone <your-repo-url> queueless
cd queueless
npm install
```

### 2. Configure environment variables

Copy `.env.example` into `backend/.env` and update any values if needed:

```bash
cp .env.example backend/.env
```

Key variables in `backend/.env`:

| Variable | Description | Default / Example |
|---|---|---|
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `PORT` | Backend API & Socket.IO port | `4000` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://queueless:queueless@localhost:5432/queueless?schema=public` |
| `JWT_SECRET` | Random secret (≥ 32 chars) | Generate via `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES_IN` | JWT session lifetime | `12h` |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:5173` |
| `COOKIE_SECURE` | Set `true` in HTTPS production | `false` |
| `COOKIE_SAMESITE` | `lax` (same-site/proxied) or `none` (cross-site HTTPS) | `lax` |

Optional `frontend/.env`:

| Variable | Description |
|---|---|
| `VITE_API_URL` | Backend base URL in cross-origin production deployments (leave empty in local dev to use Vite's `/api` & `/socket.io` proxy) |

### 3. Start PostgreSQL, run migrations, and seed demo data

```bash
# Start PostgreSQL 16 via Docker (skip if using your own local Postgres)
npm run db:up

# Apply Prisma migrations and generate client
npm run db:migrate

# Seed the 4 demo organisations, accounts, live queues and 14-day analytics history
npm run db:seed
```

### 4. Run the full-stack app

```bash
npm run dev
```

- **Frontend**: http://localhost:5173
- **Backend API**: http://localhost:4000/api/health
- **Example Public TV Display**: http://localhost:5173/display/citycare-clinic

---

## Demo Accounts (Development / Testing Only)

All seeded accounts share the development password: **`DemoPassword123!`**

| Role | Organisation | Name | Email |
|---|---|---|---|
| **Customer** | — | Arjun Nair | `arjun@demo.queueless.app` |
| **Customer** | — | Meera Krishnan | `meera@demo.queueless.app` |
| **Customer** | — | Rahul Verma | `rahul@demo.queueless.app` |
| **Staff** | CityCare Clinic (Room 1 — General) | Dr. Rohan Sharma | `dr.sharma@citycare.demo` |
| **Staff** | CityCare Clinic (Room 2 / Dental) | Dr. Neha Patel | `dr.patel@citycare.demo` |
| **Staff** | CityCare Clinic (Pharmacy Desk) | Anil Deshmukh | `pharmacy@citycare.demo` |
| **Admin** | CityCare Clinic | Dr. Kavita Iyer | `admin@citycare.demo` |
| **Admin** | Metro Bank | Vikram Malhotra | `admin@metrobank.demo` |
| **Staff** | Metro Bank | Sunita Joshi | `teller1@metrobank.demo` |
| **Admin** | Central College Administration | Prof. Deepa Kulkarni | `admin@centralcollege.demo` |
| **Admin** | QuickServe Service Centre | Farhan Siddiqui | `admin@quickserve.demo` |

> **Warning:** Never seed or use these demo credentials in a production environment.

---

## Build & Testing

### Production build

```bash
npm run build
```

### Automated tests (Vitest + Supertest + PostgreSQL + Socket.IO)

Create a dedicated `queueless_test` database once (configured in `backend/.env.test`), then run:

```bash
npm test
```

The test suite verifies:
- Unit tests for the token state machine and multi-counter waiting-time estimator
- Authentication (registration, login, logout, invalid credentials, protected routes, no password hash leaks)
- Role-based access control & cross-organisation tenant isolation
- Full queue lifecycle (open/pause/resume/close, join, duplicate join rejection, call-next, recall, start serving, complete, skip & re-call, cancel, counter-close release)
- Concurrency safety (15 simultaneous joins produce 15 unique tokens; simultaneous multi-counter `call-next` claims distinct tokens)
- Real-time Socket.IO event delivery (`queue:updated`, `notification:new`, `display:call`) and room authorisation
- Real database analytics and instant JWT revocation on staff deactivation

---

## REST API Reference

All responses follow a consistent envelope:
- Success: `{ "success": true, "data": ... }`
- Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... } }`

### Authentication
- `POST /api/auth/register` — Register a customer account
- `POST /api/auth/register-organisation` — Register an organisation + its first admin account
- `POST /api/auth/login` — Sign in (sets `httpOnly` cookie and returns JWT)
- `POST /api/auth/logout` — Sign out (pass `{ "everywhere": true }` to revoke all devices)
- `GET /api/auth/session` — Quiet session check (`{ user: profile | null }`)
- `GET /api/auth/me` — Authenticated user profile, memberships & visit stats
- `PUT /api/auth/me` — Update profile name/phone
- `POST /api/auth/change-password` — Change password & invalidate other sessions

### Organisations & Public Display
- `GET /api/organisations` — Public discovery list (`?search=&type=&city=`)
- `GET /api/organisations/:id` — Public organisation detail (UUID or slug) with live service/queue summaries
- `POST /api/organisations` — Create organisation (authenticated)
- `PUT /api/organisations/:id` — Update profile, operating hours, policies, TV announcement (Org Admin)
- `DELETE /api/organisations/:id` — Soft-deactivate organisation (Org Admin)
- `GET /api/organisations/:id/services` — List services
- `GET /api/organisations/:id/tokens` — Monitor organisation tokens (`?scope=active|today|all&search=`, Org Admin)
- `GET /api/display/:slug` — Public waiting-room display payload (no auth, zero PII)

### Services
- `POST /api/services` — Create service (Org Admin)
- `PUT /api/services/:id` — Update service (Org Admin)
- `DELETE /api/services/:id` — Delete unused service or deactivate while preserving history (Org Admin)

### Queues
- `GET /api/queues` — Public or org-scoped queue summaries (`?organisationId=`)
- `GET /api/queues/:id` — Public queue summary
- `POST /api/queues` / `PUT /api/queues/:id` / `DELETE /api/queues/:id` — Manage queues (Org Admin)
- `POST /api/queues/:id/open` | `pause` | `resume` | `close` — Queue lifecycle transitions (Org Admin)
- `POST /api/queues/:id/join` — Customer joins queue (`{ joiningType: "REMOTE" | "WALK_IN" }`)
- `POST /api/queues/:id/walk-in` — Staff registers walk-in customer (`{ guestName, guestPhone? }`)
- `GET /api/queues/:id/tokens` — Active/today/all tokens for a queue (Assigned Staff / Org Admin)

### Tokens
- `GET /api/tokens/mine` — Current customer's active tokens and visit history
- `GET /api/tokens/:id` — Live token details, position, ETA, and now-serving counters
- `GET /api/tokens/:id/position` — Lightweight position & ETA payload
- `POST /api/tokens/:id/call` — Call specific waiting/skipped token to `{ counterId }` (Staff / Admin)
- `POST /api/tokens/:id/recall` | `start` | `complete` | `skip` | `no-show` — Token lifecycle actions (Staff / Admin)
- `POST /api/tokens/:id/cancel` — Cancel token (owning Customer if permitted, or Staff / Admin)

### Counters, Staff, Analytics & Notifications
- `GET /api/counters/mine` — Counters assigned to the signed-in operator
- `GET /api/counters?organisationId=` | `POST /api/counters` | `PUT /api/counters/:id`
- `POST /api/counters/:id/open` | `close` | `call-next`
- `GET /api/staff?organisationId=` | `POST /api/staff` | `PUT /api/staff/:id` | `DELETE /api/staff/:id` | `GET /api/staff/:id/activity`
- `GET /api/analytics/overview?organisationId=&days=30`
- `GET /api/analytics/queues?organisationId=&days=30`
- `GET /api/analytics/counters?organisationId=&days=30`
- `GET /api/notifications` | `POST /api/notifications/:id/read` | `POST /api/notifications/read-all`

---

## Deployment Guide

QueueLess is structured for straightforward cloud deployment:

1. **PostgreSQL (Neon or Supabase)**
   - Create a PostgreSQL database and copy its pooled/direct connection string into `DATABASE_URL`.
2. **Backend (Render or Railway)**
   - Root directory: `backend` (or repo root with `-w backend`)
   - Build command: `npm ci && npm run build -w backend`
   - Start command: `npx prisma migrate deploy --schema=backend/prisma/schema.prisma && npm run start -w backend`
   - Health check path: `/api/health`
   - Environment variables: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET` (strong random 48+ byte hex), `CORS_ORIGINS=https://your-frontend.vercel.app`, `COOKIE_SECURE=true`, `COOKIE_SAMESITE=none` (when frontend and backend are on different domains).
3. **Frontend (Vercel)**
   - Root directory: `frontend`
   - Build command: `npm run build`
   - Output directory: `dist`
   - Environment variable: `VITE_API_URL=https://your-backend.onrender.com`
   - Add a `vercel.json` rewrite (`/(.*) → /index.html`) so client-side React Router routes reload cleanly.

---

## Roadmap (Extensible Beyond MVP)

The database schema, notification adapter interface, and REST/WebSocket layers are designed so these features can be added cleanly later:
- Email, SMS, WhatsApp, and Web Push notification channel adapters
- QR-code check-in links per organisation/queue
- Scheduled appointments alongside walk-in/remote queues
- Customer feedback & service ratings
- Multi-language localisation & location-based discovery
