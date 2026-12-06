# Database design

MongoDB with Mongoose. Models and relations only. There is no real data in this repository.

```mermaid
erDiagram
  USER ||--o| CART : has
  USER ||--o{ ORDER : places
  USER ||--o{ ADDRESS : saves
  USER ||--o{ REVIEW : writes
  USER ||--o{ PRE_ORDER : requests
  CATEGORY ||--o{ PRODUCT : groups
  CATEGORY ||--o{ CATEGORY : parent_of
  PRODUCT ||--o{ REVIEW : receives
  ATTRIBUTE_GROUP ||--o{ PRODUCT : describes
  PRODUCT_SECTION }o--o{ PRODUCT : features
  ORDER }o--o{ PRODUCT : snapshots
  ORDER }o--o| COUPON : applies_by_code
  ORDER }o--o| PAYMENT_METHOD : paid_through
  ORDER ||--o{ ORDER_AUDIT_LOG : records
  ORDER ||--o{ META_EVENT : tracked_by

  USER {
    string name
    string email
    string role "user, admin"
    boolean isBlocked
    string refreshToken "select false"
  }
  PRODUCT {
    string name
    string slug
    number price
    number stock
    array images
    object specs
    array variants
  }
  ORDER {
    array items "name, price, image, qty copied"
    object shippingAddress "division, district, city"
    string paymentMethod "cod, bkash, nagad, rocket, upay, other"
    string paymentStatus "pending, paid, failed, refunded"
    string orderStatus "7 states"
    string deliveryMethod "courier, pickup"
    number subtotal
    number discount
    number shippingFee
    number total
    string transactionId "partial unique index"
    boolean stockApplied
  }
  COUPON {
    string code
    string type "percent, fixed"
    number value
    number minOrder
    number maxUses
    number usedCount
    date expiresAt
  }
  PAYMENT_METHOD {
    string type
    string accountNumber
    boolean isActive
  }
  META_EVENT {
    string eventName
    string eventId "unique"
    string status "pending, sent, failed"
    number attempts
  }
```

Other models: `Category`, `AttributeGroup`, `ProductSection`, `ProductSectionBanner`, `HeroBanner`, `SideBanner`, `CategoryBanner`, `Offer`, `AutoDiscount`, `ShippingSettings`, `SiteSettings`, `OrderAuditLog`, `Otp`, `Review`, `Address`, `PreOrder`.

## Design choices

- **Order lines are snapshots.** Name, price, image, quantity and variant are copied when the order is placed.
- **Payment account snapshot.** An online order stores the account the customer was told to pay, so changing the shop's account later does not rewrite history.
- **Partial unique index on `transactionId`.** The index covers only orders whose transaction ID is a string, so cash-on-delivery orders (no ID) never collide, and the same ID cannot pay two orders even under two simultaneous requests.
- **`stockApplied` flag.** It records whether this order has already taken stock, so approving, cancelling or refunding is idempotent.
- **Coupon counter.** `usedCount` is changed only with conditional increments, never read-modify-write.
- **Indexes for the hot queries.** `(user, createdAt)` for "my orders", `(orderStatus)` for the admin queue, and `(paymentStatus, createdAt)` for the payments page.
- **Meta events as a queue.** Events are stored before sending, with an attempt count, so a failed send can be retried.
- **Secrets hidden by default.** `password` and `refreshToken` are `select: false` and are explicitly excluded when a user is loaded.

## Known limits

- Money fields are `Number` (floating point), not integer minor units.
- The tracking number and several admin notes are plain strings on the order.
