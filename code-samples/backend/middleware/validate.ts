// Demonstrates: Zod validation middleware that replaces the body with the parsed value.
// Copied from the production source with only this header added. Not runnable on its own: the models, config and services around it are private.

import { Request, Response, NextFunction } from 'express';
import { ZodSchema } from 'zod';
import { ApiError } from '../utils/ApiError';

export const validate = (schema: ZodSchema) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const errors = result.error.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      return next(new ApiError(422, 'Validation failed', errors));
    }
    req.body = result.data;
    next();
  };
};
