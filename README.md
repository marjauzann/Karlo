# PT Star Karlo — Fleet API

Node.js + Express + MongoDB (Mongoose) backend for user auth, order management, truck
management, truck location tracking with geofencing, and Turf.js distance calculation.

## Requirements

- Node.js 18+ (uses the built-in `fetch` in the smoke test); developed on Node 22
- MongoDB 4.2+ running locally or reachable via URI

## Setup

```bash
git clone <this-repo>
cd PT_Star_Karlo
npm install
cp .env.example .env   # then edit if needed
npm run seed           # wipes and loads dummy data
npm start              # http://localhost:3000
```

`npm run dev` runs the same server with `node --watch`.

### Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/star_karlo` | Mongo connection string |
| `JWT_SECRET` | `change-me-in-production` | Signing key for access tokens |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `GEOFENCE_RADIUS_METERS` | `200` | Arrival/departure radius around an order destination |

### Seeding dummy data

```bash
npm run seed
```

Clears `users`, `orders`, `trucks` and inserts 2 users, 4 orders and 4 trucks around
Jakarta/Bandung. Both users log in with password **`password123`**:

| Username | Full name | Has |
| --- | --- | --- |
| `budi` | Budi Santoso | 3 orders, 3 trucks (one parked ~60 m from its order destination, i.e. already inside the geofence) |
| `siti` | Siti Rahayu | 1 order, 1 truck |

### Tests

Panduan uji manual langkah demi langkah (PowerShell dan Git Bash) ada di
[CARA_TEST.md](CARA_TEST.md). Untuk uji otomatis:

```bash
npm test
```

A single end-to-end smoke test (`test/smoke.test.js`, plain `node:assert`, no framework)
that boots the app on an ephemeral port against `star_karlo_test` and checks auth,
per-user scoping, status transitions, arrival/departure events, the distance endpoint,
and that the 2dsphere indexes exist and are queryable. It does not touch the dev database.

## Auth

`POST /login` returns a JWT containing the user id and a **session id**. Each login pushes
a session subdocument onto `user.sessions`; the middleware rejects a token whose session is
no longer listed. So `POST /logout` invalidates exactly the session that made the call —
other devices stay logged in.

Send the token as `Authorization: Bearer <token>`.

## API

All responses are `{ "data": ... }` on success and `{ "error": { "message", "details?" } }`
on failure. 🔒 = requires a Bearer token.

### Health

| Method | Path | Description |
| --- | --- | --- |
| GET | `/health` | Liveness probe |

### Users

| Method | Path | Description |
| --- | --- | --- |
| POST | `/register` | Create a user (`fullname`, `username`, `password`) |
| POST | `/login` | Log in, returns `{ user, token, sessionId }` |
| PATCH | `/users/password` 🔒 | Change password (`currentPassword`, `newPassword`); revokes all other sessions |
| POST | `/logout` 🔒 | Invalidate the current session only |

### Orders (all 🔒, always scoped to the logged-in user)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/orders` | List own orders; `?status=`, `?limit=`, `?skip=` |
| POST | `/orders` | Create an order (`item`, `destination: {lat, lng}`) |
| GET | `/orders/:id` | Get one own order |
| PATCH / PUT | `/orders/:id` | Update `item` and/or `destination` |
| DELETE | `/orders/:id` | Delete an order (also unlinks it from any truck) |
| PATCH | `/orders/:id/status` | Transition the status: `created → start → done` only |

### Trucks (all 🔒, always scoped to the owner)

| Method | Path | Description |
| --- | --- | --- |
| GET | `/trucks` | List own trucks; `?truckType=`, `?limit=`, `?skip=` |
| POST | `/trucks` | Create a truck (`policeNumber`, `truckType`, `location: {lat, lng}`, optional `currentOrder`) |
| GET | `/trucks/:id` | Get one own truck |
| PATCH / PUT | `/trucks/:id` | Update any field, including linking/unlinking `currentOrder` |
| DELETE | `/trucks/:id` | Delete a truck |
| PATCH | `/trucks/:id/location` | Update position and run the geofence check |
| GET | `/trucks/:id/distance` | Turf.js distance from the truck to its linked order destination |
| GET | `/trucks/:id/distance/:orderId` | Turf.js distance to a specific own order |

### Examples

