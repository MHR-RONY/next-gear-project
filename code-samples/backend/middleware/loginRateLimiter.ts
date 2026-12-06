// Demonstrates: per-IP login lockout with expiry cleanup. Per IP on purpose, so an attacker cannot lock a real admin out by email.
// Known limit: counters live in one process's memory.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import { Request, Response, NextFunction } from 'express';
import { ApiError } from '../utils/ApiError';
import { env } from '../config/env';

interface FailedAttempt {
  count: number;
  blockedUntil: number | null;
  firstAttempt: number;
  lastAttempt: number;
}

// In-memory store for failed login attempts per IP
const failedAttempts = new Map<string, FailedAttempt>();

const MAX_FAILED_ATTEMPTS = 5;
const BLOCK_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

// Periodic cleanup of expired entries
setInterval(() => {
  const now = Date.now();
  for (const [ip, attempt] of failedAttempts.entries()) {
    // Remove if block expired and no recent attempts
    if (attempt.blockedUntil && attempt.blockedUntil < now) {
      failedAttempts.delete(ip);
    }
    // Remove if last attempt was more than 1 hour ago
    else if (!attempt.blockedUntil && now - attempt.lastAttempt > CLEANUP_INTERVAL_MS) {
      failedAttempts.delete(ip);
    }
  }
}, CLEANUP_INTERVAL_MS);

/**
 * Middleware to check if IP is blocked due to too many failed login attempts.
 * Must be placed BEFORE the login controller.
 */
export function checkLoginRateLimit(req: Request, _res: Response, next: NextFunction): void {
  // Skip in development
  if (env.NODE_ENV === 'development') {
    return next();
  }

  const ip = req.ip || 'unknown';
  const attempt = failedAttempts.get(ip);

  if (attempt?.blockedUntil) {
    const now = Date.now();
    if (attempt.blockedUntil > now) {
      const remainingMinutes = Math.ceil((attempt.blockedUntil - now) / 60000);
      return next(new ApiError(
        429,
        `Too many failed login attempts. Please try again in ${remainingMinutes} minute${remainingMinutes > 1 ? 's' : ''}.`
      ));
    } else {
      // Block expired, reset
      failedAttempts.delete(ip);
    }
  }

  next();
}

/**
 * Records a failed login attempt for the IP.
 * Call this from the auth service when login fails.
 */
export function recordFailedLogin(ip: string): void {
  if (env.NODE_ENV === 'development') return;

  const now = Date.now();
  const attempt = failedAttempts.get(ip);

  if (!attempt) {
    failedAttempts.set(ip, {
      count: 1,
      blockedUntil: null,
      firstAttempt: now,
      lastAttempt: now,
    });
  } else {
    attempt.count += 1;
    attempt.lastAttempt = now;

    if (attempt.count >= MAX_FAILED_ATTEMPTS) {
      attempt.blockedUntil = now + BLOCK_DURATION_MS;
      console.warn(`[Security] IP ${ip} blocked for 15 minutes after ${attempt.count} failed login attempts`);
    }
  }
}

/**
 * Clears failed login attempts for the IP after successful login.
 * Call this from the auth service when login succeeds.
 */
export function clearFailedLogin(ip: string): void {
  failedAttempts.delete(ip);
}

/**
 * Get current failed attempt count for an IP (for testing/monitoring).
 */
export function getFailedAttempts(ip: string): FailedAttempt | undefined {
  return failedAttempts.get(ip);
}
