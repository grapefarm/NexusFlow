import { afterEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { api, registerApiErrorHandler, registerUnauthorizedHandler } from '../services/api';
import { server } from './setup';

describe('api error interceptor', () => {
  afterEach(() => {
    registerApiErrorHandler(null);
    registerUnauthorizedHandler(null);
  });

  it('invokes apiErrorHandler for unhandled 500 errors and skips 401, /auth/login, and handled requests', async () => {
    const onError = vi.fn();
    const onUnauthorized = vi.fn();
    registerApiErrorHandler(onError);
    registerUnauthorizedHandler(onUnauthorized);

    server.use(
      http.get('/api/test-500', () => HttpResponse.json({ message: 'Server boom' }, { status: 500 })),
      http.get('/api/test-401', () => HttpResponse.json({ code: 'UNAUTHORIZED' }, { status: 401 })),
      http.post('/api/auth/login', () => HttpResponse.json({ code: 'INVALID_CREDENTIALS' }, { status: 401 })),
      http.post('/api/test-handled', () => HttpResponse.json({ code: 'WO_OVER_COMPLETION' }, { status: 400 }))
    );

    await expect(api.get('/test-500')).rejects.toBeDefined();
    expect(onError).toHaveBeenCalledTimes(1);

    await expect(api.get('/test-401')).rejects.toBeDefined();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    await expect(api.post('/auth/login', {})).rejects.toBeDefined();
    expect(onError).toHaveBeenCalledTimes(1);

    await expect(api.post('/test-handled', {}, { meta: { handled: true } })).rejects.toBeDefined();
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
