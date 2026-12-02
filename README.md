# Meeting Room Booking System

An employee can look at a day's schedule, find a room that fits the group, book it, and cancel a
booking — without ever double-booking a room.

Every time in this system is UTC: in the API, in the database and in the interface. There is no
time-zone conversion anywhere, by design.

```
meeting-room-web                    meeting-room-api                           meeting-room-db
React + Vite, nginx  ──HTTP──▶  Node + Express + TypeScript  ──SQL──▶  PostgreSQL 16
localhost:5173                  localhost:4000                         localhost:5433
```

---

## 1. Running it

### Prerequisites

- Docker Desktop (or Docker Engine) with Compose v2.
- To run the test suite or the dev servers outside Docker: Node.js 20 or newer.

### Everything in Docker

From the repository root:

```bash
docker compose up --build
```

That is the whole setup. On first start the API waits for PostgreSQL, applies the migrations in
`server/migrations/` and seeds the five rooms. The seed is idempotent, so restarting never
duplicates or renumbers them.

| Container    | What it is        | URL                          |
| ------------ | ----------------- | ---------------------------- |
| `meeting-room-web` | React app (nginx) | http://localhost:5173        |
| `meeting-room-api` | JSON API          | http://localhost:4000        |
|              | Health check      | http://localhost:4000/health |
| `meeting-room-db`  | PostgreSQL 16     | localhost:5433               |

The Compose project is named `meeting-room`, so the containers, network and volume are named after the
project rather than after whatever the checkout directory is called. `docker logs meeting-room-api` and
`docker exec -it meeting-room-db psql -U booking` work without looking anything up first.

To change a port, copy `.env.example` to `.env` and edit it; Compose reads it automatically.

Stop everything with `docker compose down`, or `docker compose down -v` to throw the data away too.

### Running the API and web app outside Docker

Useful while developing, because both reload on save. PostgreSQL still comes from Compose.

```bash
docker compose up -d db
```

```bash
cd server && npm install && npm run dev
```

```bash
cd web && npm install && npm run dev
```

The server defaults to `postgres://booking:booking@localhost:5433/booking` and the web app to
`http://localhost:4000`; both can be overridden with `DATABASE_URL` and `VITE_API_BASE_URL`.

---

## 2. Tests

The backend suite talks to a real PostgreSQL, so start it first:

```bash
docker compose up -d db
```

```bash
cd server && npm install && npm test
```

```bash
cd web && npm install && npm test
```

The backend suite truncates `bookings` between tests, so it gets **its own database**,
`booking_test`, created automatically on the first run. It never touches the `booking` database the
dev stack uses. Override it with `TEST_DATABASE_URL` if you need to.

`server` runs 67 tests in four files:

| File                       | What it covers                                                                     |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `tests/rules.test.ts`      | R1–R9 as pure functions, including all seven overlap reference cases                |
| `tests/time.test.ts`       | UTC parsing: offsets other than `Z`, impossible dates, leap years                   |
| `tests/api.test.ts`        | The HTTP API end to end, including the 409 conflict and the 404 and 400 paths       |
| `tests/concurrency.test.ts`| Simultaneous conflicting requests, asserting that exactly one wins                  |

`web` runs four component tests over the booking form: client-side validation, the capacity check
against the selected room, rendering a server rejection, and the exact UTC payload it sends.

### How I know the concurrency tests are worth having

I broke the implementation on purpose and re-ran them.

- Commenting out `lockOrganizer` fails the R9 test straight away: five simultaneous requests all
  read "two bookings so far" and all five are confirmed.
- Commenting out `lockRoom` does **not** fail the overlap test, because the `EXCLUDE` constraint
  still refuses the losing writes. That is the point of having both: the lock turns those losses
  into a deliberate `409 BOOKING_CONFLICT` naming the conflicting booking, rather than a constraint
  violation caught on the way out of the transaction.

---

## 3. The API

All timestamps are ISO 8601 with a `Z`. Nothing else is accepted — `+05:30` is rejected rather than
silently converted, because accepting it would make the UTC-only contract a lie.

