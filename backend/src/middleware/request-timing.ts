import { performance } from 'node:perf_hooks';
import type { RequestHandler } from 'express';

export interface RequestTimingMetric {
  kind: 'perf-http';
  requestId: string;
  method: string;
  route: string;
  status: number;
  durationMs: number;
}

function matchesTemplate(template: string[], actual: string[]): boolean {
  return template.length === actual.length
    && template.every((segment, index) => segment.startsWith(':') || segment === actual[index]);
}

export function createRequestTimingMiddleware(
  write: (metric: RequestTimingMetric) => void,
  mountedPaths: readonly string[] = []
): RequestHandler {
  return (req, res, next) => {
    const startedAt = performance.now();
    res.once('finish', () => {
      const routePath = req.route?.path;
      let route = 'unmatched';
      if (typeof routePath === 'string') {
        // Express can clear baseUrl after an error and a dynamic mount can contain private IDs.
        // Match the request internally, but write only configured mount and route templates.
        const actualSegments = req.originalUrl.split('?')[0].split('/').filter(Boolean);
        const routeSegments = routePath.split('/').filter(Boolean);
        const mount = [...mountedPaths]
          .sort((left, right) => right.length - left.length)
          .find((path) => {
            const mountSegments = path.split('/').filter(Boolean);
            return matchesTemplate(mountSegments, actualSegments.slice(0, mountSegments.length))
              && matchesTemplate(routeSegments, actualSegments.slice(mountSegments.length));
          });
        route = mount ? `${mount}${routePath}` : routePath;
      }
      const requestId = req.id && /^[0-9a-f-]{36}$/i.test(req.id) ? req.id : 'external';
      try {
        write({
          kind: 'perf-http',
          requestId,
          method: req.method,
          route,
          status: res.statusCode,
          durationMs: Math.max(0, performance.now() - startedAt),
        });
      } catch {
        // Diagnostics must never change the HTTP response.
      }
    });
    next();
  };
}
