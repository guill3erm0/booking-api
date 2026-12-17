# Booking API

One photographer, two customers and overlapping requests. PostgreSQL keeps one active booking, even when both customers saw the slot as available.

**Current milestone** · The calendar, database, fixture loader and concurrent writes are runnable. The HTTP API, Swagger and the demo video are planned for later milestones.

## Check availability without a database

After `npm ci --ignore-scripts`, run `npm run test:unit`. The [availability module](src/availability) is pure TypeScript. It takes the current instant, business, service and weekly hours as inputs. It uses Temporal for local dates and IANA time zones.

| File                                                | Focused check                                | Expected behavior                                                                |
| --------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------- |
| [interval.ts](src/availability/interval.ts)         | `npm run test:unit -- -t overlaps`           | Back-to-back appointments are allowed.                                           |
| [calendar.ts](src/availability/calendar.ts)         | `npm run test:unit -- -t "booking day"`      | Today and the next 29 local dates are in scope. Each slot fits inside one shift. |
| [availability.ts](src/availability/availability.ts) | `npm run test:unit -- -t listAvailability`   | Active appointments block all services in the same business.                     |
| [booking-slot.ts](src/availability/booking-slot.ts) | `npm run test:unit -- -t resolveBookingSlot` | A requested start must match a future candidate. The service determines the end. |

For example, Luz offers 26 possible starts for a 30-minute session on an empty Monday. A portrait from 10:00 to 10:45 removes the 09:45, 10:00, 10:15 and 10:30 starts. This leaves 22 options, including 09:30 and 10:45.

1. Call `buildBookingDay(context, date)` with the requested local date and a single snapshot of `now`. The returned `bounds` span local midnight to the next local midnight.
2. Load appointments for that business once, using `startsAt < bounds.endsAt` and `endsAt > bounds.startsAt`. Pass the rows to `listAvailability(day, appointments)` for ordered UTC slots without customer details.
3. Before writing, call `resolveBookingSlot(context, startsAt)` with a fresh clock snapshot and an explicit offset or `Z`. It reuses the same calendar. The database still makes the final occupancy decision.

## Run from a fresh clone

Use Node.js 24 or 26 and npm. Windows x64 uses portable PostgreSQL 18.7. On macOS and Linux, start Docker with Compose v2 first. Port 55432 on localhost must be free.

```sh
npm ci --ignore-scripts
npm run db:setup
npm test
```

In Windows PowerShell, use `npm.cmd` if your execution policy blocks `npm.ps1`. The first run downloads Prisma's engine. The setup command creates a private local `.env`, starts PostgreSQL, generates the client, deploys the migration and loads the two fictional studios. No manual credentials are needed.

Run `npm run db:stop` to stop the server. On Windows, stop it before reinstalling dependencies because PostgreSQL runs from `node_modules`. Use `npm run db:start` to reopen the same database. Keep the untracked `.env` and database storage together.

## Check each step

| Step        | Files                                                                                                                   | Run                                           | Expected result                                  |
| ----------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------ |
| Tooling     | `tsconfig.json`, `eslint.config.mjs`, `.prettierrc.json`                                                                | `npm run check` after generation              | Types, lint and formatting pass                  |
| Data model  | [Prisma schema](prisma/schema.prisma), [SQL migration](prisma/migrations/20261217000100_initial_booking/migration.sql)  | `npm run db:validate` and `npm run db:status` | Schema valid and migration applied               |
| Seed        | [Studio data](prisma/data/studios.ts), [loader](prisma/seed-studios.ts), [DTO](src/businesses/dto/business-seed.dto.ts) | Run `npm run db:seed` twice                   | Same counts, credentials and history             |
| Integrity   | [PostgreSQL tests](test/booking.integration.spec.ts)                                                                    | `npm test`                                    | Cross-business writes and invalid intervals fail |
| Concurrency | [Repository](src/appointments/appointment.repository.ts), [test helper](test/race.ts)                                   | `npm test -- -t "blocked writer"`             | One winner after commit and one after rollback   |

`npm test` creates an isolated database with a random name on the local server. It applies the committed migration and drops only that database when finished. The local role needs permission to create databases.

## Example data

| Studio | Monday to Friday in Europe/Madrid | Services                                           |
| ------ | --------------------------------- | -------------------------------------------------- |
| Luz    | 09:00–13:00 and 16:00–19:00       | Retrato (45 min), Sesión rápida (30 min)           |
| Norte  | 09:00–14:00                       | Retrato familiar (60 min), Foto de perfil (30 min) |

Each studio has separate accounts for `admin@example.test`, `ana@example.test` and `bruno@example.test`. The loader uses the generated `SEED_PASSWORD` for new accounts, with a separate Argon2id hash per account. Repeat runs preserve existing rows. The initial agenda is empty. The service catalog is read-only and pending appointments have no automatic expiration.

## Why the insert is safe

```mermaid
erDiagram
  BUSINESSES ||--o{ USERS : has
  BUSINESSES ||--o{ SERVICES : offers
  BUSINESSES ||--o{ WEEKLY_HOURS : opens
  BUSINESSES ||--o{ APPOINTMENTS : schedules
  USERS ||--o{ APPOINTMENTS : books
  SERVICES ||--o{ APPOINTMENTS : defines
```

Composite foreign keys pair the business with the customer and the service. They prevent references to other studios. Authorization of reads and writes belongs to the future HTTP layer.

The migration adds `btree_gist` and the immediate `appointments_no_overlap` exclusion constraint. It compares the business and the full interval for pending and confirmed appointments. The half-open interval lets a 10:45 appointment follow a 10:00–10:45 portrait. Cancelling releases the slot while preserving history.

The repository names the constraint in `ON CONFLICT ... DO NOTHING RETURNING`. A conflicting insert returns no row. Other database errors propagate. The integration tests query `pg_blocking_pids` on two real connections before allowing the first transaction to commit or roll back.

Keep the SQL migration under version control. Use `prisma migrate deploy` to reproduce the custom constraints. Schema-only synchronization would omit part of the design.

## AI-assisted development

Codex helped translate the project specification into the calendar rules, Prisma model, migration, seed and tests. The availability tests were written before the implementation and use explicit clocks. The concurrency checks run against real PostgreSQL and can be repeated locally.