| Method   | Path                                                            | Purpose                                   |
| -------- | --------------------------------------------------------------- | ----------------------------------------- |
| `GET`    | `/api/rooms`                                                     | All rooms                                 |
| `GET`    | `/api/bookings?date=YYYY-MM-DD&roomId=`                          | Confirmed bookings for a UTC day          |
| `POST`   | `/api/bookings`                                                  | Create a booking                          |
| `DELETE` | `/api/bookings/:id`                                              | Cancel a booking                          |
| `GET`    | `/api/availability?date=&start=HH:mm&end=HH:mm&minCapacity=`     | Rooms free for the whole window           |

```bash
curl -X POST http://localhost:4000/api/bookings \
  -H 'Content-Type: application/json' \
  -d '{"roomId":2,"title":"Sprint planning","organizerEmail":"sam@example.com","attendees":6,"start":"2030-05-14T10:00:00Z","end":"2030-05-14T11:00:00Z"}'
```

Two deviations from the suggested contract, both deliberate:

- `DELETE` returns **200 with the cancelled booking** rather than 204, so the UI can update its
  state from the response instead of refetching the whole day.
- Successful reads are wrapped in an object (`{ "rooms": [...] }`, `{ "bookings": [...] }`) rather
  than returning a bare array, which leaves room to add paging or metadata without a breaking change.

### Errors

Every failure uses one envelope:

```json
{
  "error": {
    "code": "BOOKING_CONFLICT",
    "message": "Room Atlas is already booked from 10:00 to 11:00 UTC.",
    "details": { "conflictingBookingId": 17 }
  }
}
```

`code` identifies the rule that failed, so the UI can react to the specific case rather than parsing
prose. `VALIDATION_ERROR` carries `details.fields`, a map of field name to message, so the form can
highlight every bad input in one round trip instead of one per submit.

| Code                      | Status | Rule |
| ------------------------- | ------ | ---- |
| `VALIDATION_ERROR`        | 400    | malformed or badly typed input |
| `END_BEFORE_START`        | 400    | R1   |
| `NOT_ON_SLOT_BOUNDARY`    | 400    | R2   |
| `DURATION_OUT_OF_RANGE`   | 400    | R3   |
| `SPANS_MULTIPLE_DAYS`     | 400    | R4   |
| `OUTSIDE_BUSINESS_HOURS`  | 400    | R4   |
| `START_IN_PAST`           | 400    | R5   |
| `CAPACITY_EXCEEDED`       | 400    | R6   |
| `ROOM_NOT_FOUND`          | 404    |      |
| `BOOKING_NOT_FOUND`       | 404    |      |
| `BOOKING_CONFLICT`        | 409    | R7   |
| `BOOKING_ALREADY_STARTED` | 409    | R8   |
| `ORGANIZER_DAILY_LIMIT`   | 409    | R9   |

The mapping lives in one table in `server/src/http/errors.ts`, so a rule cannot be reported with one
status from one route and a different status from another.

---

## 4. Architecture

Four layers, each of which only knows about the one below it.

```
routes/        parse the request, call the service, serialise the response
  ↓
service/       orchestration: transactions, locks, the order rules are applied in
  ↓
repo/          SQL. The only place that knows column names exist
  ↓
domain/        the rules themselves. No HTTP, no database, no clock
```

`server/src/domain/rules.ts` is the heart of it, and it is deliberately dull: every rule is a
function from plain values to either `null` or a `RuleFailure`. It imports nothing but the time
helpers. That is what lets `tests/rules.test.ts` cover all nine rules and the seven overlap
reference cases in milliseconds, with no database and no HTTP server, and it is why the availability
search can reuse the exact same window checks (R1–R4) that a booking goes through — the search can
never suggest a slot that could not then be booked.

`now` is passed into the rules rather than read from the clock inside them, so the tests do not have
to freeze time to exercise R5 and R8.

The frontend is plain React with hooks. There is no state library: the whole app is one day of
bookings and two forms, and a reducer or a query cache would be more machinery than state.

