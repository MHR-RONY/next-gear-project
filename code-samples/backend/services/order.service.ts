// Demonstrates: order creation. Prices come from the database, payment is validated before the coupon is claimed, the coupon
// claim and stock reservation are undone if the order cannot be created, notifications never block, and public tracking needs order and phone.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import mongoose from 'mongoose';
import { Order, IOrder } from '../models/order.model';
import { Product } from '../models/product.model';
import { PaymentMethod } from '../models/paymentMethod.model';
import { User } from '../models/user.model';
import { ApiError } from '../utils/ApiError';
import { CreateOrderInput, TrackOrderInput } from '../validators/order.validators';
import { claimCoupon, releaseCoupon } from './coupon.service';
import { decrementStock, restoreStock, releaseOrderStock, compensateStock } from './stock.service';
import { sendOrderConfirmationEmail } from './email.service';
import { computeShippingFee } from './shippingSettings.service';
import { computeAutoDiscount } from './autoDiscount.service';
import { sendOrderNotification } from './telegram.service';
import { getSiteSettings } from './siteSettings.service';
import * as meta from './meta.service';

/** Browser-context signals forwarded from the order request for CAPI matching. */
export type OrderTrackingContext = meta.TrackingContext;

/** Tracking hints returned to the client so it can fire a deduplicated Pixel mirror. */
export interface OrderTracking {
  /** Shared event_id for the Purchase; present only when a pixel mirror should fire. */
  purchaseEventId?: string;
  /** True when the browser should fire a Purchase Pixel with `purchaseEventId`. */
  firePixel: boolean;
}

const ONLINE_PAYMENT_METHODS = ['bkash', 'nagad', 'rocket', 'upay', 'other'] as const;
type OnlinePaymentMethod = (typeof ONLINE_PAYMENT_METHODS)[number];

function isOnlineMethod(method: string): method is OnlinePaymentMethod {
  return (ONLINE_PAYMENT_METHODS as readonly string[]).includes(method);
}

async function resolveProduct(key: string) {
  const query = mongoose.Types.ObjectId.isValid(key) ? { _id: key } : { slug: key };
  const product = await Product.findOne(query).select('_id name price images').lean();
  if (!product) throw new ApiError(404, `Product not found: ${key}`);
  return product;
}

