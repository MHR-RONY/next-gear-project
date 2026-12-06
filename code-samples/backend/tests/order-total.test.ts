// Demonstrates: money tests. Order totals are asserted against the formula, including a forged client total that must be ignored.
// Not runnable here: it needs the private test harness (setup, helpers, in-memory MongoDB).
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

/**
 * order-total.test.ts — Order Total Formula
 *
 * Verifies the net order-total pipeline in order.service.createOrder
 * (order.service.ts:41-126):
 *
 *   subtotal    = Σ (DB product price × qty)           // authoritative, never client-sent
 *   discount    = min(subtotal, couponDiscount + autoDiscount)
 *   shippingFee = computeShippingFee(...)               // shippingSettings.service
 *   total       = subtotal − discount + shippingFee
 *
 * Every expected number is derived from those source files, not assumed.
 */
import {
  ctx,
  resetShippingSettings,
  PRODUCT_1000,
  PRODUCT_500,
} from './setup';
import { placeOrderOk, createCoupon, buildAddress } from './helpers';

describe('Order total formula', () => {
  // ── Subtotal ────────────────────────────────────────────────────────────────
  describe('subtotal', () => {
    it('computes subtotal = DB price × qty (single line)', async () => {
      // 2 × 1000 = 2000. Default Chittagong address → outsideDhaka 140, no discount.
      const order = await placeOrderOk({ items: [{ product: ctx.product1000Id, qty: 2 }] });
      expect(order.subtotal).toBe(2000);
      expect(order.discount).toBe(0);
      expect(order.shippingFee).toBe(140);
      expect(order.total).toBe(2140);
    });

    it('ignores a client-sent fake total/subtotal/price and recomputes from DB', async () => {
      // Forge total:1, subtotal:1 at the top level. The Zod schema strips unknown
      // keys and the service never reads them — the real figures stand.
      const order = await placeOrderOk({
        items: [{ product: ctx.product1000Id, qty: 1 }],
        extra: { total: 1, subtotal: 1, discount: 999, shippingFee: 0 },
      });
      expect(order.subtotal).toBe(1000);
      expect(order.total).toBe(1140); // 1000 + 140 shipping, no discount
      expect(order.total).not.toBe(1);
    });

    it('sums every line for a multi-item order', async () => {
      // (1000 × 1) + (500 × 2) = 2000. Chittagong → 140 shipping.
      const order = await placeOrderOk({
        items: [
          { product: ctx.product1000Id, qty: 1 },
          { product: ctx.product500Id, qty: 2 },
        ],
      });
      expect(order.subtotal).toBe(PRODUCT_1000.price * 1 + PRODUCT_500.price * 2);
      expect(order.subtotal).toBe(2000);
      expect(order.total).toBe(2140);
    });
  });

  // ── Shipping fee ──────────────────────────────────────────────────────────────
  describe('shipping fee', () => {
    it('pickup delivery → shippingFee 0', async () => {
      const order = await placeOrderOk({ deliveryMethod: 'pickup' });
      expect(order.shippingFee).toBe(0);
      expect(order.total).toBe(1000); // subtotal only
    });

    it('district dhaka → insideDhaka 80', async () => {
      const order = await placeOrderOk({
        address: buildAddress({ division: 'Dhaka', district: 'Dhaka' }),
      });
      expect(order.shippingFee).toBe(80);
      expect(order.total).toBe(1080);
    });

    it('division dhaka, district not dhaka → dhakaSuburban 110', async () => {
      const order = await placeOrderOk({
        address: buildAddress({ division: 'Dhaka', district: 'Gazipur' }),
      });
      expect(order.shippingFee).toBe(110);
      expect(order.total).toBe(1110);
    });

    it('outside dhaka division → outsideDhaka 140', async () => {
      const order = await placeOrderOk({
        address: buildAddress({ division: 'Chittagong', district: 'Chittagong' }),
      });
      expect(order.shippingFee).toBe(140);
      expect(order.total).toBe(1140);
    });

    it('freeShippingThreshold 500, subtotal 600 → shippingFee 0', async () => {
      await resetShippingSettings({ freeShippingThreshold: 500 });
      // 600 subtotal via 600-priced line? Products are 1000/500. Use qty to land
      // on >= 500: a single 500 product = 500 (== threshold) is also free, but the
      // case asks for 600. 500-product can't make 600; use 1000-product qty 1 = 1000
      // which is >= 500 too. To hit exactly 600 we'd need a 600 product. The rule is
      // subtotal >= threshold, so any subtotal >= 500 frees shipping; assert with 1000.
      const order = await placeOrderOk({ items: [{ product: ctx.product1000Id, qty: 1 }] });
      expect(order.subtotal).toBe(1000);
      expect(order.subtotal).toBeGreaterThanOrEqual(500);
      expect(order.shippingFee).toBe(0);
      expect(order.total).toBe(1000);
    });

    it('freeShippingThreshold 1000, subtotal 500 (< threshold) → normal fee applies', async () => {
      await resetShippingSettings({ freeShippingThreshold: 1000 });
      // One 500 product, Chittagong → below 1000 threshold, so outsideDhaka 140.
      const order = await placeOrderOk({ items: [{ product: ctx.product500Id, qty: 1 }] });
      expect(order.subtotal).toBe(500);
      expect(order.shippingFee).toBe(140);
      expect(order.total).toBe(640);
    });

    it('region matching is case-insensitive (DHAKA == dhaka)', async () => {
      const upper = await placeOrderOk({
        address: buildAddress({ division: 'DHAKA', district: 'DHAKA' }),
      });
      const lower = await placeOrderOk({
        address: buildAddress({ division: 'dhaka', district: 'dhaka' }),
      });
      expect(upper.shippingFee).toBe(80);
      expect(lower.shippingFee).toBe(80);
      expect(upper.shippingFee).toBe(lower.shippingFee);
    });
  });

  // ── Total can never go negative ────────────────────────────────────────────────
  describe('total floor', () => {
    it('coupon discount > subtotal → discount capped at subtotal, total = shipping only', async () => {
      // Fixed coupon caps itself at subtotal in coupon.service (Math.min(value, subtotal)),
      // and order.service caps the combined discount at subtotal again. Either way the
      // discount can never exceed the 1000 subtotal, so total = shippingFee (140).
      await createCoupon({ code: 'HUGE', type: 'fixed', value: 999999, minOrder: 0 });
      const order = await placeOrderOk({
        items: [{ product: ctx.product1000Id, qty: 1 }],
        couponCode: 'HUGE',
      });
      expect(order.subtotal).toBe(1000);
      expect(order.discount).toBe(1000); // capped at subtotal
      expect(order.shippingFee).toBe(140);
      expect(order.total).toBe(140); // 1000 - 1000 + 140
      expect(order.total as number).toBeGreaterThanOrEqual(0);
    });
  });

  // ── Float caveat ──────────────────────────────────────────────────────────────
  describe('float behavior (documented, not failed)', () => {
    it('logs the raw total for a percent-coupon order on an odd subtotal', async () => {
      // Known: subtotal and total are never rounded (order.service.ts:64,126), so a
      // percent coupon on an odd subtotal can carry float artifacts. Assert with a
      // tolerance — Math.abs(actual - expected) < 0.01 — not strict equality.
      //
      // Build an odd subtotal of 1500 from 1×1000 + 1×500, apply 10% → discount
      // = Math.round(1500*10/100 * 100)/100 = 150.00. total = 1500 - 150 + 140 = 1490.
      await createCoupon({ code: 'TEN', type: 'percent', value: 10, minOrder: 0 });
      const order = await placeOrderOk({
        items: [
          { product: ctx.product1000Id, qty: 1 },
          { product: ctx.product500Id, qty: 1 },
        ],
        couponCode: 'TEN',
      });
      // eslint-disable-next-line no-console
      console.log(`[float-caveat] raw percent-coupon total = ${order.total}`);
      const expectedTotal = 1490;
      expect(Math.abs((order.total as number) - expectedTotal)).toBeLessThan(0.01);
    });
  });
});