Each room has a fixed colour (`web/src/lib/rooms.ts`), applied as CSS custom properties on the row
so a room reads the same in the timeline, the availability results and the cancel dialog. Colour is
never the only signal — every coloured element names its room in text — so nothing is lost by
someone who cannot distinguish the hues.

### Data model

```
rooms                          bookings
-----                          --------
id         integer PK          id              bigserial PK
name       text UNIQUE         room_id         integer → rooms(id)
capacity   integer             title           text
floor      integer             organizer_email text
amenities  text[]              attendees       integer
                               starts_at       timestamptz
                               ends_at         timestamptz
                               status          'confirmed' | 'cancelled'
                               created_at      timestamptz
                               cancelled_at    timestamptz
```

Cancelling sets `status` and `cancelled_at` rather than deleting the row: a cancelled booking is a
fact worth keeping, and R8 only makes sense if cancellation is a state rather than an absence.

Three constraints carry real weight:

- `CHECK (ends_at > starts_at)` — R1 at the storage layer.
- `EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE (status = 'confirmed')`
  — R7 as a database invariant. The `'[)'` bound is exactly what "back-to-back bookings are allowed"
  means: `10:00–11:00` and `11:00–12:00` do not overlap.
- `CHECK (status IN ('confirmed','cancelled'))`.

---

## 5. Concurrency

Two people submitting overlapping bookings for the same room at the same moment is a read-then-write
race: both transactions check for a conflict, both see none, both insert. The same applies to R9,
where both read "two bookings today" and both are allowed a third.

I used two mechanisms, for two different reasons.

**1. Transaction-scoped advisory locks (correctness for R9, good errors for R7).**
`createBooking` opens one transaction and takes `pg_advisory_xact_lock` first on the room, then on a
hash of the organizer's email. Both are held until `COMMIT` or `ROLLBACK`, so they release
themselves even if the request throws. They live in the PostgreSQL server rather than in the Node
process, which is the reason they work across several API instances where an in-process mutex would
not.

The two locks are **always** taken in that order — room, then organizer — so two transactions can
never hold one another's next lock, and the pair cannot deadlock. Hash collisions on the organizer
lock are possible and harmless: the worst case is that two unrelated organizers are briefly
serialised against each other.

**2. The `EXCLUDE` constraint (correctness for R7, unconditionally).**
Even if a future code path inserts a booking without taking the lock, the database will not store
two overlapping confirmed bookings for one room. The service catches SQLSTATE `23P01` and reports it
as a `409 BOOKING_CONFLICT`, so a loser in that race still gets a sensible answer rather than a 500.

This is belt and braces on purpose. The constraint is the guarantee; the lock is what makes the
error message good — with it, the losing request gets a 409 that names the conflicting booking id,
rather than a constraint violation discovered on the way out.

**What changes on several instances.** Nothing. Both mechanisms are enforced by PostgreSQL, not by
the application process, so running four API containers behind a load balancer behaves exactly like
running one. This is precisely why I did not use a per-room in-process mutex, which is the simpler
answer and would have been correct for a single process and silently wrong the day it was scaled out.

The cost is throughput: writes to one room are serialised. For a handful of meeting rooms that is
irrelevant. If this ever became a bottleneck, I would drop the room lock and lean on the `EXCLUDE`
constraint alone, retrying once on `23P01` to produce the friendly message.

---

## 6. Decisions and trade-offs

**PostgreSQL rather than SQLite.** The exclusion constraint is the cleanest statement of R7 I know
of, and SQLite has no equivalent. It also makes the multi-instance story honest rather than
hypothetical. The cost is that Docker is a prerequisite and the test suite needs a live database.

**Raw SQL rather than an ORM.** There are two tables and about ten queries. An ORM would have added
a schema DSL, a migration tool and a query builder to express `tstzrange(...) &&`, which it would
mostly have needed raw SQL for anyway.

**Hand-written validation rather than Zod.** Zod would have been fine, and shorter. I wrote the
parsing by hand because the interesting part of this exercise is exactly the input handling — strict
UTC parsing, collecting every field error at once — and I would rather that logic be readable than
be a schema whose error shape I then have to reformat.

