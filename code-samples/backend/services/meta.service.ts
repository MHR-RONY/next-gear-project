// Demonstrates: Meta Conversions API server events. Each event is stored as pending before the network call, deduplicated by event ID,
// retried with an attempt cap, and never throws into order placement.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import crypto from 'crypto';
import { IOrder } from '../models/order.model';
import { Product } from '../models/product.model';
import { MetaEvent, IMetaEvent, MetaEventSource } from '../models/metaEvent.model';
import { isMetaEnabled, getCapiEndpoint, metaConfig } from '../config/meta';
import { buildUserData, BuildUserDataInput, MetaUserData } from '../utils/metaHash';

/**
 * Meta Conversions API service.
 *
 * Every event is persisted to the `metaevents` collection with status
 * `pending` BEFORE the network call, so a failed send can always be retried.
 * No method here ever throws into its caller — tracking must never break order
 * placement or page rendering. When Meta is not configured the whole module is
 * a graceful no-op.
 */

// Stop retrying after this many attempts so a permanently-broken event
// (e.g. malformed payload) does not loop forever.
const MAX_ATTEMPTS = 5;
// Per-request network timeout, so a hung Graph API call cannot pile up.
const REQUEST_TIMEOUT_MS = 8000;
// How many failed events one retry sweep processes.
const RETRY_BATCH_SIZE = 50;

/** Browser-context signals forwarded from the request that triggered an event. */
export interface TrackingContext {
  ip?: string;
  userAgent?: string;
  fbp?: string;
  fbc?: string;
  eventSourceUrl?: string;
}

/** A single Conversions API event object (the items of the `data` array). */
interface CapiEvent {
  event_name: string;
  event_time: number;
  event_id: string;
  action_source: 'website';
  event_source_url?: string;
  user_data: MetaUserData;
  custom_data?: Record<string, unknown>;
}

/** Shape accepted from the frontend bridge, after Zod validation. */
export interface BridgeEventInput {
  eventName: string;
  eventId: string;
  eventSourceUrl?: string;
  customData?: {
    value?: number;
    currency?: string;
    contentIds?: string[];
    contentName?: string;
    contentCategory?: string;
    searchString?: string;
    numItems?: number;
  };
}

/** Maps the frontend's camelCase customData to Meta's snake_case fields. */
function mapCustomData(custom?: BridgeEventInput['customData']): Record<string, unknown> | undefined {
  if (!custom) return undefined;
  const out: Record<string, unknown> = {};
  if (custom.value !== undefined) out.value = custom.value;
  if (custom.currency) out.currency = custom.currency;
  if (custom.contentIds?.length) {
    out.content_ids = custom.contentIds;
    out.content_type = 'product';
  }
  if (custom.contentName) out.content_name = custom.contentName;
  if (custom.contentCategory) out.content_category = custom.contentCategory;
  if (custom.searchString) out.search_string = custom.searchString;
  if (custom.numItems !== undefined) out.num_items = custom.numItems;
  return Object.keys(out).length ? out : undefined;
}

/**
 * POST a persisted event to the Graph API and update its status in place.
 * Increments `attempts`, records the response or error, and never throws.
 */
