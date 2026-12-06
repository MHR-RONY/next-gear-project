// Demonstrates: oversell-proof stock. A conditional update (stock >= qty) with rollback of earlier lines, an idempotent
// stockApplied flag claimed atomically so two admin approvals cannot decrement twice, and compensation when a save fails.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import { Product } from '../models/product.model';
import { Order, IOrder } from '../models/order.model';
import { ApiError } from '../utils/ApiError';

/** The minimum item shape stock operations need. */
interface StockLine {
  product: unknown; // ObjectId | string — passed straight to a _id query
  qty: number;
  name?: string;
}

/**
 * Atomically decrement stock for each line, guarded so it can never go negative.
 * The filter `{ stock: { $gte: qty } }` + `$inc: -qty` is a single atomic op, so
 * two concurrent orders for the last unit cannot both succeed (matches the
 * conditional-$inc pattern used for coupon claiming — no transaction required,
 * which is important on standalone MongoDB where transactions are unavailable).
 *
 * If any line is short, every already-decremented line in this call is restored
 * before throwing, so a partial decrement never leaks. Throws ApiError(409).
 */
export async function decrementStock(items: StockLine[]): Promise<void> {
  const applied: StockLine[] = [];
  for (const item of items) {
    const res = await Product.updateOne(
      { _id: item.product, stock: { $gte: item.qty } },
      { $inc: { stock: -item.qty } },
    );
    if (res.modifiedCount === 0) {
      // Insufficient stock (or product gone). Compensate this call's decrements.
      if (applied.length) await restoreStock(applied);
      throw new ApiError(409, `Insufficient stock for "${item.name ?? 'an item'}"`);
    }
    applied.push(item);
  }
}

/**
 * Return stock for each line. Best-effort and non-throwing per line: restoring
 * is a compensation path and must not itself fail the caller. Unlike decrement
 * there is no guard — adding stock back can never be invalid.
 */
export async function restoreStock(items: StockLine[]): Promise<void> {
  await Promise.all(
    items.map((item) =>
      Product.updateOne({ _id: item.product }, { $inc: { stock: item.qty } }).catch((err) => {
        console.error(
          '[stock] failed to restore stock for product',
          String(item.product),
          err instanceof Error ? err.message : err,
        );
      }),
    ),
  );
}

/**
 * Apply an order's stock exactly once. Idempotent via the `stockApplied` flag:
 * a second call (e.g. pending->confirmed after a COD order already decremented
 * at placement) is a no-op. Throws ApiError(409) if any item is short, in which
 * case the flag is left false and nothing is decremented.
 *
 * Concurrency: the flag is flipped with a single atomic conditional update
 * (`stockApplied != true -> true`) BEFORE decrementing, so two concurrent admin
 * approvals of the SAME order cannot both pass the guard and decrement twice —
 * only the update that reports modifiedCount === 1 proceeds. (The per-line
 * `$gte` guard in decrementStock only prevents overselling across DIFFERENT
 * orders, not the same order applied twice.) The winning path also sets the
 * in-memory flag so a subsequent order.save() by the caller stays consistent.
 *
 * Returns true if it actually decremented stock this call (false if it was a
 * no-op), so the caller can compensate by restoring if a subsequent save fails.
 */
export async function applyOrderStock(order: IOrder): Promise<boolean> {
  if (order.stockApplied) return false;

  // Atomically claim the right to apply this order's stock. Losers of the race
  // get modifiedCount 0 and no-op, so the decrement below runs at most once.
  const claim = await Order.updateOne(
    { _id: order._id, stockApplied: { $ne: true } },
    { $set: { stockApplied: true } },
  );
  if (claim.modifiedCount === 0) {
    // Another call already applied (or is applying) this order's stock.
    order.stockApplied = true;
    return false;
  }

  try {
    await decrementStock(order.items as unknown as StockLine[]);
  } catch (err) {
    // Shortfall (or product gone): decrementStock already compensated its own
    // partial decrements. Release the claimed flag so it never lies and a later
    // legitimate apply can retry.
    await Order.updateOne({ _id: order._id }, { $set: { stockApplied: false } }).catch(() => {});
    order.stockApplied = false;
    throw err;
  }

  order.stockApplied = true;
  return true;
}

/**
 * Release an order's stock exactly once. Idempotent via `stockApplied`: only
 * restores when stock was actually taken, so a voided order that never held
 * stock (e.g. an unapproved online order) restores nothing. Sets the flag on the
 * in-memory document; the CALLER must persist it with order.save().
 *
 * Returns true if it actually restored stock this call (false if it was a
 * no-op), so the caller can compensate by re-decrementing if a save fails.
 */
export async function releaseOrderStock(order: IOrder): Promise<boolean> {
  if (!order.stockApplied) return false;
  await restoreStock(order.items as unknown as StockLine[]);
  order.stockApplied = false;
  return true;
}

/**
 * Best-effort reversal of a stock movement that was applied to the Product
 * collection but whose owning order then failed to persist. Never throws — a
 * compensation path must not mask the original save error. `moved` is the
 * direction that was applied: 'decremented' is undone by restoring, 'restored'
 * by decrementing again.
 */
export async function compensateStock(
  order: IOrder,
  moved: 'decremented' | 'restored',
): Promise<void> {
  const items = order.items as unknown as StockLine[];
  // Also correct the PERSISTED stockApplied flag. applyOrderStock now writes the
  // flag eagerly (to close the concurrent-apply race), so undoing its physical
  // decrement here must also flip the stored flag back — otherwise the DB would
  // read "applied" while stock is actually restored. Reversing a 'restored'
  // movement (re-decrement) conversely marks it applied again. Best-effort.
  const flagAfter = moved === 'decremented' ? false : true;
  order.stockApplied = flagAfter;
  await Order.updateOne({ _id: order._id }, { $set: { stockApplied: flagAfter } }).catch((err) => {
    console.error(
      '[stock] failed to compensate stockApplied flag for order',
      String(order._id),
      err instanceof Error ? err.message : err,
    );
  });
  if (moved === 'decremented') {
    await restoreStock(items);
  } else {
    // Undo a restore by decrementing again, without the guard's throw — this is
    // a compensation, not a fresh reservation, so a transient shortfall is just
    // logged rather than surfaced.
    await Promise.all(
      items.map((item) =>
        Product.updateOne({ _id: item.product }, { $inc: { stock: -item.qty } }).catch((err) => {
          console.error(
            '[stock] failed to compensate (re-decrement) product',
            String(item.product),
            err instanceof Error ? err.message : err,
          );
        }),
      ),
    );
  }
}
