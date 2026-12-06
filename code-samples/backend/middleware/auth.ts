// Demonstrates: access-token authentication with distinct error codes, a blocked-user check, role guards and optional authentication.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ApiError } from '../utils/ApiError';
import { env } from '../config/env';
import { User } from '../models/user.model';
import { catchAsync } from '../utils/catchAsync';
import { AuthRequest } from '../types';

export const authenticate = catchAsync<AuthRequest>(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return next(new ApiError(401, 'Authentication required', [], 'NO_TOKEN'));
  }

  const token = authHeader.split(' ')[1];

  let decoded: { id: string };
  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as { id: string };
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      return next(new ApiError(401, 'Your session has expired. Please sign in again.', [], 'TOKEN_EXPIRED'));
    }
    if (err instanceof jwt.JsonWebTokenError) {
      return next(new ApiError(401, 'Invalid session. Please sign in again.', [], 'TOKEN_INVALID'));
    }
    return next(new ApiError(401, 'Authentication failed', [], 'AUTH_FAILED'));
  }

  const user = await User.findById(decoded.id).select('-password -refreshToken');
  if (!user) return next(new ApiError(401, 'Account not found. Please sign in again.', [], 'USER_NOT_FOUND'));

  if (user.isBlocked) {
    return next(new ApiError(403, 'Your account has been suspended. Please contact support.', [], 'ACCOUNT_BLOCKED'));
  }

  req.user = user;
  next();
});

export const requireRole = (...roles: string[]) => {
  return (req: AuthRequest, _res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have permission to access this resource.', [], 'FORBIDDEN'));
    }
    next();
  };
};

/**
 * Best-effort authentication for endpoints that are public but behave differently
 * for an authenticated admin (e.g. listing inactive records). Attaches req.user
 * when a valid, non-blocked access token is present; otherwise continues as an
 * anonymous request without throwing. Never blocks the request on a missing,
 * invalid, or expired token.
 */
export const optionalAuthenticate = catchAsync<AuthRequest>(async (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    next();
    return;
  }

  const token = authHeader.split(' ')[1];

  let decoded: { id: string };
  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as { id: string };
  } catch {
    // Anonymous fallback — an invalid/expired token simply means "not signed in".
    next();
    return;
  }

  const user = await User.findById(decoded.id).select('-password -refreshToken');
  if (user && !user.isBlocked) {
    req.user = user;
  }
  next();
});
