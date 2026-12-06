// Demonstrates: stripping Mongo operator keys and prototype-pollution keys from body, query and params.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import { Request, Response, NextFunction } from 'express';

/**
 * Defense-in-depth against NoSQL operator injection. Recursively strips keys that
 * begin with `$` (Mongo operators, e.g. `$gt`, `$where`) from request payloads, so
 * a crafted body/query like `{ "email": { "$ne": null } }` can never reach a
 * Mongoose query.
 *
 * This complements per-route Zod validation (which already rejects unknown keys on
 * strict schemas) — it is a blanket safety net for any route that builds a query
 * from user input. Keys are removed in place; values are left untouched.
 *
 * Note: only `$`-prefixed and prototype-pollution keys are stripped. Dotted keys
 * are intentionally allowed, since legitimate user data uses them (e.g. product
 * `specs` keys), and Mongoose does not treat dots in plain document objects as
 * path traversal — the dotted-path risk lives in server-built query filters, which
 * are assembled from Zod-validated fields, not raw request objects.
 */
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeValue(value: unknown): void {
  if (Array.isArray(value)) {
    for (const item of value) sanitizeValue(item);
    return;
  }
  if (value === null || typeof value !== 'object') return;

  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || FORBIDDEN_KEYS.has(key)) {
      delete obj[key];
      continue;
    }
    sanitizeValue(obj[key]);
  }
}

export function sanitizeRequest(req: Request, _res: Response, next: NextFunction): void {
  // req.query is a getter-only property on some Express setups; mutate its
  // contents in place rather than reassigning the object.
  if (req.body) sanitizeValue(req.body);
  if (req.query) sanitizeValue(req.query);
  if (req.params) sanitizeValue(req.params);
  next();
}
