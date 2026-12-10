import { z } from 'zod';
import { ERROR_CODES } from '../errors/app-error';

/** Body of every error response. */
export const errorResponseSchema = z
  .strictObject({
    error: z.strictObject({
      code: z.enum(Object.values(ERROR_CODES)).meta({ description: 'Machine-readable error code' }),
      message: z.string().meta({ description: 'Human-readable summary' }),
      details: z
        .array(z.strictObject({ field: z.string(), message: z.string() }))
        .optional()
        .meta({ description: 'One entry per invalid input, when there are any' }),
      requestId: z.uuid().meta({ description: 'Same value as the X-Request-Id response header' }),
    }),
  });

/** Pagination metadata returned next to every list. */
export const pageMetaSchema = z.strictObject({
  page: z.number().int(),
  limit: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});
