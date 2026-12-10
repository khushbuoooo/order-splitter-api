import type { z } from 'zod';
import { ValidationError } from '../errors/app-error';

const ROOT_FIELD = '(root)';

/** Parses untrusted input with a schema, throwing a ValidationError that lists every problem. */
export function parseRequest<Schema extends z.ZodType>(schema: Schema, input: unknown): z.output<Schema> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new ValidationError(
      result.error.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.map(String).join('.') : ROOT_FIELD,
        message: issue.message,
      })),
    );
  }
  return result.data;
}
