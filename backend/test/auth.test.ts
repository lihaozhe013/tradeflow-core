import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '@/prismaClient';
import { config } from '@/utils/paths';
import { publicAgent, authAgent } from '@/test/helpers/request';
import { MANUAL_USERNAME, MANUAL_PASSWORD } from '@/test/seed';

const DISABLED_USER = 'auth_disabled_test_user';

beforeAll(async () => {
  await prisma.user.create({
    data: {
      username: DISABLED_USER,
      password_hash: 'x',
      role: 'reader',
      enabled: false
    }
  });
});

afterAll(async () => {
  await prisma.user.delete({ where: { username: DISABLED_USER } }).catch(() => undefined);
});

describe('POST /api/auth/login', () => {
  it('logs in with valid credentials and returns a token', async () => {
    const res = await publicAgent().post('/api/auth/login').send({
      username: 'test_editor',
      password: 'testpass123'
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.token.length).toBeGreaterThan(0);
    expect(res.body.expires_in).toBeGreaterThan(0);
    expect(res.body.user).toMatchObject({
      username: 'test_editor',
      role: 'editor'
    });
  });

  it('rejects an incorrect password', async () => {
    const res = await publicAgent().post('/api/auth/login').send({
      username: 'test_editor',
      password: 'wrong-password'
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('rejects a disabled user', async () => {
    const res = await publicAgent().post('/api/auth/login').send({
      username: DISABLED_USER,
      password: 'whatever'
    });

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('returns 400 when username or password is missing', async () => {
    const missingPassword = await publicAgent().post('/api/auth/login').send({
      username: 'test_editor'
    });
    expect(missingPassword.status).toBe(400);

    const missingUsername = await publicAgent().post('/api/auth/login').send({
      password: 'testpass123'
    });
    expect(missingUsername.status).toBe(400);
  });

  it('logs in with the fixed manual admin account', async () => {
    const res = await publicAgent().post('/api/auth/login').send({
      username: MANUAL_USERNAME,
      password: MANUAL_PASSWORD
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user).toMatchObject({
      username: MANUAL_USERNAME,
      role: 'superuser'
    });
  });
});

describe('GET /api/auth/me', () => {
  it('returns the current authenticated user', async () => {
    const agent = await authAgent('editor');
    const res = await agent.get('/api/auth/me');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.user).toMatchObject({
      username: 'test_editor',
      role: 'editor'
    });
  });

  it('requires authentication', async () => {
    const res = await publicAgent().get('/api/auth/me');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/logout', () => {
  it('returns success', async () => {
    const agent = await authAgent('editor');
    const res = await agent.post('/api/auth/logout');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});

describe('Authorization middleware', () => {
  it('rejects requests without a token on protected routes', async () => {
    const res = await publicAgent().get('/api/partners?page=1&limit=5');
    expect(res.status).toBe(401);
  });

  it('rejects a reader performing a write operation', async () => {
    const agent = await authAgent('reader');
    const res = await agent.post('/api/partners').send({
      code: 'X',
      short_name: 'X'
    });

    expect(res.status).toBe(403);
    expect(res.body.error_code).toBe('READ_ONLY_ACCESS_DENIED');
  });

  it('blocks a reader from editor-only overview pages', async () => {
    const agent = await authAgent('reader');
    const res = await agent.get('/api/overview/stats');
    expect(res.status).toBe(403);
  });

  it('accepts a tampered/expired token as unauthorized', async () => {
    const res = await publicAgent()
      .get('/api/partners?page=1&limit=5')
      .set('Authorization', 'Bearer not.a.valid.token');
    expect(res.status).toBe(401);
  });

  it('does not allow reader write bypass via query string containing /api/export', async () => {
    const agent = await authAgent('reader');
    const res = await agent.post('/api/inbound?redirect=/api/export').send({});
    expect(res.status).toBe(403);
    expect(res.body.error_code).toBe('READ_ONLY_ACCESS_DENIED');
  });

  it('enforces login rate limiting even when X-Forwarded-For varies without trustProxy', async () => {
    const previousAuth = config.auth;
    const previousServer = config.server;
    config.auth = {
      ...previousAuth,
      enabled: previousAuth?.enabled ?? true,
      loginRateLimit: {
        windowMinutes: previousAuth?.loginRateLimit?.windowMinutes ?? 5,
        maxAttempts: 5
      }
    };
    config.server = {
      ...previousServer,
      trustProxy: false
    };

    try {
      const probeUser = `rate_limit_probe_${Date.now()}`;
      let lastStatus = 0;
      for (let i = 0; i < 10; i++) {
        const res = await publicAgent()
          .post('/api/auth/login')
          .set('X-Forwarded-For', `203.0.113.${i + 1}`)
          .send({ username: probeUser, password: 'invalid' });
        lastStatus = res.status;
        if (lastStatus === 429) break;
      }
      expect(lastStatus).toBe(429);
    } finally {
      config.auth = previousAuth;
      config.server = previousServer;
    }
  });
});