async function dispatch(doc: IMetaEvent): Promise<void> {
  doc.attempts += 1;

  // fetch is global in Node 18+. Guard so an older runtime fails loudly in the
  // log (and the event stays retryable) instead of crashing.
  if (typeof fetch !== 'function') {
    doc.status = 'failed';
    doc.lastError = 'global fetch is unavailable (requires Node 18+)';
    await doc.save();
    console.error('[meta] global fetch unavailable — upgrade to Node 18+');
    return;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const body: Record<string, unknown> = {
      data: [doc.payload],
      access_token: metaConfig.accessToken,
    };
    if (metaConfig.testEventCode) body.test_event_code = metaConfig.testEventCode;

    const res = await fetch(getCapiEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;

    if (!res.ok) {
      doc.status = 'failed';
      doc.lastError = `Graph API ${res.status}: ${JSON.stringify(json)}`;
      doc.lastResponse = json;
      await doc.save();
      console.error(`[meta] event ${doc.eventName} (${doc.eventId}) failed: ${doc.lastError}`);
      return;
    }

    doc.status = 'sent';
    doc.sentAt = new Date();
    doc.lastResponse = json;
    doc.lastError = undefined;
    await doc.save();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown error';
    doc.status = 'failed';
    doc.lastError = message;
    await doc.save();
    console.error(`[meta] event ${doc.eventName} (${doc.eventId}) send error: ${message}`);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Persist a CAPI event (status `pending`) then attempt to send it. Returns the
 * event id, or undefined when Meta is disabled. Safe to call fire-and-forget.
 */
async function persistAndSend(
  event: CapiEvent,
  meta: { source: MetaEventSource; orderId?: string },
): Promise<string | undefined> {
  if (!isMetaEnabled()) return undefined;

  try {
    // Upsert on the unique eventId so a duplicate trigger cannot crash on the
    // unique index — we reuse the existing record instead.
    const doc = await MetaEvent.findOneAndUpdate(
      { eventId: event.event_id },
      {
        $setOnInsert: {
          eventName: event.event_name,
          eventId: event.event_id,
          source: meta.source,
          status: 'pending',
          payload: event as unknown as Record<string, unknown>,
          attempts: 0,
          orderId: meta.orderId,
        },
      },
      { upsert: true, new: true },
    );

    // Only dispatch freshly-created pending events; an already-sent duplicate
    // is left untouched (true deduplication).
    if (doc.status === 'pending' && doc.attempts === 0) {
      await dispatch(doc);
    }
    return event.event_id;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown error';
    console.error(`[meta] failed to persist event ${event.event_name}: ${message}`);
    return event.event_id;
  }
}

/**
 * Track an event that originated in the browser (PageView, ViewContent,
 * Search, AddToCart, InitiateCheckout, AddPaymentInfo). The browser already
 * fired the Pixel with this same `eventId`; here we mirror it server-side so
 * Meta deduplicates the pair.
 */
export async function trackBridgeEvent(
  input: BridgeEventInput,
  ctx: TrackingContext,
): Promise<string | undefined> {
  const event: CapiEvent = {
    event_name: input.eventName,
    event_time: Math.floor(Date.now() / 1000),
    event_id: input.eventId,
    action_source: 'website',
    event_source_url: input.eventSourceUrl ?? ctx.eventSourceUrl,
    user_data: buildUserData({
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      fbp: ctx.fbp,
      fbc: ctx.fbc,
    }),
    custom_data: mapCustomData(input.customData),
  };

  return persistAndSend(event, { source: 'bridge' });
}

/** Minimal customer fields needed to build hashed Purchase user_data. */
export interface PurchaseCustomer {
  email?: string;
  name?: string;
}

/**
 * Resolve an order's product ObjectIds back to their catalog slugs.
 *
 * Order items store `product` as an ObjectId ref, but every browser-side event
 * (ViewContent, AddToCart, the Pixel Purchase mirror) identifies products by
 * slug. The server Purchase must use the SAME ids or it won't match the rest of
 * the funnel in Events Manager. Missing products fall back to the ObjectId
 * string so we still send a stable id.
 */
async function resolveProductSlugs(order: IOrder): Promise<Map<string, string>> {
  const ids = order.items.map((item) => item.product);
  const products = await Product.find({ _id: { $in: ids } })
    .select('slug')
    .lean();

  const slugByObjectId = new Map<string, string>();
  for (const product of products) {
    slugByObjectId.set(String(product._id), product.slug);
  }
  return slugByObjectId;
}

/**
 * Track a Purchase from a verified, persisted order. This is the authoritative
 * server-side Purchase event. Returns the generated `eventId` so the caller can
 * hand it to the browser, which fires a Pixel mirror with the same id for
 * deduplication. Safe to call fire-and-forget.
 */
export async function trackPurchase(
  order: IOrder,
  customer: PurchaseCustomer,
  ctx?: TrackingContext,
): Promise<string | undefined> {
  if (!isMetaEnabled()) return undefined;

  const eventId = crypto.randomUUID();
  const orderId = String(order._id);

  const userInfo: BuildUserDataInput = {
    email: customer.email,
    name: order.shippingAddress?.name ?? customer.name,
    phone: order.shippingAddress?.phone,
    city: order.shippingAddress?.city,
    district: order.shippingAddress?.district,
    postalCode: order.shippingAddress?.postalCode,
    ip: ctx?.ip,
    userAgent: ctx?.userAgent,
    fbp: ctx?.fbp,
    fbc: ctx?.fbc,
  };

  // Resolve slugs, build, persist and send — all off the critical path. Order
  // placement never waits on the Graph API; the event is persisted first so a
  // failed send is still retried. The eventId is returned immediately for the
  // browser's deduplicated Pixel mirror.
  void (async () => {
    const slugByObjectId = await resolveProductSlugs(order);
    const contentId = (item: IOrder['items'][number]): string =>
      slugByObjectId.get(String(item.product)) ?? String(item.product);

    const event: CapiEvent = {
      event_name: 'Purchase',
      event_time: Math.floor(Date.now() / 1000),
      event_id: eventId,
      action_source: 'website',
      event_source_url: ctx?.eventSourceUrl,
      user_data: buildUserData(userInfo),
      custom_data: {
        currency: 'BDT',
        value: order.total,
        content_type: 'product',
        content_ids: order.items.map(contentId),
        contents: order.items.map((item) => ({
          id: contentId(item),
          quantity: item.qty,
          item_price: item.price,
        })),
        num_items: order.items.reduce((sum, item) => sum + item.qty, 0),
        order_id: orderId,
      },
    };

    await persistAndSend(event, { source: 'server', orderId });
  })().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : 'unknown error';
    console.error(`[meta] purchase event for order ${orderId} failed: ${message}`);
  });

  return eventId;
}

/**
 * Re-send events stuck in `failed` (under the attempt cap), oldest first.
 * Called by the background interval and the manual retry script.
 */
export async function retryFailedEvents(): Promise<{ found: number; retried: number; sent: number }> {
  if (!isMetaEnabled()) return { found: 0, retried: 0, sent: 0 };

  const failed = await MetaEvent.find({ status: 'failed', attempts: { $lt: MAX_ATTEMPTS } })
    .sort({ createdAt: 1 })
    .limit(RETRY_BATCH_SIZE);

  let sent = 0;
  for (const doc of failed) {
    await dispatch(doc);
    if (doc.status === 'sent') sent += 1;
  }

  if (failed.length > 0) {
    console.log(`[meta] retry sweep: ${failed.length} found, ${sent} now sent`);
  }
  return { found: failed.length, retried: failed.length, sent };
}
