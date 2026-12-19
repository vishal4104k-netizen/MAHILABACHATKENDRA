import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';

describe('Phase 1: Backend Health & Error Handling', () => {
  it('GET /api/health returns 200 and service metadata', async () => {
    const res = await request(app).get('/api/health');
    expect(res.statusCode).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('healthy');
    expect(res.body.data.phase).toBe(2);
    expect(['connected', 'disconnected', 'not_configured']).toContain(res.body.data.database);
    expect(res.body.data.service).toContain('Gujarat Mahila Bachat Kendra');
  });

  it('GET /api/non-existent returns 404 JSON error', async () => {
    const res = await request(app).get('/api/non-existent');
    expect(res.statusCode).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.statusCode).toBe(404);
  });
});
