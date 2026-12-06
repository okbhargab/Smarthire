import { AppError } from './errors.js';

/**
 * Parses req.body against a Zod schema and attaches validated data to req.validatedBody.
 */
export function validateBody(schema) {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid request payload', issues));
    }
    req.validatedBody = result.data;
    return next();
  };
}