import { ApiError } from '../utils/ApiError.js';

/**
 * Validates request body, query, or params against a Zod schema.
 */
export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new ApiError(400, 'Validation failed', details));
    }
    req[source] = result.data;
    return next();
  };
}