export async function createOrder(
  userId: string,
  input: CreateOrderInput,
  ctx?: OrderTrackingContext,
) {
  // Build line items from authoritative DB values — never trust client-supplied
  // price/name/image. The client only controls which product, the quantity, and
  // the selected variant.
  const resolvedItems = await Promise.all(
    input.items.map(async (item) => {
      const product = await resolveProduct(item.product);
      return {
        product: product._id,
        name: product.name,
        image: product.images?.[0]?.url ?? '',
        price: product.price,
        qty: item.qty,
        variant: item.variant,
        selectedOptions: item.selectedOptions,
      };
    }),
  );

  const subtotal = resolvedItems.reduce((sum, item) => sum + item.price * item.qty, 0);

  // Resolve payment fields BEFORE claiming the coupon, so a payment-validation
  // failure never burns a coupon use. transactionId is normalized and checked for
  // reuse here; a partial-unique index on the collection is the race-safe backstop.
  const paymentFields: Record<string, unknown> = {};
  if (isOnlineMethod(input.paymentMethod)) {
    if (!input.paymentMethodId || !input.transactionId) {
      throw new ApiError(400, 'Payment method and transaction ID are required for online payment');
    }

    const method = await PaymentMethod.findById(input.paymentMethodId).lean();
    if (!method || !method.isActive) {
      throw new ApiError(400, 'The selected payment method is no longer available');
    }
    if (method.type !== input.paymentMethod) {
      throw new ApiError(400, 'Payment method type does not match the selected method');
    }

    const transactionId = input.transactionId.trim().toUpperCase();
    const duplicate = await Order.findOne({ transactionId }).select('_id').lean();
    if (duplicate) {
      throw new ApiError(409, 'This transaction ID has already been used for another order');
    }

    paymentFields['transactionId'] = transactionId;
    paymentFields['paymentMethodRef'] = method._id;
    paymentFields['paymentAccountSnapshot'] = {
      name: method.name,
      type: method.type,
      accountNumber: method.accountNumber,
      accountType: method.accountType,
    };
    // Awaiting admin verification of the transaction
    paymentFields['orderStatus'] = 'pending';
    paymentFields['paymentStatus'] = 'pending';
  } else if (input.paymentMethod === 'cod') {
    // COD orders are confirmed up front; payment collected on delivery
    paymentFields['orderStatus'] = 'confirmed';
    paymentFields['paymentStatus'] = 'pending';
  }

  // Resolve everything else that can fail — automatic discount, shipping fee,
  // and the pickup location — BEFORE claiming the coupon. These all hit the DB
  // and can throw; running them first means a coupon use is never burned by a
  // failure in one of them (previously the claim happened first and a throw
  // here leaked usedCount, permanently consuming a maxUses coupon).
  const auto = await computeAutoDiscount(subtotal);

  const shippingFee = await computeShippingFee({
    division: input.shippingAddress.division,
    district: input.shippingAddress.district,
    deliveryMethod: input.deliveryMethod,
    subtotal,
  });

  let pickupLocationName: string | undefined;
  if (input.deliveryMethod === 'pickup' && input.pickupLocationId) {
    const siteSettings = await getSiteSettings();
    const loc = siteSettings.pickupLocations.find((l) => l.id === input.pickupLocationId);
    if (loc) pickupLocationName = loc.name;
  }

  // Claim the coupon atomically (conditional $inc) as the LAST fallible step
  // before stock reservation and Order.create. Both of those release the coupon
  // in their own catch blocks, so once claimed here nothing can leak the use.
  let discount = 0;
  if (input.couponCode) {
    const couponResult = await claimCoupon(input.couponCode, subtotal);
    discount = couponResult.discount;
  }

  // Automatic discounts apply on top of any coupon. The combined discount is
  // capped at the subtotal so the order total can never go negative.
  discount = Math.min(subtotal, discount + auto.amount);
  const total = subtotal - discount + shippingFee;

  const orderData: Record<string, unknown> = {
    user: new mongoose.Types.ObjectId(userId),
    items: resolvedItems,
    shippingAddress: input.shippingAddress,
    paymentMethod: input.paymentMethod,
    deliveryMethod: input.deliveryMethod,
    couponCode: input.couponCode,
    notes: input.notes,
    subtotal,
    discount,
    shippingFee,
    total,
    // Best-effort request signals for admin analytics / fraud review.
    clientIp: ctx?.ip,
    clientUserAgent: ctx?.userAgent,
    ...(pickupLocationName ? { pickupLocationName } : {}),
    ...paymentFields,
  };

  // Reserve stock for orders that are confirmed at placement (COD). Online
  // orders stay pending and reserve stock only when an admin approves them. Done
  // just before Order.create so a shortfall fails the order cleanly (decrementStock
  // self-compensates its own partial decrements), and so the block below can
  // restore it if creation itself then fails.
  const reserveStockNow = orderData.orderStatus === 'confirmed';
  if (reserveStockNow) {
    try {
      await decrementStock(resolvedItems);
    } catch (err) {
      // Stock shortfall — return the coupon use claimed above before bailing.
      if (input.couponCode) await releaseCoupon(input.couponCode);
      throw err;
    }
    orderData.stockApplied = true;
  }

  // Create the order with compensation: if creation fails for any reason
  // (including the transactionId unique-index race), the claimed coupon use and
  // any reserved stock are returned so a failed order never permanently consumes
  // either.
  let order: IOrder;
  try {
    order = await Order.create(orderData);
  } catch (err) {
    if (input.couponCode) {
      await releaseCoupon(input.couponCode);
    }
    if (reserveStockNow) {
      await restoreStock(resolvedItems);
    }
    if (err && typeof err === 'object' && (err as { code?: number }).code === 11000) {
      throw new ApiError(409, 'This transaction ID has already been used for another order');
    }
    throw err;
  }

  // Keep the user's stored name in sync with the latest shipping address name.
  // The shipping name is what the customer actually goes by, and many older
  // accounts have an empty / auto-generated `name` (email prefix). This is a
  // best-effort, fire-and-forget update.
  const shippingName = order.shippingAddress?.name?.trim();
  if (shippingName) {
    void User.updateOne({ _id: userId }, { $set: { name: shippingName } }).catch((err) => {
      const message = err instanceof Error ? err.message : 'unknown error';
      console.error(`[order] failed to sync user name from shipping address (${userId}): ${message}`);
    });
  }

  // Send Telegram notification to admin (fire-and-forget, non-blocking)
  const user = await User.findById(userId).select('email name').lean();
  void sendOrderNotification({
    orderId: order._id.toString().slice(-6).toUpperCase(),
    customerName: order.shippingAddress.name,
    customerPhone: order.shippingAddress.phone,
    customerEmail: user?.email,
    items: order.items.map((item) => ({
      name: item.name,
      qty: item.qty,
      price: item.price,
      image: item.image,
      variant: item.variant,
      selectedOptions: item.selectedOptions?.map((o) => ({ groupName: o.groupName, value: o.value })),
    })),
    subtotal: order.subtotal,
    deliveryFee: order.shippingFee,
    discount: order.discount,
    total: order.total,
    paymentMethod: order.paymentMethod,
    deliveryMethod: order.deliveryMethod,
    pickupLocationName: order.pickupLocationName,
    shippingAddress: {
      division: order.shippingAddress.division,
      district: order.shippingAddress.district,
      city: order.shippingAddress.city,
      line1: order.shippingAddress.line1,
    },
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
  }).catch((err) => {
    console.error('[order] telegram order notification failed:', err instanceof Error ? err.message : err);
  });

  // Email is sent only when the order is confirmed at creation time (COD).
  // Online-payment orders stay pending until the admin approves the transaction
  // — that path triggers the email from payment.service.updatePaymentStatus.
  //
  // Purchase tracking follows the same split: for a confirmed COD order a
  // browser is present, so we fire the authoritative server-side Purchase now
  // and return the shared eventId for a deduplicated Pixel mirror. Online orders
  // fire their Purchase later, at admin approval, with no browser present.
  const tracking: OrderTracking = { firePixel: false };

  if (order.orderStatus === 'confirmed') {
    const user = await User.findById(userId).select('email name').lean();
    if (user?.email) {
      void sendOrderConfirmationEmail(order, { email: user.email, name: shippingName || user.name || '' }).catch((err) => {
        console.error('[order] order confirmation email failed:', err instanceof Error ? err.message : err);
      });
    }

    const purchaseEventId = await meta.trackPurchase(
      order,
      { email: user?.email, name: shippingName || user?.name },
      ctx,
    );
    if (purchaseEventId) {
      tracking.purchaseEventId = purchaseEventId;
      tracking.firePixel = true;
    }
  }

  return { order, tracking };
}

