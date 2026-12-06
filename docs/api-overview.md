# API overview

Method, route and purpose only. All routes are under `/api`. No request or response bodies.

Access levels: **Public**, **Auth** (signed in, not blocked), **Admin**. Every response uses one envelope: `{ success, message, data }`. Errors add a `code` and a field list.

## Auth (`/auth`)

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/admin-setup-status` | Public, limited | Whether the first admin exists |
| POST | `/admin-setup` | Public, one time | Create the first admin |
| POST | `/send-otp`, `/verify-otp` | Public, limited | Email code for sign-up |
| POST | `/register` | Public, limited | Create an account after verification |
| POST | `/login` | Public, lockout and limit | Sign in. Access token in the body, refresh token in a cookie |
| POST | `/refresh` | Cookie, limited | Rotate the refresh token |
| POST | `/logout` | Auth | End the session |
| GET | `/me` | Auth | Current user |
| POST | `/forgot-password`, `/verify-reset-otp`, `/reset-password` | Public, limited | Password reset by email code |

## Catalog and content (public)

| Mount | Purpose |
|---|---|
| `/products` | List with filters, detail, search. Reviews at `/products/:productId/reviews` |
| `/categories` | Category tree and listings |
| `/attribute-groups` | Filterable attributes per product type |
| `/product-sections`, `/product-section-banners` | Home page product rows and their banners |
| `/hero-banners`, `/side-banners`, `/category-banners` | Banners by place |
| `/offers` | Time-limited offers |
| `/site-settings`, `/shipping-settings` | Store identity, pickup locations, shipping rules |
| `/payment-methods` | Accounts shown at checkout |
| `/seo` and `/sitemap.xml`, `/robots.txt` | Crawler endpoints, outside the rate limiter |

## Cart, checkout and orders

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/cart` | Auth | The user's cart |
| POST | `/cart/items` | Auth | Add an item |
| PUT, DELETE | `/cart/items/:productId` | Auth | Change quantity, remove |
| DELETE | `/cart` | Auth | Empty the cart |
| POST | `/cart/merge` | Auth | Merge the guest cart into the saved cart after sign-in |
| POST | `/coupons/validate` | Auth | Check a code and return the discount |
| POST | `/orders` | Auth | Place an order |
| GET | `/orders`, `/orders/:id` | Auth | My orders |
| POST | `/orders/:id/cancel` | Auth | Cancel a pending or confirmed order |
| POST | `/orders/track` | Public, limited | Track by order number and phone together |
| POST | `/pre-orders` | Auth, upload limit | Request a pre-order with an image (type and magic-byte checked) |
| GET, POST, PUT, DELETE | `/addresses` | Auth | Saved addresses |
| POST | `/tracking/event` | Public, limited | Browser event bridge to the Conversions API |

## Admin (`/admin/*`, role `admin`)

| Mount | Purpose |
|---|---|
| `/admin` | Dashboard, users, orders, status changes |
| `/admin/payments` | List payments, change payment status (guarded transitions) |
| `/admin/payment-methods` | Manage the accounts shown at checkout |
| `/admin/analytics` | Sales, customers, products and cart analytics |
| `/admin/auto-discounts` | Automatic discount rules |
| `/admin/shipping-settings`, `/admin/site-settings` | Shipping rules and store settings |
| `/admin/hero-banners`, `/side-banners`, `/category-banners`, `/product-sections`, `/product-section-banners` | Content management |
| `/admin/newsletter` | Subscribers and broadcast |
| `/admin/telegram` | Order alert settings |
| `/pre-orders` (admin methods) | List, stats, status, delete |
| `/upload` | Image upload to Cloudinary, rate limited per user |

## Other

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/health` | Public, own limiter | Liveness check, registered before the general limiter |
