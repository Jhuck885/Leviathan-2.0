/**
 * Server-side errors (render, route handler, server action): one structured console.error line
 * the host's runtime logs keep. Same privacy as the page reports: type, code locations, digest and
 * the route with ids redacted; never the message, stack text, query or a book number.
 */
export function register() {}

type RequestInfo = { path?: string; method?: string };
type ErrorContext = { routerKind?: string; routePath?: string; routeType?: string };

export async function onRequestError(err: unknown, request: RequestInfo, context: ErrorContext) {
  const { reportFor, cleanErrorPath, CLIENT_ERROR_EVENT } = await import('./lib/client-error');
  const report = reportFor(err, 'server-' + String(context?.routeType || 'request').replace(/[^a-z-]/gi, ''), String(request?.path || ''));
  console.error(
    JSON.stringify({
      event: CLIENT_ERROR_EVENT,
      side: 'server',
      at: new Date().toISOString(),
      // The route pattern; a dynamic segment ("[documentNumber]") shows as ":id".
      route: cleanErrorPath(String(context?.routePath || '')),
      method: /^[A-Z]{3,7}$/.test(String(request?.method || '')) ? request.method : '',
      ...report,
    })
  );
}