**A tiny migration runner rather than a migration library.** Numbered `.sql` files applied once, in
order, each in its own transaction, recorded in `schema_migrations`. About forty lines. On a
long-lived project I would reach for a library; here it would be more configuration than code.

**No ready-made scheduling library.** The overlap rule is six lines (`a.start < b.end && b.start <
a.end`) and the assignment asks for it to be my own.

**The frontend mirrors the server's validation.** Not because the browser is trusted — the server
rechecks everything, and `tests/api.test.ts` proves it rejects input the UI would never produce —
but because a round trip is a poor way to learn that an email address is missing an `@`.

---

## 7. Assumptions

Where the brief left room, I chose the following and noted why.

1. **The day filter is on the booking's start.** `GET /api/bookings?date=` returns bookings that
   *start* on that UTC day. Since R4 forces a booking to start and end on the same day, the two
   readings coincide.
2. **Availability is not held to R5.** The window must satisfy R1–R4, but asking which rooms were
   free yesterday is a reasonable read-only question, so a past window is allowed. Booking it is not.
3. **`minCapacity` defaults to 1** when the parameter is absent, which makes it "show me every free
   room".
4. **Organizer emails are compared case-insensitively** for R9. `Sam@example.com` and
   `sam@example.com` are the same person for the purpose of a daily limit.
5. **R5 uses the server clock and compares against the start**, so a booking starting exactly now is
   allowed. There is no grace period.
6. **Cancelling an already-cancelled booking returns 200 with the booking**, as the brief requires,
   and is genuinely idempotent — `cancelled_at` is not bumped.
7. **Rooms are read-only** and seeded with fixed ids, as stated in the brief.
8. **No authentication.** The organizer is whatever email is typed into the form, which means anyone
   can cancel anyone's booking. That is the brief's scope, not an oversight.

---

## 8. What I did not build

Scope I cut on purpose, roughly in the order I would add it back:

- **Recurring bookings and editing an existing booking.** Today you cancel and rebook. Editing
  re-opens the whole conflict question for a row that already exists, which is more than a
  three-hour exercise can carry.
- **Authentication and ownership.** Without it, "cancel" is open to everyone. The honest fix is real
  identity, not a client-side check.
- **Time zones.** The brief pins everything to UTC and the UI says so in three places. Supporting a
  viewer's local zone is a display concern, but it touches every formatter and every test.
- **A cleanup job for the exclusion index.** `bookings` grows forever. A partitioned table or an
  archive of past days would matter long before performance did.
- **End-to-end browser tests.** I verified the UI by hand (create, conflict, cancel, availability,
  keyboard-only navigation) and spent the testing budget on the rules and the race instead, which is
  where a regression would actually hurt.
- **Structured logging, metrics and rate limiting.** `console.error` on an unhandled error is all
  there is.

---

## 9. Sources

- PostgreSQL manual, [Constraints → Exclusion constraints](https://www.postgresql.org/docs/16/ddl-constraints.html#DDL-CONSTRAINTS-EXCLUSION)
  and [Range Types](https://www.postgresql.org/docs/16/rangetypes.html) — the `EXCLUDE USING gist`
  syntax and the `'[)'` bound notation.
- PostgreSQL manual, [Explicit Locking → Advisory Locks](https://www.postgresql.org/docs/16/explicit-locking.html#ADVISORY-LOCKS)
  — the two-argument form of `pg_advisory_xact_lock` and its transaction-scoped lifetime.
- [node-postgres](https://node-postgres.com/) documentation — pooling and `bigint` being returned as
  a string.
- [Vitest](https://vitest.dev/config/) configuration reference — `fileParallelism`.
- MDN, [`<dialog>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/dialog) — modal
  behaviour, `::backdrop` and the `cancel` event.

No code was copied from any of them.

---

## 10. Declaration

> I confirm that I completed this assignment myself, within the time box, without using AI
> assistants or AI code generation of any kind, and without help from other people. Any external
> sources I used are listed above.

Name: ______________________  Date: ______________________
