# Architecture

Next Gear is a React single-page app (storefront and admin in one build) on a layered Express API in TypeScript, with MongoDB. The API follows one rule: routes wire guards, controllers shape the answer, services own the rules and the database calls.

## System overview

```mermaid
flowchart LR
  subgraph Browser
    SPA["React 18 SPA<br/>storefront + admin<br/>Vite, React Router, TanStack Query"]
  end
  subgraph API["Express API, /api"]
    SEC["Helmet, CORS allow-list,<br/>no-store cache header,<br/>rate limits, sanitizer"]
    RT["Routes<br/>28 files: guards and Zod validation"]
    CT["Controllers<br/>26 files: call a service, return ApiResponse"]
    SV["Services<br/>30 files: rules and Mongoose"]
  end
  DB[("MongoDB<br/>23 models")]
  CL["Cloudinary<br/>images"]
  BR["Brevo<br/>order emails, OTP"]
  MT["Meta Conversions API<br/>server events"]
  TG["Telegram<br/>order alerts"]
  S3["Amazon S3<br/>database backups"]

  SPA -- "Bearer access token + httpOnly refresh cookie" --> SEC --> RT --> CT --> SV --> DB
  SV --> CL
  SV --> BR
  SV --> MT
  SV --> TG
  SV -. "backup job" .-> S3
```

## Layers

| Layer | Folder | Allowed | Not allowed |
|---|---|---|---|
| Routes | `routes/` | Pick guards (authenticate, role, rate limit, validate) and a controller | Any logic |
| Controllers | `controllers/` | Call one service, return `ApiResponse`, wrapped in `catchAsync` | Mongoose calls |
| Services | `services/` | Business rules, database access, throwing `ApiError` | Reading `req` or `res` |
| Models | `models/` | Schemas, indexes | Business rules |
| Validators | `validators/` | Zod schema per request body | Anything else |

## Request pipeline

```mermaid
flowchart TD
  A[Request] --> B[Helmet]
  B --> C["CORS: exact-origin allow-list, credentials on"]
  C --> D["JSON and cookie parsing, 10 KB body limit"]
  D --> E["Cache-Control: no-store on /api"]
  E --> F["General rate limit, authenticated sessions exempt"]
  F --> G["sanitizeRequest: strip $ and prototype keys"]
  G --> H["Route guards: authenticate, requireRole, route limiter"]
  H --> I["validate: Zod schema"]
  I --> J[Controller] --> K[Service] --> L["ApiResponse envelope"]
  H -. failure .-> X[errorHandler]
  I -. failure .-> X
  K -. failure .-> X
  X --> Y["ApiError with code, 422 for Zod, generic 500"]
```

## Authentication

- **Access token:** short-lived JWT in the `Authorization: Bearer` header, verified with an explicit `HS256` algorithm list. The server loads the user on each request, so a blocked user stops working at once.
- **Refresh token:** httpOnly cookie, rotated on every refresh. `SameSite=None; Secure` in production because the API and the storefront are on different origins, `Lax` on localhost.
- **Silent refresh:** the client retries once after a 401 through `fetchWithAuth`. If the refresh fails and the user had a session, a session-expired callback runs. An anonymous visitor hitting a protected route fails quietly.
- **Error codes:** `NO_TOKEN`, `TOKEN_EXPIRED`, `TOKEN_INVALID`, `USER_NOT_FOUND`, `ACCOUNT_BLOCKED`, `FORBIDDEN`. The client recovery is the same for all 401 codes.
- **Sign-up:** email OTP. The first admin is created through a one-time setup endpoint with its own rate limit.
- **Brute force:** per-IP login lockout (5 failures, 15 minutes), per-route limiters for auth, refresh and tracking.

## Order placement

```mermaid
sequenceDiagram
  autonumber
  actor C as Customer
  participant S as order.service
  participant D as MongoDB
  actor M as Admin
  C->>S: items (product, qty, variant), address, payment method, coupon code
  S->>D: load each product: name, price and image come from the database
  alt online payment (bKash, Nagad, Rocket, Upay)
    S->>D: payment method must exist, be active and match; transaction ID must be unused
    Note over S: order starts pending, stock is not reserved yet
  else cash on delivery
    Note over S: order starts confirmed
  end
  S->>D: automatic discount, shipping fee by region, pickup location
  S->>D: claim coupon (conditional increment, cap re-checked in the filter)
  opt confirmed order
    S->>D: reserve stock (conditional decrement per line)
  end
  S->>D: create order
  Note over S,D: if create fails: release the coupon, restore the stock, map a duplicate transaction ID to 409
  S-->>C: order and tracking hints
  S--)M: Telegram alert (not awaited)
  S--)C: confirmation email (not awaited, COD only)
  S--)D: Meta Purchase event stored as pending, then sent
  M->>S: approve the payment later
  S->>D: pending to confirmed, apply stock once (idempotent), email, Purchase event
```

Total = subtotal minus discount plus shipping fee. The discount is the coupon plus the automatic discount, capped at the subtotal, so the total cannot go negative. The order step runs everything that can fail before it claims the coupon, so a failure never burns a coupon use.

## Order and payment states

Order status moves only forward, or to a terminal void state:

| From | Allowed next |
|---|---|
| `pending` | `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`, `refunded` |
| `confirmed` | `processing`, `shipped`, `delivered`, `cancelled`, `refunded` |
| `processing` | `shipped`, `delivered`, `cancelled`, `refunded` |
| `shipped` | `delivered`, `cancelled`, `refunded` |
| `delivered` | `refunded` |
| `cancelled`, `refunded` | none |

Payment rules: a refunded payment is final, a paid payment cannot jump to failed (it goes through refund), and a cancelled order cannot be marked paid. Entering an active status applies stock once. Entering `cancelled` or `refunded` releases it. If saving fails after stock moved, a compensation step reverses the move.

## Revenue definition

Revenue is defined once, in `utils/revenue.ts`, and every dashboard uses it. An order counts when it is not cancelled or refunded, and either its payment is `paid` or it is a cash-on-delivery order that reached `delivered`. The rule exists in two shapes, a query document and an aggregation expression, because MongoDB needs different syntax for each.

## Meta Conversions API

Browser events and server events share one event ID, so Meta deduplicates the pair. Server events are written to a `metaevents` collection as `pending` before the network call, sent with an 8 second timeout, and retried by a background sweep up to 5 attempts. Customer data is normalised and SHA-256 hashed on the server. Browser signals (IP, user agent, `fbp`, `fbc`) are sent raw, as Meta's spec says. The whole module does nothing when it is not configured.

## Backups

A standalone backup job (`npm run backup`) dumps the database and uploads it to Amazon S3, with an alert email on failure. It runs as a one-off process, started by an external scheduler, so it does not share memory with the web server.

## Deployment

| Part | Where |
|---|---|
| Frontend | Vercel |
| API | A Node host on its own subdomain, behind one proxy hop (`trust proxy 1`) |
| Database | MongoDB Atlas |
| Media | Cloudinary |
| Backups | Amazon S3 |

## Known limits

- Money is stored as floating-point numbers, not integer minor units. It is fine for whole-Taka prices but would not be for sub-unit prices.
- The browser keeps the access token in `localStorage`. A stricter design keeps it in memory only, as I did in Gramer Bazar.
- The login lockout counters live in the memory of one process.
- Stock rollback is done by hand, not in a database transaction, because the project can run on a standalone MongoDB.
