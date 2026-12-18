# Local walkthrough and verification

Follow the [three startup commands](../README.md#run-locally) first. Leave the API running while using Swagger and keep PostgreSQL running for the integration tests. To replay two races without registering or copying a token, run `npm run demo` in a second terminal. The test server listens on its own port.

## Example data

| Studio | Monday to Friday in Europe/Madrid | Services                                           |
| ------ | --------------------------------- | -------------------------------------------------- |
| Luz    | 09:00–13:00 and 16:00–19:00       | Retrato (45 min), Sesión rápida (30 min)           |
| Norte  | 09:00–14:00                       | Retrato familiar (60 min), Foto de perfil (30 min) |

Each studio has separate accounts for `admin@example.test`, `ana@example.test` and `bruno@example.test`. The loader uses the generated `SEED_PASSWORD` for new accounts, with a separate Argon2id hash per account. Repeat runs preserve existing rows. The initial agenda is empty. The service catalog is read-only and pending appointments have no automatic expiration.

## Reproduce a booking conflict in Swagger

Open [local Swagger UI](http://127.0.0.1:3000/docs). The examples use Luz, a 45-minute portrait and the next Monday in Madrid at server startup. All studio routes below start with `/v1/businesses/{slug}`.

1. Run `GET /v1/businesses`, then `GET /services` for `luz`. Use the portrait's `id` and the suggested date in `GET /availability`. Copy a free `startsAt`. A closed day returns an empty `slots` array.
2. Register a fictional customer using `POST /auth/register` and log in with the same credentials at `POST /auth/login`. Alternatively, log in as `ana@example.test` using `SEED_PASSWORD` from your local `.env`. Paste just the `accessToken` into **Authorize**.
3. Execute `POST /appointments` with only `serviceId` and the copied `startsAt`. For a free start, the first request returns `201` with status `PENDING`. Send it again to see `409 SLOT_TAKEN`. Refresh availability to check that the start has disappeared.
4. Open `GET /appointments/me` to see your booking. For the studio agenda, log in as `admin@example.test` in the same studio, replace the token in **Authorize** and run `GET /appointments?date=YYYY-MM-DD` for the chosen day.
5. Copy the appointment `id`. With the admin token, run `PATCH /appointments/{id}/status` with `{"status":"CONFIRMED"}`. The slot stays occupied.
6. With the owner's or admin's token, send `{"status":"CANCELLED"}` to the same route. Check availability again. A customer can book the released start with a new ID. Confirming the original ID now returns `409 INVALID_TRANSITION`.

Manual bookings persist in the local database. To race two different customers without changing local data, run `npm run demo`. Both identical starts and partial overlaps must produce one `201`, one `409` and one database row.

## Booking endpoints

The public directory at `GET /v1/businesses` lists each studio’s slug, name and time zone.

| Route under `/v1/businesses/{slug}`             | Access         | Contract                                                                                                     |
| ----------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /services`                                 | Public         | Service ID, name and duration in minutes                                                                     |
| `GET /availability?serviceId=…&date=YYYY-MM-DD` | Public         | Studio date, time zone and free UTC intervals across the shared calendar                                     |
| `POST /appointments`                            | Customer       | `serviceId` and `startsAt` with `Z` or an explicit offset. The server derives owner, end and initial status. |
| `GET /appointments/me`                          | Customer       | Own history, including cancellations, ordered by start and ID                                                |
| `GET /appointments?date=YYYY-MM-DD`             | Admin          | All starts on that local day, including historical dates, statuses and customer IDs                          |
| `PATCH /appointments/{id}/status`               | Owner or admin | Send only `status`. Returns the updated appointment with `200`.                                              |

Availability and creation use the same 30 local dates. The [booking service](../src/appointments/appointments.service.ts) validates the requested start against the calendar before inserting. The database resolves occupancy even if another customer took the slot after the availability check.

## Appointment status and concurrent changes

Only future appointments can change. Cancellation preserves the row in both history and the studio agenda.

| From                     | To          | Allowed caller        | Slot     |
| ------------------------ | ----------- | --------------------- | -------- |
| `PENDING`                | `CONFIRMED` | Studio admin          | Occupied |
| `PENDING` or `CONFIRMED` | `CANCELLED` | Owner or studio admin | Released |

The [repository](../src/appointments/appointment.repository.ts) uses one conditional update. It matches the appointment ID, studio, owner for customer requests, allowed source states and a start strictly after the clock reading. The ID is unique, so at most one row can change. If nothing changes, the [service](../src/appointments/appointments.service.ts) looks up the ID within the same access scope. A hidden or missing appointment returns `404`. A visible appointment with an impossible transition returns `409 INVALID_TRANSITION`, including an attempt to restore `PENDING`. An unknown status returns `400`. A customer trying to confirm receives `403`.

When two writers compete, [PostgreSQL rechecks the update condition after waiting for the first writer](https://www.postgresql.org/docs/18/transaction-iso.html#XACT-READ-COMMITTED). If confirmation commits first, cancellation still applies and both requests return `200`. If cancellation commits first, confirmation returns `409`. Both orders leave the row `CANCELLED`.

## Authentication

NestJS listens on `http://127.0.0.1:3000` by default. Set `PORT` to use another local port and adjust the example URLs accordingly.

| Endpoint                                   | JSON body           | Success                                             |
| ------------------------------------------ | ------------------- | --------------------------------------------------- |
| `POST /v1/businesses/{slug}/auth/register` | `email`, `password` | `201` with `id` and normalized `email`              |
| `POST /v1/businesses/{slug}/auth/login`    | `email`, `password` | `200` with `accessToken` and `expiresIn` in seconds |

Use `luz` or `norte` as the business slug. Registration accepts passwords of 15 to 128 characters and always creates a customer. Each business has its own email namespace. A duplicate within one business returns `409 EMAIL_IN_USE`. Unknown accounts and incorrect passwords produce the same `401 UNAUTHORIZED` response.

Try this in a second PowerShell terminal. It creates a fictional customer and displays the expiry without printing the token.

```powershell
$base = 'http://127.0.0.1:3000/v1/businesses/luz/auth'
$body = @{
  email = "demo-$([guid]::NewGuid())@example.test"
  password = [guid]::NewGuid().ToString()
} | ConvertTo-Json
Invoke-RestMethod -Uri "$base/register" -Method Post -Body $body -ContentType 'application/json'
$login = Invoke-RestMethod -Uri "$base/login" -Method Post -Body $body -ContentType 'application/json'
$login.expiresIn
```

The [global guard](../src/auth/business-access.guard.ts) requires a signed Bearer token by default. It checks expiry, issuer, audience, current account and role. A role change invalidates prior tokens. Access to another business returns `404` before role checks. A role mismatch within the same business returns `403`. The [appointment filter](../src/appointments/appointment-scope.ts) restricts reads and writes to the authenticated business and, for customers, the owner.

The [authorization probes](../test/access-probe.controller.ts) exist exclusively inside the HTTP tests. Run these checks with PostgreSQL running. The tests use a separate database and independent signing key.

| Command                              | Focus                                                          |
| ------------------------------------ | -------------------------------------------------------------- |
| `npm run test:unit -- -t Argon2id`   | Salt and password verification                                 |
| `npm test -- -t registration`        | Input validation, concurrent registration and email uniqueness |
| `npm test -- -t login`               | Credentials, token claims, signature and lifetime              |
| `npm test -- -t authorization`       | Authentication, roles and business boundaries                  |
| `npm test -- -t "appointment scope"` | Owner isolation for reads and updates                          |

## Verify the booking routes

For a single command that prints the outcome, run `npm run demo`. Each run uses a temporary PostgreSQL database and a fixed Monday in Madrid. The [race test](../test/booking-race.integration.spec.ts) calls the real NestJS endpoints. It checks the availability of both starts before and after the writes, verifies one pending row, cancels as its owner and checks that both starts are available again. Either customer can win.

| Files                                                                                                                          | Command                                                 | Expected result                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [Businesses](../src/businesses) and [catalog tests](../test/catalog.integration.spec.ts)                                       | `npm test -- -t "public catalog"`                       | Each studio exposes only its own services.                                      |
| [Availability service](../src/availability/availability.service.ts) and [HTTP tests](../test/availability.integration.spec.ts) | `npm test -- -t "public availability"`                  | A 10:00 portrait removes four starts for the shorter service.                   |
| [Creation](../test/appointments.integration.spec.ts) and [two-client races](../test/booking-race.integration.spec.ts)          | `npm test -- -t "create appointment\|concurrent POSTs"` | Calendar errors, ownership checks and the 201/409 races pass.                   |
| [Listing queries](../src/appointments/appointments.service.ts) and [local day boundaries](../src/availability/calendar.ts)     | `npm test -- -t "appointment lists"`                    | Owners stay isolated and the admin agenda handles 23-hour and 25-hour dates.    |
| [Swagger setup](../src/openapi/swagger.ts) and [contract tests](../test/swagger.integration.spec.ts)                           | `npm test -- -t Swagger`                                | Local assets, parameters, Bearer requirements and response schemas are present. |

### Check confirmation and cancellation

| Files                                                                                                                                                                                     | Command                               | Expected result                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------- |
| [Database tests](../test/booking.integration.spec.ts) and [lock observer](../test/race.ts)                                                                                                | `npm test -- -t "status update"`      | Two PostgreSQL sessions exercise both write orders and the final row stays cancelled. |
| [Status controller](../src/appointments/appointments.controller.ts), [DTO](../src/appointments/dto/change-status.dto.ts) and [HTTP tests](../test/appointment-status.integration.spec.ts) | `npm test -- -t "appointment status"` | Permissions, the start boundary and input validation hold.                            |
| [Concurrent requests](../test/appointment-status.integration.spec.ts)                                                                                                                     | `npm test -- -t "concurrent PATCH"`   | Only one duplicate change succeeds. Confirmation cannot undo a cancellation.          |
| [End-to-end flow](../test/booking-flow.integration.spec.ts)                                                                                                                               | `npm test -- -t "booking lifecycle"`  | A second customer can book the released time and both histories stay separate.        |

## Check availability without a database

After `npm ci --ignore-scripts`, run `npm run test:unit`. The [calendar rules](../src/availability/calendar.ts) are pure TypeScript. They take the current instant, business, service and weekly hours as inputs. They use Temporal for local dates and IANA time zones.

| File                                                   | Focused check                                | Expected behavior                                                                |
| ------------------------------------------------------ | -------------------------------------------- | -------------------------------------------------------------------------------- |
| [interval.ts](../src/availability/interval.ts)         | `npm run test:unit -- -t overlaps`           | Back-to-back appointments are allowed.                                           |
| [calendar.ts](../src/availability/calendar.ts)         | `npm run test:unit -- -t "booking day"`      | Today and the next 29 local dates are in scope. Each slot fits inside one shift. |
| [availability.ts](../src/availability/availability.ts) | `npm run test:unit -- -t listAvailability`   | Active appointments block all services in the same business.                     |
| [booking-slot.ts](../src/availability/booking-slot.ts) | `npm run test:unit -- -t resolveBookingSlot` | A requested start must match a future candidate. The service determines the end. |

For example, Luz offers 26 possible starts for a 30-minute session on an empty Monday. A portrait from 10:00 to 10:45 removes the 09:45, 10:00, 10:15 and 10:30 starts. This leaves 22 options, including 09:30 and 10:45.

1. Call `buildBookingDay(context, date)` with the requested local date and a single snapshot of `now`. The returned `bounds` span local midnight to the next local midnight.
2. Load appointments for that business once, using `startsAt < bounds.endsAt` and `endsAt > bounds.startsAt`. Pass the rows to `listAvailability(day, appointments)` for ordered UTC slots without customer details.
3. Before writing, call `resolveBookingSlot(context, startsAt)` with a fresh clock snapshot and an explicit offset or `Z`. It reuses the same calendar. The database still makes the final occupancy decision.

## Check the database and build

| Step        | Files                                                                                                                            | Run                                           | Expected result                                  |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------ |
| Tooling     | `tsconfig.json`, `eslint.config.mjs`, `.prettierrc.json`                                                                         | `npm run check` after generation              | Types, lint and formatting pass                  |
| Data model  | [Prisma schema](../prisma/schema.prisma), [SQL migration](../prisma/migrations/20261217000100_initial_booking/migration.sql)     | `npm run db:validate` and `npm run db:status` | Schema valid and migration applied               |
| Seed        | [Studio data](../prisma/data/studios.ts), [loader](../prisma/seed-studios.ts), [DTO](../src/businesses/dto/business-seed.dto.ts) | Run `npm run db:seed` twice                   | Same counts, credentials and history             |
| Integrity   | [PostgreSQL tests](../test/booking.integration.spec.ts)                                                                          | `npm test`                                    | Cross-business writes and invalid intervals fail |
| Concurrency | [Repository](../src/appointments/appointment.repository.ts), [test helper](../test/race.ts)                                      | `npm test -- -t "blocked writer"`             | One winner after commit and one after rollback   |

`npm test` creates an isolated database with a random name on the local server. It applies the committed migration and drops only that database when finished. The local role needs permission to create databases.

## Data model and constraints

```mermaid
erDiagram
  BUSINESSES ||--o{ USERS : has
  BUSINESSES ||--o{ SERVICES : offers
  BUSINESSES ||--o{ WEEKLY_HOURS : opens
  BUSINESSES ||--o{ APPOINTMENTS : schedules
  USERS ||--o{ APPOINTMENTS : books
  SERVICES ||--o{ APPOINTMENTS : defines
```

Composite foreign keys pair the business with the customer and the service. They prevent references to other studios. The application adds identity and ownership checks before reading or writing.

The migration adds `btree_gist` and the immediate `appointments_no_overlap` exclusion constraint. It compares the business and the full interval for pending and confirmed appointments. The half-open interval lets a 10:45 appointment follow a 10:00–10:45 portrait. Cancelling releases the slot while preserving history.

The repository names the constraint in `ON CONFLICT ... DO NOTHING RETURNING`. A conflicting insert returns no row. Other database errors propagate. The integration tests query `pg_blocking_pids` on two real connections before allowing the first transaction to commit or roll back.

Keep the SQL migration under version control. Use `prisma migrate deploy` to reproduce the custom constraints. Schema-only synchronization would omit part of the design.
