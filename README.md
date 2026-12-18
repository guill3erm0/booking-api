# Booking API

**Two customers can see a free slot. Only one can book it.** This NestJS API uses a PostgreSQL exclusion constraint to prevent double bookings, even when two services start at different times.

[30-second video](docs/media/booking-race.mp4) · [Run locally](#run-locally) · [Swagger walkthrough](docs/local-guide.md#reproduce-a-booking-conflict-in-swagger) · [GitHub Actions](https://github.com/guill3erm0/booking-api/actions/workflows/database.yml)

![Ana requests a 45-minute portrait at 10:00 and Bruno a 30-minute session at 10:30. Bruno receives 201, Ana receives 409 and cancellation frees both starts.](docs/media/booking-race.gif)

The animation replays HTTP responses from a local run with fictional customers. Bruno won this round. The winner can change on the next run.

## Run locally

Use Node.js 24 or 26 and npm. Windows x64 uses portable PostgreSQL 18.7. On macOS or Linux, start Docker with Compose v2 first. Keep ports `55432` and `3000` free.

```sh
npm ci --ignore-scripts
npm run db:setup
npm start
```

Open [Swagger UI](http://127.0.0.1:3000/docs) or the [OpenAPI document](http://127.0.0.1:3000/docs-json). Setup generates local secrets in an ignored `.env`, applies the SQL migration and seeds two studios. In PowerShell, use `npm.cmd` if script execution is restricted.

**Replay the race without registering.** Run this in a second terminal with PostgreSQL running.

```sh
npm run demo
```

The [demo test](test/booking-race.integration.spec.ts) starts its own NestJS server and uses a temporary PostgreSQL database. It tries identical starts and a partial overlap. Each race must produce one `201 PENDING`, one `409 SLOT_TAKEN` and one saved appointment. Cancelling it restores both choices. Your local agenda stays intact.

Stop the API with Ctrl+C and PostgreSQL with `npm run db:stop`. On Windows, stop PostgreSQL before reinstalling dependencies. To resume, run `npm run db:start` and `npm start`.

## Why a unique start time would fail

Ana wants a portrait from **10:00 to 10:45**. Bruno wants a shorter session from **10:30 to 11:00**. A unique key on studio and start would accept both. The photographer would be booked twice for 15 minutes.

The [migration](prisma/migrations/20261217000100_initial_booking/migration.sql) protects the entire interval with a GiST exclusion constraint. The upper bound is exclusive, so a session ending at 10:45 leaves 10:45 free for the next one.

```sql
CONSTRAINT "appointments_no_overlap" EXCLUDE USING gist (
    business_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
) WHERE (status IN ('PENDING', 'CONFIRMED')) NOT DEFERRABLE
```

The [repository](src/appointments/appointment.repository.ts) inserts with `ON CONFLICT ON CONSTRAINT appointments_no_overlap DO NOTHING RETURNING`. A conflict returns no row, which the API maps to `409 SLOT_TAKEN`. A cancelled row stays in history and stops blocking the interval.

The [database tests](test/booking.integration.spec.ts) hold one transaction open and observe the second writer waiting through `pg_blocking_pids`. If the first transaction commits, the second loses. If it rolls back, the second can insert.

## Architecture

Strict TypeScript, NestJS and Prisma run in one application. Arrows between modules show dependencies.

```mermaid
flowchart TD
    App[AppModule] --> Auth[AuthModule]
    App --> Book[AppointmentsModule]
    App --> Free[AvailabilityModule]
    Auth --> Catalog[BusinessesModule]
    Book --> Free
    Auth --> DB[DatabaseModule]
    Catalog --> DB
    Book --> DB
    Free --> DB
    DB --> Prisma[Prisma]
    Prisma --> PG[(PostgreSQL 18)]
```

- **Authentication and isolation.** The [guard](src/auth/business-access.guard.ts) checks JWTs against current studio membership and role. Passwords use Argon2id. [Scoped queries](src/appointments/appointment-scope.ts) restrict customers to their own appointments. Composite foreign keys reject cross-studio references.
- **Calendar.** The [calendar rules](src/availability/calendar.ts) use the studio’s local dates, a 15-minute grid and a 30-day window. Responses use UTC instants. Availability is a snapshot, so the insert makes the final decision.
- **Status changes.** Only an admin can confirm. An owner or studio admin can cancel a future booking. A conditional update keeps cancellation final even if confirmation arrives concurrently.

## Verification

With PostgreSQL running, use `npm run check` for types, lint and formatting, `npm run build` to compile and `npm test` for the full suite. [CI](.github/workflows/database.yml) runs these checks on Linux with PostgreSQL 18.

The [local guide](docs/local-guide.md) covers all nine operations, test accounts, the data model, daylight saving boundaries and targeted test commands.

## Scope of v1

Luz and Norte each have one photographer and a read-only service catalog. Pending bookings do not expire automatically. Rescheduling, payments, reminders and public hosting are outside this local demo.

## AI-assisted development

I used Codex to turn the booking rules into tests, implement the NestJS modules and prepare the demo. To check the concurrency behavior, the suite exercises both transaction orders against PostgreSQL and verifies the stored rows alongside the HTTP responses.
