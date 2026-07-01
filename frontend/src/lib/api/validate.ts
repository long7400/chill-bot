import { z } from 'zod/v4'
import { NextResponse } from 'next/server'

/**
 * Validate request body against a Zod schema.
 * Returns parsed data on success, or a 422 NextResponse on failure.
 */
export function validateBody<T extends z.ZodType>(
  schema: T,
  body: unknown,
): { data: z.infer<T>; error: null } | { data: null; error: NextResponse } {
  const result = schema.safeParse(body)
  if (result.success) {
    return { data: result.data as z.infer<T>, error: null }
  }
  const errors = result.error.issues.map((i) => ({
    path: i.path.join('.'),
    message: i.message,
  }))
  return {
    data: null,
    error: NextResponse.json(
      { success: false, error: { code: 'VALIDATION', message: 'Invalid request body', details: errors } },
      { status: 422 },
    ),
  }
}
