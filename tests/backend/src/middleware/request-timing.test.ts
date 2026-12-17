import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../../../../backend/src/config/env.js';
import { requestIdMiddleware } from '../../../../backend/src/middleware/request-id.js';
import {
  createRequestTimingMiddleware,
  type RequestTimingMetric,
} from '../../../../backend/src/middleware/request-timing.js';

function makeApp(write: (metric: RequestTimingMetric) => void) {
  const app = express();
  app.use(requestIdMiddleware);
  app.use(createRequestTimingMiddleware(write));
  app.use(express.json());
  app.get('/students/:studentId', (_req, res) => res.sendStatus(200));
  app.post('/students/:studentId', (_req, res) => res.sendStatus(201));
  app.use((_req, res) => res.sendStatus(404));
  return app;
}

describe('request timing diagnostics', () => {
  it('keeps the mount path for routes inside a router', async () => {
    const write = vi.fn<(metric: RequestTimingMetric) => void>();
    const app = express();
    const router = express.Router();
    app.use(requestIdMiddleware);
    app.use(createRequestTimingMiddleware(write, ['/api/v1/students']));
    router.get('/:studentId', (_req, res) => res.sendStatus(200));
    app.use('/api/v1/students', router);

    await request(app).get('/api/v1/students/private-student-id').expect(200);

    expect(write.mock.calls[0][0].route).toBe('/api/v1/students/:studentId');
  });

  it('keeps the mount path after an asynchronous router response', async () => {
    const write = vi.fn<(metric: RequestTimingMetric) => void>();
    const app = express();
    const router = express.Router();
    app.use(requestIdMiddleware);
    app.use(createRequestTimingMiddleware(write, ['/api/v1/students']));
    router.get('/:studentId', async (_req, res) => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      res.sendStatus(200);
    });
    app.use('/api/v1/students', router);

    await request(app).get('/api/v1/students/private-student-id?token=private-query').expect(200);

    expect(write.mock.calls[0][0].route).toBe('/api/v1/students/:studentId');
    expect(JSON.stringify(write.mock.calls[0][0])).not.toMatch(/private-student-id|private-query/);
  });

  it('keeps the mount path when a route passes an error to the app handler', async () => {
    const write = vi.fn<(metric: RequestTimingMetric) => void>();
    const app = express();
    const router = express.Router();
    app.use(requestIdMiddleware);
    app.use(createRequestTimingMiddleware(write, ['/api/v1/auth']));
    router.get('/me', (_req, _res, next) => next(new Error('private-error')));
    app.use('/api/v1/auth', router);
    app.use((_error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.sendStatus(401);
    });

    await request(app).get('/api/v1/auth/me?token=private-query').expect(401);

    expect(write.mock.calls[0][0].route).toBe('/api/v1/auth/me');
    expect(JSON.stringify(write.mock.calls[0][0])).not.toMatch(/private-error|private-query/);
  });

  it('never logs dynamic router mount values', async () => {
    const write = vi.fn<(metric: RequestTimingMetric) => void>();
    const app = express();
    const router = express.Router();
    app.use(requestIdMiddleware);
    app.use(createRequestTimingMiddleware(write, ['/students/:studentId']));
    router.get('/work', (_req, res) => res.sendStatus(200));
    app.use('/students/:studentId', router);

    await request(app).get('/students/private-student-id/work').expect(200);

    expect(JSON.stringify(write.mock.calls[0][0])).not.toContain('private-student-id');
  });

  it('logs the matched route once without query, cookie, or student ID', async () => {
    const write = vi.fn<(metric: RequestTimingMetric) => void>();
    await request(makeApp(write))
      .get('/students/private-student-id?token=private-query')
      .set('Cookie', 'educraft_session=private-cookie')
      .expect(200);

    expect(write).toHaveBeenCalledOnce();
    const metric = write.mock.calls[0][0];
    expect(metric).toMatchObject({
      kind: 'perf-http',
      method: 'GET',
      route: '/students/:studentId',
      status: 200,
    });
    expect(metric.requestId).toEqual(expect.any(String));
    expect(metric.durationMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(metric)).not.toMatch(/private-student-id|private-query|private-cookie/);
  });

  it('logs an unmatched request without its raw path', async () => {
    const write = vi.fn<(metric: RequestTimingMetric) => void>();
    await request(makeApp(write)).get('/missing/private-value').expect(404);

    expect(write).toHaveBeenCalledOnce();
    expect(write.mock.calls[0][0]).toMatchObject({ route: 'unmatched', status: 404 });
    expect(JSON.stringify(write.mock.calls[0][0])).not.toContain('private-value');
  });

  it('does not include a request body in the metric', async () => {
    const write = vi.fn<(metric: RequestTimingMetric) => void>();
    await request(makeApp(write))
      .post('/students/private-student-id')
      .send({ answer: 'private-answer' })
      .expect(201);

    expect(JSON.stringify(write.mock.calls[0][0])).not.toMatch(/private-answer|private-student-id/);
  });

  it('keeps diagnostics off unless explicitly enabled', () => {
    expect(parseEnv({ NODE_ENV: 'test' }).PERF_DIAGNOSTICS).toBe(false);
    expect(parseEnv({ NODE_ENV: 'test', PERF_DIAGNOSTICS: 'true' }).PERF_DIAGNOSTICS).toBe(true);
  });
});