```bash
# login
TOKEN=$(curl -s -X POST localhost:3000/login \
  -H 'content-type: application/json' \
  -d '{"username":"budi","password":"password123"}' | jq -r .data.token)

# list orders
curl -s localhost:3000/orders -H "Authorization: Bearer $TOKEN"

# advance a status (created -> start)
curl -s -X PATCH localhost:3000/orders/<ORDER_ID>/status \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"status":"start"}'

# move a truck (triggers arrival/departure detection)
curl -s -X PATCH localhost:3000/trucks/<TRUCK_ID>/location \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"location":{"lat":-6.175392,"lng":106.827153}}'

# distance to the linked order destination
curl -s localhost:3000/trucks/<TRUCK_ID>/distance -H "Authorization: Bearer $TOKEN"
```

`PATCH /trucks/:id/location` responds with:

```json
{
  "data": {
    "truck": { "id": "...", "policeNumber": "B 1234 XYZ", "location": { "lat": -6.1754, "lng": 106.8271 }, "geofence": { "state": "inside", "lastEvent": "arrival", "lastEventAt": "...", "lastDistanceMeters": 60.2 } },
    "geofence": { "event": "arrival", "distanceMeters": 60.2, "state": "inside", "radiusMeters": 200 }
  }
}
```

## Project structure

```
src/
  app.js               express app (no listen — the test reuses it)
  server.js            connect to Mongo, then listen
  seed.js              dummy data script
  config/              env parsing, Mongo connection + index sync
  models/              user, order, truck, shared GeoJSON point subschema
  routes/              route table only
  controllers/         request handling + validation
  services/geofence.js arrival/departure logic
  middlewares/         auth (Bearer + session check), 404, error handler
  utils/               AppError, asyncHandler, geo helpers (lat/lng ⇄ GeoJSON, Turf distance)
test/smoke.test.js     end-to-end assertions
```

## Assumptions

- **Truck ⇄ order link.** The spec's schemas contain no relation between a truck and an
  order, but geofencing needs "the linked order". I added `Truck.currentOrder` (nullable
  ref) = the order this truck is currently delivering. One truck tracks one order at a
  time; linking is done on create or via `PATCH /trucks/:id`.
- **Coordinates are stored as GeoJSON.** A 2dsphere index requires GeoJSON, so both
  `Truck.location` and `Order.destination` are persisted as `{ type: "Point",
  coordinates: [lng, lat] }` with a `2dsphere` index, while the API keeps speaking
  `{ lat, lng }` in both directions. Indexes are built at startup via `syncIndexes()`.
- **Geofence radius: 200 m**, configurable with `GEOFENCE_RADIUS_METERS`. Distance is
  great-circle (Turf `distance`), not road distance.
- **Geofence events are edge-triggered.** The truck stores `geofence.state`
  (`unknown`/`inside`/`outside`); an event fires only on a state change, so repeated pings
  inside the radius do not spam arrivals. Events are `console.log`ged and flagged on the
  truck (`lastEvent`, `lastEventAt`, `lastDistanceMeters`); relinking `currentOrder` resets
  the state to `unknown`.
- **Ownership.** Orders are scoped by `user`, trucks by `owner`. Another user's document
  reads as `404`, not `403`, so ids are not enumerable. A truck can only be linked to an
  order belonging to the same user.
- **Status transitions** are forward-only: `created → start → done`. Anything else
  (`created → done`, `done → start`, re-setting the same status) returns `422`; an unknown
  status value returns `400`. Status cannot be changed through the generic update route.
- **Password rules:** minimum 8 characters, hashed with bcrypt (10 rounds), never returned.
  Changing the password revokes every session except the caller's.
- **No roles.** Every user is an ordinary user who owns their own orders and trucks; there
  is no admin view.

## Left incomplete / would improve with more time

- **Refresh tokens & token expiry hygiene.** Single 7-day access token today; a short-lived
  access token plus a refresh token would be safer. Sessions are also never garbage
  collected after the JWT expires — a TTL sweep would fix that.
- **Geofence event history.** Events are logged and flagged on the truck, not persisted as
  rows. A `GeofenceEvent` collection (or a webhook/queue emit) would allow auditing "when
  did truck X arrive". Marked in the code with a `ponytail:` comment.
- **Location writes.** Every authenticated request touches `sessions.$.lastUsedAt`, and
  every ping writes the whole truck document. At real telemetry rates, batching those and
  moving the location trail into a time-series collection would be the first change.
- **Validation library.** Hand-written checks in the controllers are enough at this size;
  `zod` or `celebrate` would be better once the payloads grow.
- **Rate limiting, CORS, helmet, request logging** are not wired up — they're deployment
  concerns and were left out to keep the surface small.
- **Test coverage.** One end-to-end smoke test covering the interesting paths, rather than
  a per-unit suite.
