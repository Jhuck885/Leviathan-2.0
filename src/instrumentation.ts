/**
 * Server-side errors (render, route handler, server action): one structured console.error line
 * the host's runtime logs keep, and a row in the capped ClientErrorLog when it is set up.
 */
export function register() {}

type RequestInfo = { path?: string; method?: string };
type ErrorContext = { routerKind?: string; routePath?: string; routeType?: string };

export async function onRequestError(err: unknown, request: RequestInfo, context: ErrorContext) {
  const { cleanClientError, CLIENT_ERROR_EVENT } = await import('./lib/client-error');
  const e = (err && typeof err === 'object' ? err : { message: String(err) }) as { message?: string; stack?: string; digest?: string };
  const report = cleanClientError({
    where: 'server-' + String(context?.routeType || 'request'),
    message: String(e.message || 'Unknown error'),
    stack: String(e.stack || ''),
    digest: String(e.digest || ''),
    path: request?.path,
    userAgent: '',
  });
  if (!report) return;
  console.error(
    JSON.stringify({ event: CLIENT_ERROR_EVENT, side: 'server', at: new Date().toISOString(), route: context?.routePath || '', method: request?.method || '', ...report })
  );
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    const { storeClientError } = await import('./lib/client-error-store');
    await storeClientError(report, '');
  } catch {
    // The log line above is the record.
  }
}