export async function listOrders(userId: string, page: number, limit: number) {
  const skip = (page - 1) * limit;
  const filter = { user: new mongoose.Types.ObjectId(userId) };

  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Order.countDocuments(filter),
  ]);

  return { orders, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function getOrder(userId: string, orderId: string) {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new ApiError(400, 'Invalid order ID');
  }

  const order = await Order.findOne({
    _id: orderId,
    user: new mongoose.Types.ObjectId(userId),
  }).lean();

  if (!order) throw new ApiError(404, 'Order not found');
  return order;
}

export async function cancelOrder(userId: string, orderId: string, reason?: string) {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new ApiError(400, 'Invalid order ID');
  }

  const order = await Order.findOne({
    _id: orderId,
    user: new mongoose.Types.ObjectId(userId),
  });

  if (!order) throw new ApiError(404, 'Order not found');

  const cancellable: string[] = ['pending', 'confirmed'];
  if (!cancellable.includes(order.orderStatus)) {
    throw new ApiError(400, 'This order cannot be cancelled at its current stage');
  }

  order.orderStatus = 'cancelled';
  if (reason) order.cancelReason = reason;

  // Return reserved stock to the pool. No-op for a still-pending order that never
  // reserved (online, awaiting approval); restores once for a confirmed COD order.
  // Mutates order.stockApplied, persisted by the save() below.
  const stockRestored = await releaseOrderStock(order);

  // Persist with compensation: if save fails after stock was restored, re-take it
  // so the freed stock and the unsaved stockApplied flag can never diverge.
  try {
    await order.save();
  } catch (err) {
    if (stockRestored) await compensateStock(order, 'restored');
    throw err;
  }

  // Return the coupon use to the pool. Safe to run at most once: a cancelled
  // order is no longer cancellable, so this path cannot execute twice.
  if (order.couponCode) {
    await releaseCoupon(order.couponCode);
  }

  return order;
}

