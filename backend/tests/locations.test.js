import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const mockPrisma = {
  $queryRaw: vi.fn(),
  district: { findMany: vi.fn() },
  taluka: { findMany: vi.fn() },
  village: { count: vi.fn(), findMany: vi.fn() },
  group: { findMany: vi.fn() },
  auditLog: { create: vi.fn() },
};

vi.mock('../src/config/prisma.js', () => ({
  default: mockPrisma,
  prisma: mockPrisma,
}));

const { default: app } = await import('../src/app.js');

describe('Gujarat Geographic Master Data & Search APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /api/locations/districts/search?q=ahm returns matching districts', async () => {
    mockPrisma.district.findMany.mockResolvedValue([
      { id: 1, code: '438', name: 'Ahmadabad', nameGu: 'અમદાવાદ', nameHi: null },
    ]);

    const res = await request(app).get('/api/locations/districts/search?q=ahm');
    expect(res.statusCode).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].nameGu).toBe('અમદાવાદ');
  });

  it('GET /api/locations/talukas/search requires districtId (400 if missing)', async () => {
    const res = await request(app).get('/api/locations/talukas/search?q=san');
    expect(res.statusCode).toBe(400);
  });

  it('GET /api/locations/villages/search returns paginated villages for selected taluka', async () => {
    mockPrisma.village.count.mockResolvedValue(1);
    mockPrisma.village.findMany.mockResolvedValue([
      { id: 10, talukaId: 5, code: '511001', name: 'Sanand', nameGu: null },
    ]);

    const res = await request(app).get('/api/locations/villages/search?talukaId=5&q=san');
    expect(res.statusCode).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.pagination.total).toBe(1);
  });

  it('GET /api/locations/groups/search returns active groups in selected village', async () => {
    mockPrisma.group.findMany.mockResolvedValue([
      { id: 20, villageId: 10, groupCode: 'GMBK-001', name: 'Shakti Group', status: 'ACTIVE' },
    ]);

    const res = await request(app).get('/api/locations/groups/search?villageId=10&q=shakti');
    expect(res.statusCode).toBe(200);
    expect(res.body.data.items[0].groupCode).toBe('GMBK-001');
  });
});
