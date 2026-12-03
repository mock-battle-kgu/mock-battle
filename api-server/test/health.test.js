const request = require('supertest');

jest.mock('../src/db', () => ({
  pool: {
    query: jest.fn(),
    execute: jest.fn(),
    getConnection: jest.fn()
  }
}));

const app = require('../src/app');
const { pool } = require('../src/db');

describe('GET /api/health', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('DB 연결이 정상이면 HTTP 200과 ok를 반환한다', async () => {
    pool.query.mockResolvedValueOnce([[{ '1': 1 }]]);

    const response = await request(app)
      .get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: 'ok'
    });

    expect(pool.query).toHaveBeenCalledWith('SELECT 1');
  });

  test('DB 연결이 끊기면 HTTP 503과 db_down을 반환한다', async () => {
    pool.query.mockRejectedValueOnce(
      Object.assign(new Error('Connection refused'), {
        code: 'ECONNREFUSED'
      })
    );

    const response = await request(app)
      .get('/api/health');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      status: 'db_down'
    });
  });
});
