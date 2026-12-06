<div align="center">

<img src="assets/banner.svg" alt="Next Gear banner" width="100%">

<p><code>An electronics e-commerce platform: a React storefront and admin on a layered TypeScript Express API, with oversell-proof stock, atomic coupons, guarded payment states and Meta Conversions API tracking</code></p>

<p>
<a href="https://next-gear-red.vercel.app/"><img src="https://img.shields.io/badge/LIVE%20DEMO-next--gear--red.vercel.app-fbbf24?style=for-the-badge&labelColor=0B0E1A" alt="Live demo"></a>
<img src="https://img.shields.io/badge/SOURCE-Private%20(samples%20only)-8B7CF6?style=for-the-badge&logo=github&logoColor=C084FC&labelColor=0B0E1A" alt="Source: private, samples only">
<img src="https://img.shields.io/badge/TYPE-Client%20project-6366F1?style=for-the-badge&labelColor=0B0E1A" alt="Client project">
</p>

<p>
<img src="https://img.shields.io/badge/React%2018-0B0E1A?style=flat-square&logo=react&logoColor=8B7CF6" alt="React 18">
<img src="https://img.shields.io/badge/TypeScript-0B0E1A?style=flat-square&logo=typescript&logoColor=8B7CF6" alt="TypeScript">
<img src="https://img.shields.io/badge/Vite-0B0E1A?style=flat-square&logo=vite&logoColor=8B7CF6" alt="Vite">
<img src="https://img.shields.io/badge/Tailwind%20CSS-0B0E1A?style=flat-square&logo=tailwindcss&logoColor=8B7CF6" alt="Tailwind CSS">
<img src="https://img.shields.io/badge/Node.js-0B0E1A?style=flat-square&logo=nodedotjs&logoColor=8B7CF6" alt="Node.js">
<img src="https://img.shields.io/badge/Express-0B0E1A?style=flat-square&logo=express&logoColor=8B7CF6" alt="Express">
<img src="https://img.shields.io/badge/MongoDB-0B0E1A?style=flat-square&logo=mongodb&logoColor=8B7CF6" alt="MongoDB">
<img src="https://img.shields.io/badge/Zod-0B0E1A?style=flat-square&logo=zod&logoColor=8B7CF6" alt="Zod">
<img src="https://img.shields.io/badge/Jest-0B0E1A?style=flat-square&logo=jest&logoColor=8B7CF6" alt="Jest">
<img src="https://img.shields.io/badge/Cloudinary-0B0E1A?style=flat-square&logo=cloudinary&logoColor=8B7CF6" alt="Cloudinary">
</p>

<p>
<a href="#-showcase-notice">Notice</a> · <a href="#-overview">Overview</a> · <a href="#-preview">Preview</a> · <a href="#-highlights">Highlights</a> · <a href="#-architecture">Architecture</a> · <a href="#-backend-structure">Backend tree</a> · <a href="#-engineering-notes">Engineering</a> · <a href="#-code-samples">Code samples</a> · <a href="#-tech-stack">Tech Stack</a> · <a href="#-whats-in-the-private-repository">Private repo</a> · <a href="#-author">Author</a>
</p>

</div>

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Showcase notice

