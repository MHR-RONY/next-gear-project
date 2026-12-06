// Demonstrates: coupon validation plus an atomic claim. The usage cap is re-checked inside the update filter, which closes the race
// between two concurrent orders. A guarded release gives a use back on failure or cancellation.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import { Coupon } from '../models/coupon.model';
import { ApiError } from '../utils/ApiError';
import { CreateCouponInput, UpdateCouponInput } from '../validators/coupon.validators';

export async function validateCoupon(code: string, subtotal: number) {
  const coupon = await Coupon.findOne({ code: code.toUpperCase().trim() });

  if (!coupon || !coupon.isActive) {
    throw new ApiError(400, 'This coupon code is invalid or no longer active');
  }

  if (coupon.expiresAt && coupon.expiresAt < new Date()) {
    throw new ApiError(400, 'This coupon code has expired');
  }

  if (coupon.maxUses != null && coupon.usedCount >= coupon.maxUses) {
    throw new ApiError(400, 'This coupon code has reached its usage limit');
  }

  if (subtotal < coupon.minOrder) {
    throw new ApiError(
      400,
      `A minimum order of ${coupon.minOrder} is required to use this coupon`
    );
  }

  let discount: number;
  if (coupon.type === 'percent') {
    discount = Math.round((subtotal * coupon.value) / 100 * 100) / 100;
  } else {
    discount = Math.min(coupon.value, subtotal);
  }

  return {
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    discount,
  };
}

export async function claimCoupon(code: string, subtotal: number) {
  const result = await validateCoupon(code, subtotal);

  // Atomically increment usedCount only if the coupon is still active, unexpired,
  // and under its usage cap. Re-checking the cap inside the update filter closes
  // the race where two concurrent orders both pass validateCoupon and then both
  // increment past maxUses.
  const now = new Date();
  const claim = await Coupon.findOneAndUpdate(
    {
      code: result.code,
      isActive: true,
      $and: [
        { $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: now } }] },
        {
          $or: [
            { maxUses: { $exists: false } },
            { maxUses: null },
            { $expr: { $lt: ['$usedCount', '$maxUses'] } },
          ],
        },
      ],
    },
    { $inc: { usedCount: 1 } },
    { new: true },
  );

  if (!claim) {
    throw new ApiError(400, 'This coupon code is no longer available');
  }

  return result;
}

/**
 * Reverse a previous claim. Guarded so usedCount can never go negative. Called
 * when order creation fails after a claim, or when an order using the coupon is
 * cancelled.
 */
export async function releaseCoupon(code: string): Promise<void> {
  await Coupon.updateOne(
    { code: code.toUpperCase().trim(), usedCount: { $gt: 0 } },
    { $inc: { usedCount: -1 } },
  );
}

export async function listCoupons(
  page: number,
  limit: number,
  search?: string,
  status?: 'enabled' | 'disabled',
) {
  const skip = (page - 1) * limit;
  const filter: Record<string, unknown> = {};

  if (search) {
    filter['code'] = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }

  // Status maps to the raw isActive flag, matching the admin table's
  // enabled/disabled toggle. Filtering happens in the DB so the enabled/disabled
  // filter spans the whole coupon set, not just the current page.
  if (status === 'enabled') filter['isActive'] = true;
  if (status === 'disabled') filter['isActive'] = false;

  const [coupons, total] = await Promise.all([
    Coupon.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Coupon.countDocuments(filter),
  ]);

  return { coupons, total, page, limit, pages: Math.ceil(total / limit) };
}

export async function createCoupon(input: CreateCouponInput) {
  const existing = await Coupon.findOne({ code: input.code.toUpperCase().trim() });
  if (existing) {
    throw new ApiError(409, 'A coupon with this code already exists');
  }

  const coupon = await Coupon.create({
    ...input,
    code: input.code.toUpperCase().trim(),
    expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined,
  });

  return coupon;
}

export async function updateCoupon(id: string, input: UpdateCouponInput) {
  const update: Record<string, unknown> = { ...input };

  if (input.code) {
    update['code'] = input.code.toUpperCase().trim();
    const conflict = await Coupon.findOne({ code: update['code'], _id: { $ne: id } });
    if (conflict) {
      throw new ApiError(409, 'A coupon with this code already exists');
    }
  }

  if ('expiresAt' in input) {
    update['expiresAt'] = input.expiresAt ? new Date(input.expiresAt) : null;
  }

  if ('maxUses' in input && input.maxUses === null) {
    update['maxUses'] = undefined;
  }

  const coupon = await Coupon.findByIdAndUpdate(id, update, { new: true, runValidators: true });
  if (!coupon) throw new ApiError(404, 'Coupon not found');

  return coupon;
}

export async function deleteCoupon(id: string) {
  const coupon = await Coupon.findByIdAndDelete(id);
  if (!coupon) throw new ApiError(404, 'Coupon not found');
}

export async function toggleCoupon(id: string) {
  const coupon = await Coupon.findById(id);
  if (!coupon) throw new ApiError(404, 'Coupon not found');

  coupon.isActive = !coupon.isActive;
  await coupon.save();

  return coupon;
}

export async function getCouponUsage() {
  const { Order } = await import('../models/order.model');

  const rows = await Order.aggregate([
    { $match: { couponCode: { $exists: true, $nin: [null, ''] } } },
    {
      $lookup: {
        from: 'users',
        localField: 'user',
        foreignField: '_id',
        as: 'userDoc',
      },
    },
    { $unwind: { path: '$userDoc', preserveNullAndEmptyArrays: false } },
    {
      $group: {
        _id: '$couponCode',
        totalUses: { $sum: 1 },
        totalDiscount: { $sum: '$discount' },
        users: {
          $push: {
            userId: '$userDoc._id',
            name: '$userDoc.name',
            email: '$userDoc.email',
            orderId: '$_id',
            discount: '$discount',
            orderTotal: '$total',
            date: '$createdAt',
          },
        },
      },
    },
    { $sort: { totalUses: -1 } },
  ]);

  return rows.map((r) => ({
    code: r._id as string,
    totalUses: r.totalUses as number,
    totalDiscount: r.totalDiscount as number,
    users: r.users as {
      userId: string;
      name: string;
      email: string;
      orderId: string;
      discount: number;
      orderTotal: number;
      date: string;
    }[],
  }));
}
