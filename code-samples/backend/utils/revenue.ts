// Demonstrates: one canonical definition of revenue, in both query form and aggregation-expression form, so every dashboard agrees.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

/**
 * Canonical revenue definition for Next Gear.
 *
 * Every revenue/sales aggregation in the app MUST use these helpers so that the
 * dashboard, sales analytics, order stats, VIP spend, and payments stats all
 * agree on what "revenue" means. Defining it in one place is what prevents the
 * three-different-numbers problem.
 *
 * An order counts as realized revenue when BOTH hold:
 *   1. It is not cancelled or refunded (money was not reversed), AND
 *   2. It was actually collected — either the payment is marked `paid`, or it is
 *      a Cash-on-Delivery order that reached `delivered` (cash collected by the
 *      courier). COD stays `paymentStatus: 'pending'` until delivery, so without
 *      the second branch every COD sale would be invisible to revenue.
 *
 * Two shapes are exported because MongoDB needs different syntax depending on
 * where the rule is applied:
 *   - `revenueMatch`      — a query document for a `$match` stage (or `find`).
 *                           Safe to spread alongside other keys (e.g. createdAt);
 *                           do NOT spread it next to a sibling `$or` — merge under
 *                           `$and` or use `revenueCondExpr` instead.
 *   - `revenueCondExpr`   — an aggregation boolean expression for use inside
 *                           `$cond` / `$expr`, e.g. a conditional `$sum` that
 *                           must run alongside other (non-revenue) accumulators
 *                           in the same `$group`.
 */

export const REVENUE_EXCLUDED_STATUSES = ['cancelled', 'refunded'];

/**
 * Query-document form, for `$match` stages. Spread it alongside extra filters:
 *   { $match: { ...revenueMatch, createdAt: { $gte: from, $lte: to } } }
 */
export const revenueMatch: Record<string, unknown> = {
  orderStatus: { $nin: REVENUE_EXCLUDED_STATUSES },
  $or: [
    { paymentStatus: 'paid' },
    { paymentMethod: 'cod', orderStatus: 'delivered' },
  ],
};

/**
 * Aggregation-expression form, equivalent to `revenueMatch`. Use inside a
 * conditional accumulator so a single `$group` can compute revenue and other
 * status buckets at once:
 *   totalRevenue: { $sum: { $cond: [revenueCondExpr, '$total', 0] } }
 */
export const revenueCondExpr: Record<string, unknown> = {
  $and: [
    { $not: [{ $in: ['$orderStatus', REVENUE_EXCLUDED_STATUSES] }] },
    {
      $or: [
        { $eq: ['$paymentStatus', 'paid'] },
        {
          $and: [
            { $eq: ['$paymentMethod', 'cod'] },
            { $eq: ['$orderStatus', 'delivered'] },
          ],
        },
      ],
    },
  ],
};