/** Reduce free-form phone input to comparable digits (drops +, spaces, dashes). */
function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

/** Map internal order status to the 4-step tracking stage shown to customers. */
function toTrackingStage(orderStatus: string): 'confirmation' | 'processing' | 'shipping' | 'completed' {
  switch (orderStatus) {
    case 'processing':
      return 'processing';
    case 'shipped':
      return 'shipping';
    case 'delivered':
      return 'completed';
    default:
      // pending / confirmed / cancelled / refunded all rest at the first step
      return 'confirmation';
  }
}

/**
 * Public order tracking. Matches the order-number suffix against the order _id
 * AND the supplied phone against the shipping phone — both must match, so the
 * short, guessable suffix alone never reveals an order. Returns only
 * tracking-safe fields: no address, email, user id, transaction id, payment
 * account numbers, or request signals.
 */
export async function trackOrder(input: TrackOrderInput) {
  const term = input.orderNumber.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]+$/.test(term)) {
    throw new ApiError(404, 'No order found with these details');
  }

  // Suffix match on the stringified _id. Cap the candidate set so a very short
  // suffix can't pull a large slice of the collection into memory.
  const candidates = await Order.find({
    $expr: { $regexMatch: { input: { $toString: '$_id' }, regex: `${term}$`, options: 'i' } },
  })
    .sort({ createdAt: -1 })
    .limit(10)
    .lean();

  const wantedPhone = normalizePhone(input.phone);
  const order = candidates.find((o) => {
    const orderPhone = normalizePhone(o.shippingAddress?.phone ?? '');
    if (!orderPhone || !wantedPhone) return false;
    // Exact match, or one is a suffix of the other (tolerates country-code prefixes).
    return (
      orderPhone === wantedPhone ||
      orderPhone.endsWith(wantedPhone) ||
      wantedPhone.endsWith(orderPhone)
    );
  });

  // Same generic error whether the number or the phone was wrong — never reveal
  // that a given order number exists.
  if (!order) throw new ApiError(404, 'No order found with these details');

  const id = String(order._id);
  const itemCount = order.items.reduce((sum, it) => sum + it.qty, 0);

  return {
    orderNumber: id.slice(-6).toUpperCase(),
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    stage: toTrackingStage(order.orderStatus),
    createdAt: order.createdAt,
    items: order.items.map((it) => ({
      name: it.name,
      image: it.image,
      price: it.price,
      qty: it.qty,
    })),
    itemCount,
    subtotal: order.subtotal,
    discount: order.discount,
    shippingFee: order.shippingFee,
    total: order.total,
  };
}