> **This is a showcase repository.** It contains selected, simplified code samples only. The full source code is private. Please contact me before any use or collaboration: [mhrrony.com](https://mhrrony.com)

Next Gear was built for a client, and I own the code and the right to show it. The live store is at **[next-gear-red.vercel.app](https://next-gear-red.vercel.app/)**. Nothing in this repository runs on its own. See [What's in the private repository](#-whats-in-the-private-repository).

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Overview

Next Gear sells consumer electronics and gadgets in Bangladesh. Customers browse by category, filter by attributes, pay by cash on delivery or by bKash, Nagad, Rocket or Upay, and track their order. The shop owner runs products, orders, payments, banners, shipping rules, discounts and analytics from an admin panel.

I built both sides myself. The frontend is a React and TypeScript single-page app, with the storefront and the admin in one build. The backend is the part to read. It is a layered Express API in TypeScript, and most of its rules are about money:

- **The server owns the price.** Every order line takes its name, price and image from the database. A forged `total` in the request is ignored, and a test proves it.
- **Stock cannot be oversold.** Each line is taken with one conditional update, and a flag makes applying or releasing an order's stock happen exactly once.
- **Coupons cannot be over-used.** The usage cap is checked again inside the atomic update, so two simultaneous orders cannot both pass the last use.
- **Payments follow a state machine.** A refunded payment is final, a paid one cannot jump to failed, and a cancelled order cannot be marked paid.
- **Revenue has one definition.** Every dashboard uses the same helper, so the numbers agree.

> **Honest scope.** Money is stored as floating-point numbers, and the browser keeps the access token in `localStorage`. The login lockout lives in the memory of one process. The [Engineering notes](#-engineering-notes) list these and what I would change.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Preview

**Admin panel**

<table width="100%">
<tr>
<td width="33%" valign="top">

**Dashboard**<br/>
<img src="docs/images/admin-dashboard.png" alt="Next Gear admin dashboard" width="100%">

</td>
<td width="33%" valign="top">

**Orders**<br/>
<img src="docs/images/admin-orders.png" alt="Next Gear admin orders" width="100%">

</td>
<td width="33%" valign="top">

**Create product**<br/>
<img src="docs/images/admin-product-create.png" alt="Next Gear admin product creation" width="100%">

</td>
</tr>
</table>

**Storefront on mobile**

<table width="100%">
<tr>
<td width="25%" valign="top">

**Home**<br/>
<img src="docs/images/mobile-home.png" alt="Next Gear mobile home page" width="100%">

</td>
<td width="25%" valign="top">

**Category**<br/>
<img src="docs/images/mobile-category.png" alt="Next Gear mobile category page" width="100%">

</td>
<td width="25%" valign="top">

**Product**<br/>
<img src="docs/images/mobile-product-details.png" alt="Next Gear mobile product details" width="100%">

</td>
<td width="25%" valign="top">

**Order**<br/>
<img src="docs/images/mobile-order.png" alt="Next Gear mobile order page" width="100%">

</td>
</tr>
</table>

Open the [live demo](https://next-gear-red.vercel.app/) to browse the store.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Highlights

<table width="100%">
<tr>
<td width="33%" valign="top">

**Oversell-proof stock**<br/>
A conditional `stock >= qty` update per line, with rollback of earlier lines and an idempotent `stockApplied` flag.

</td>
<td width="33%" valign="top">

**Atomic coupons**<br/>
The usage cap is re-checked inside the update filter. A guarded release gives a use back when an order fails or is cancelled.

</td>
<td width="33%" valign="top">

**Server-side totals**<br/>
Subtotal from database prices, coupon plus automatic discount capped at the subtotal, shipping by region.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Manual mobile money**<br/>
bKash, Nagad, Rocket and Upay with a transaction ID. Reuse is blocked by a partial unique index, and an admin approves.

</td>
<td width="33%" valign="top">

**Guarded states**<br/>
Order and payment status moves are checked in the service. Each move reconciles stock and the coupon.

</td>
<td width="33%" valign="top">

**One revenue rule**<br/>
A single helper defines revenue in query form and in aggregation form, so every dashboard agrees.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Meta Conversions API**<br/>
Server events stored before sending, deduplicated with the browser Pixel by event ID, retried with a cap, and hashed on the server.

</td>
<td width="33%" valign="top">

**Public order tracking**<br/>
Needs the order number and the phone together, and gives the same answer for a wrong number or a wrong phone.

</td>
<td width="33%" valign="top">

**Safe uploads**<br/>
MIME filter, first-bytes check, 5 MB cap and a per-user upload limit before Cloudinary.

</td>
</tr>
<tr>
<td width="33%" valign="top">

**Silent re-login**<br/>
The client refreshes once on a 401 and retries. An anonymous visitor does not get a session-expired popup.

</td>
<td width="33%" valign="top">

**Order alerts**<br/>
Telegram notification to the owner and a confirmation email, neither of which can block or fail an order.

</td>
<td width="33%" valign="top">

**Money tests**<br/>
About 315 test cases in 16 files cover order totals, coupons, payments, refunds, roles and security.

</td>
</tr>
</table>

Beyond that: pre-orders with an image, automatic discounts, shipping rules by division and district, pickup locations, product sections and banners, attribute-based filters, SEO endpoints, a newsletter, and a database backup job to S3.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Architecture

Every request passes a security pipeline, then a route that picks its guards, then a controller, then a service. Only services touch the database.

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

### Order placement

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

### Order status

```mermaid
stateDiagram-v2
  [*] --> pending: online payment
  [*] --> confirmed: cash on delivery
  pending --> confirmed
  pending --> processing
  confirmed --> processing
  processing --> shipped
  shipped --> delivered
  pending --> cancelled
  confirmed --> cancelled
  processing --> cancelled
  shipped --> cancelled
  delivered --> refunded
  cancelled --> [*]
  refunded --> [*]
```

Forward skips are allowed, because a quick cash sale can go straight to `delivered`. Moves not drawn here (for example `pending` to `refunded`) are also allowed, and the full table is in [`docs/architecture.md`](docs/architecture.md). `cancelled` and `refunded` have no way out, so a voided order can never be resurrected.

### Data model

```mermaid
erDiagram
  USER ||--o| CART : has
  USER ||--o{ ORDER : places
  USER ||--o{ REVIEW : writes
  CATEGORY ||--o{ PRODUCT : groups
  PRODUCT ||--o{ REVIEW : receives
  ORDER }o--o{ PRODUCT : snapshots
  ORDER }o--o| COUPON : applies_by_code
  ORDER }o--o| PAYMENT_METHOD : paid_through
  ORDER ||--o{ ORDER_AUDIT_LOG : records
  ORDER ||--o{ META_EVENT : tracked_by
```

More: [`docs/architecture.md`](docs/architecture.md) (pipeline, auth, status table, Meta flow) · [`docs/database-design.md`](docs/database-design.md) (fields and design choices) · [`docs/api-overview.md`](docs/api-overview.md) (every route group)

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Backend structure

This is the layout of the private backend. Files marked **sample** are published in [`code-samples/`](code-samples/). The rest are private.

```text
server/
├── package.json · tsconfig.json · jest.config.js
├── scripts/                      # about 45 one-off catalog import and audit scripts (private)
└── src/
    ├── server.ts                 # boot, database connect, Meta retry sweep (private)
    ├── app.ts                    # middleware order, CORS allow-list, route mounts (private)
    ├── config/                   # env (Zod-validated), db, cloudinary, brevo, meta, shipping
    ├── routes/                   # 28 files. Guards, limiters, validation. No logic.
    ├── controllers/              # 26 files. Call a service, return ApiResponse, wrapped in catchAsync.
    ├── services/                 # 30 files. All business rules and database calls.
    │   ├── order.service.ts      # sample: totals, payment checks, coupon and stock with compensation, tracking
    │   ├── stock.service.ts      # sample: conditional decrement, idempotent apply and release
    │   ├── coupon.service.ts     # sample: validate, atomic claim, guarded release
    │   ├── meta.service.ts       # sample: Conversions API events stored first, deduplicated, retried
    │   ├── payment.service.ts · admin.service.ts · auth.service.ts · analytics.service.ts
    │   ├── cart · product · category · autoDiscount · shippingSettings · siteSettings
    │   └── email · telegram · otp · seo · preOrder · newsletter · address · banners ...
    ├── middleware/               # 7 files
    │   ├── auth.ts               # sample: authenticate, requireRole, optionalAuthenticate
    │   ├── upload.ts             # sample: MIME filter, magic bytes, per-user limit
    │   ├── loginRateLimiter.ts   # sample: per-IP lockout
    │   ├── sanitize.ts           # sample: strip $ and prototype keys
    │   ├── validate.ts           # sample: Zod validation
    │   ├── errorHandler.ts       # sample: one error format
    │   └── rateLimiter.ts
    ├── models/                   # 23 Mongoose models (order, product, user, coupon, metaEvent ...)
    ├── validators/               # 24 Zod schemas, one file per resource
    ├── utils/
    │   ├── revenue.ts            # sample: the one definition of revenue
    │   ├── metaHash.ts           # sample: normalise and SHA-256 customer data
    │   ├── catchAsync.ts         # sample: async wrapper
    │   └── ApiError · ApiResponse · cache · cloudinaryUpload · urlHelper
    ├── backup/                   # database dump to S3 and failure alerts (private)
    ├── scripts/                  # seed and migration scripts (private)
    └── __tests__/
        ├── money/                # order-total.test.ts is a sample
        ├── feature/              # 14 files: auth, cart, checkout, coupons, payment, refunds, roles, security ...
        └── support/              # in-memory MongoDB harness and factories (private)
```

### How a request moves through these folders

`POST /api/orders`

| Step | File | What happens |
|---|---|---|
| 1 | `app.ts` | Helmet, CORS, parsing, no-store header, rate limit, sanitizer |
| 2 | `routes/order.routes.ts` | `authenticate`, then `validate(createOrderSchema)` |
| 3 | `validators/order.validators.ts` | Zod strips unknown keys, so a forged `total` never arrives |
| 4 | `controllers/order.controller.ts` | Calls `createOrder` and returns the order and tracking hints |
| 5 | `services/order.service.ts` | Prices from the database, payment checks, coupon claim, stock reservation, create |
| 6 | `services/coupon.service.ts`, `stock.service.ts` | Atomic conditional updates, undone if the order fails |
| 7 | `services/meta.service.ts`, `telegram.service.ts`, `email.service.ts` | Notifications that never block the answer |
| 8 | `middleware/errorHandler.ts` | `ApiError`, Zod and upload errors become clean JSON |

### Frontend structure

```text
src/
├── main.tsx · App.tsx             # providers, lazy routes, chunk error boundary
├── lib/
│   ├── fetchWithAuth.ts           # sample: one silent refresh on 401
│   ├── money.ts                   # sample: Taka formatting and discount helpers
│   └── adminApi · apiBase · metaPixel · seo · structuredData · prefetch · cloudinary
├── context/                       # CartContext (guest cart merged on sign-in), CustomerAuthContext
├── hooks/                         # categories, site settings, product sections, attribute groups
├── pages/                         # 17 storefront pages: Index, Category, Product, Search, Checkout,
│   │                              #   TrackOrder, PreOrder, Offers, Login, Signup, Dashboard ...
│   └── admin/                     # login, setup modal, layout, and 20+ screens: dashboard, orders, payments,
│                                  #   products, categories, banners, offers, promotions, shipping,
│                                  #   inventory, newsletter, pre-orders, users, analytics
└── components/                    # store (21), icons, SEO, route fallback, navigation progress
```

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Engineering notes

### Challenges and how I solved them

| Challenge | What I did |
|---|---|
| **Two customers buying the last unit** | Each line is taken with `updateOne({ stock: { $gte: qty } }, { $inc: { stock: -qty } })`. The check and the change are one operation, so only one order wins. |
| **A later line fails after earlier lines took stock** | The service remembers the lines it already took and gives them back before throwing a 409. |
| **Approving the same order twice must not take stock twice** | The `stockApplied` flag is claimed with an atomic conditional update before any decrement. Only the call that changed it proceeds. If the decrement then fails, the flag is released. |
| **The order saves after stock moved, and the save fails** | A compensation function reverses the stock move and corrects the stored flag, so stock and flag cannot disagree. |
| **Two orders racing for the last coupon use** | Validation is not enough. The cap is checked again inside the `findOneAndUpdate` filter, so the second order's claim finds nothing and fails. |
| **A failed order must not burn a coupon use** | Everything that can fail (payment checks, discount, shipping, pickup location) runs before the claim. After the claim, stock and `Order.create` both release it in their error paths. |
| **The same bKash transaction ID used for two orders** | The service refuses a known ID. A partial unique index on `transactionId` (only where it is a string) is the guarantee under concurrency, and a duplicate-key error maps to a clean 409. |
| **Customers must not be able to forge a price** | Line prices come from the database. Zod strips unknown keys. A money test sends a fake `total`, `subtotal` and `discount` and asserts the real figures. |
| **Order tracking should not reveal that an order exists** | Tracking needs the order number suffix and the phone together, caps the candidates at 10, and returns the same 404 for either mismatch. It returns only tracking-safe fields. |
| **Three dashboards showed three different revenue numbers** | One helper, `revenue.ts`, defines revenue once: not cancelled or refunded, and either paid, or cash on delivery that was delivered. It exports a query form and an aggregation form. |
| **Ad tracking must never break checkout** | Meta events are saved as `pending` first, sent with an 8 second timeout, deduplicated by a unique event ID and retried up to 5 times by a sweep. Every call swallows its own errors. |
| **Admin sessions were throttled mid-work** | The general rate limit skips requests that carry a valid access token. Login stays fully limited. The lockout is per IP, so nobody can lock the real admin out by guessing their email. |
| **Browser and server both report a Purchase** | They share one `event_id`. For cash on delivery the server returns it so the browser can fire the matching Pixel event, and for online orders the event fires at approval. |

### What I would change today

I list these on purpose. They are real limits of the version that is live.

- **Money type.** Amounts are floats, not integer minor units. That is fine for whole-Taka prices and wrong for sub-unit prices. I use integer paisa in my later work, for example in Dokani.
- **Token storage.** The access token is kept in `localStorage`. I would keep it in memory only and rely on the refresh cookie, as I did in [gramer-bazar-project](https://github.com/MHR-RONY/gramer-bazar-project).
- **Shared limiter store.** The login lockout counters live in one process's memory. Several instances would need Redis.
- **Transactions.** Stock and coupon rollback are done by hand. On a replica set I would use one transaction.
- **Float rounding.** Percent coupons round to two decimals in one place and differently elsewhere. One rounding helper would remove the mixed rules.
- **Audit trail.** Order status changes write an `OrderAuditLog` row with the acting admin, the action and the before and after status. The write is best effort, so a failed audit write is logged and does not undo the change. A payment-note history and an audit row for every other admin action would be the next step.
- **Test run.** The suite needs a private harness with an in-memory database, so it cannot be run from this repository.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Code samples

Fourteen backend files and two frontend files, copied from the production source with only a header comment added. You read the real code. They do not run on their own, because the models, config and test harness around them are private.

### Backend

| File | What it shows |
|---|---|
| [`services/stock.service.ts`](code-samples/backend/services/stock.service.ts) | Conditional decrement with rollback, idempotent apply and release, compensation |
| [`services/order.service.ts`](code-samples/backend/services/order.service.ts) | Order creation with database prices, ordered failure points, compensation, public tracking |
| [`services/coupon.service.ts`](code-samples/backend/services/coupon.service.ts) | Coupon validation, atomic claim with the cap in the filter, guarded release |
| [`services/meta.service.ts`](code-samples/backend/services/meta.service.ts) | Conversions API events stored first, deduplicated, retried, non-blocking |
| [`utils/metaHash.ts`](code-samples/backend/utils/metaHash.ts) | Normalise and SHA-256 hash customer data, Bangladesh phone to E.164 |
| [`utils/revenue.ts`](code-samples/backend/utils/revenue.ts) | One definition of revenue in two shapes |
| [`utils/catchAsync.ts`](code-samples/backend/utils/catchAsync.ts) | Typed async wrapper |
| [`middleware/auth.ts`](code-samples/backend/middleware/auth.ts) | Token auth with distinct error codes, blocked check, role guards, optional auth |
| [`middleware/upload.ts`](code-samples/backend/middleware/upload.ts) | MIME filter, magic bytes, per-user upload limit |
| [`middleware/loginRateLimiter.ts`](code-samples/backend/middleware/loginRateLimiter.ts) | Per-IP lockout with cleanup, and its known limit |
| [`middleware/sanitize.ts`](code-samples/backend/middleware/sanitize.ts) | Strip operator and prototype keys |
| [`middleware/validate.ts`](code-samples/backend/middleware/validate.ts) | Zod validation middleware |
| [`middleware/errorHandler.ts`](code-samples/backend/middleware/errorHandler.ts) | One error format for upload, API, Zod and unknown errors |
| [`tests/order-total.test.ts`](code-samples/backend/tests/order-total.test.ts) | Money tests against the order total formula, including a forged total |

### Frontend

| File | What it shows |
|---|---|
| [`fetchWithAuth.ts`](code-samples/frontend/fetchWithAuth.ts) | One silent refresh on 401, then retry, and a session-expired callback only if a session existed |
| [`money.ts`](code-samples/frontend/money.ts) | Taka formatting, percent off and savings helpers |

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Tech Stack

| Layer | Technologies | Purpose |
|---|---|---|
| Frontend | React 18, TypeScript, Vite 5, React Router 6 | Single-page app |
| UI | Tailwind CSS 3, shadcn/ui (Radix), Recharts | Components and admin charts |
| Data and forms | TanStack Query, React Hook Form, Zod | Server state, forms, validation |
| Backend | Node.js, Express 4, TypeScript | Layered REST API |
| Database | MongoDB with Mongoose 8 | Orders, products, users, events |
| Validation | Zod 3 | A schema for every request body |
| Auth | jsonwebtoken (HS256), bcryptjs, refresh cookie | Access and refresh tokens |
| Security | Helmet, express-rate-limit, CORS allow-list, custom sanitizer | Headers, limits, injection guard |
| Media | Cloudinary, Multer | Images |
| Messaging | Brevo (email), Telegram Bot API | Orders, OTP, owner alerts |
| Tracking | Meta Pixel and Conversions API | Funnel events |
| Backups | Amazon S3 | Database dumps |
| Testing | Jest, in-memory MongoDB | Money, order and security tests |

<img src="assets/divider.svg" width="100%" alt="">

## ◈ My role

I designed and built the whole product for the client: the React storefront and admin panel, the Express API, the data model, the order, stock, coupon and payment rules, the tracking integration, the tests, and the deployment and domain setup.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ What's in the private repository

This repository is a guided excerpt. These parts exist in the full project and are **not published here**:

| Area | Private |
|---|---|
| Backend | `app.ts` and `server.ts`, all 26 controllers and 26 more services, 23 models, 24 validators, the payment and admin services, the backup job, and about 65 import, migration and seed scripts |
| Frontend | Every page and component, the admin screens, the API clients, themes and brand assets |
| Tests | The other test files and the harness behind the sample |
| Configuration | Environment files, deployment settings, the CORS list, proxy configuration |
| Content | Product data, images, customer, order and payment records |

[`.env.example`](.env.example) lists the names of the variables the project reads, with placeholder values only.

<img src="assets/divider.svg" width="100%" alt="">

## ◈ Author

**Mhr Rony**: Full-stack developer (MERN and TypeScript) from Bangladesh. Founder of DevStation IT.

<p>
  <a href="https://mhrrony.com"><img src="https://img.shields.io/badge/Portfolio-mhrrony.com-0B0E1A?style=flat-square&logo=googlechrome&logoColor=9B8CFA" alt="Portfolio"></a>
  <a href="https://github.com/MHR-RONY"><img src="https://img.shields.io/badge/GitHub-MHR--RONY-0B0E1A?style=flat-square&logo=github&logoColor=EEF0FA" alt="GitHub"></a>
  <a href="https://devstationit.com"><img src="https://img.shields.io/badge/DevStation%20IT-devstationit.com-0B0E1A?style=flat-square&logo=googlechrome&logoColor=8B7CF6" alt="DevStation IT"></a>
</p>

<sub>All rights reserved. See [LICENSE](LICENSE). Please contact me before any use or collaboration.</sub>
