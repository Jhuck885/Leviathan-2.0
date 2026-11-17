import { NextResponse } from 'next/server';
import { InvalidJsonError, PublicError } from './public-error';

export { INVALID_JSON_MESSAGE, InvalidJsonError, PublicError } from './public-error';

/** Reads the JSON request body. Throws InvalidJsonError when it is not valid JSON. */
export async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new InvalidJsonError();
  }
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

/**
 * The answer for an error a route did not handle itself. A PublicError keeps its message and
 * status; anything else is logged on the server and answers 500 with `fallback` only.
 */
export function errorResponse(label: string, err: unknown, fallback: string): NextResponse {
  if (err instanceof PublicError) {
    if (err.status >= 500) console.error(label, err);
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error(label, err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
