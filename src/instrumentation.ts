/**
 * Server-side errors (render, route handler, server action): one structured console.error line
 * the host's runtime logs keep. Same privacy as the page reports: type, code locations, digest and
 * the route with ids redacted; never the message, stack text, query or a book number.
 */
export function register() {}

type RequestInfo = { path?: string; method?: string };
type ErrorContext = { routerKind?: string; routePath?: string; routeType?: string };

/** Never throws and never logs anything but the clean line: a failure here is dropped. */
export async function onRequestError(err: unknown, request: RequestInfo, context: ErrorContext) {
  try {
    const { reportFor, cleanErrorPath, CLIENT_ERROR_EVENT } = await import('./lib/client-error');
    let routeType = 'request';
    let routePath = '';
    let path = '';
    let method = '';
    try {
      routeType = String(context?.routeType || 'request');
      routePath = String(context?.routePath || '');
      path = String(request?.path || '');
      method = String(request?.method || '');
    } catch {
      // A throwing getter on the request or context: log without it.
    }
    const report = reportFor(err, 'server-' + routeType.replace(/[^a-z-]/gi, '').toLowerCase(), path);
    console.error(
      JSON.stringify({
        event: CLIENT_ERROR_EVENT,
        side: 'server',
        at: new Date().toISOString(),
        // The route pattern; a dynamic segment ("[documentNumber]") shows as ":id".
        route: cleanErrorPath(routePath),
        method: /^[A-Z]{3,7}$/.test(method) ? method : '',
        ...report,
      })
    );
  } catch {
    // Reporting must never fail the request or report itself.
  }
}
