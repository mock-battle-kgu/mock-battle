const request = require('supertest');

jest.mock('../src/db', () => ({
  pool: {
    getConnection: jest.fn()
  }
}));

const app = require('../src/app');
const { pool } = require('../src/db');

const validBody = {
  gameKey: '123e4567-e89b-42d3-a456-426614174000',
  roomId: '482913',
  mode: 'battle',
  playedAt: '2026-11-20T14:05:00+09:00',
  durationSec: 600,
  players: [
    {
      nickname: 'player1',
      rank: 1,
      returnPct: 12.5,
      totalAsset: 11250000,
      rumorsUsed: 0
    }
  ]
};

describe('POST /api/results 추가 테스트', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('참가자 저장 실패 시 전체 트랜잭션을 롤백한다', async () => {
    const connection = {
      execute: jest.fn(),
      beginTransaction: jest.fn().mockResolvedValue(),
      commit: jest.fn().mockResolvedValue(),
      rollback: jest.fn().mockResolvedValue(),
      release: jest.fn()
    };

    // 1. gameKey 중복 없음
    // 2. games 저장 성공
    // 3. game_players 저장 실패
    connection.execute
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([{ insertId: 42 }])
      .mockRejectedValueOnce(
        Object.assign(new Error('Insert failed'), {
          code: 'ER_DATA_TOO_LONG'
        })
      );

    pool.getConnection.mockResolvedValue(connection);

    const response = await request(app)
      .post('/api/results')
      .send(validBody);

    expect(response.status).toBe(500);
    expect(response.body.code).toBe('INTERNAL_ERROR');

    expect(connection.beginTransaction).toHaveBeenCalledTimes(1);
    expect(connection.rollback).toHaveBeenCalledTimes(1);
    expect(connection.commit).not.toHaveBeenCalled();
    expect(connection.release).toHaveBeenCalledTimes(1);
  });

test.each([
  ['roomId 오류', { roomId: '123' }, 'INVALID_FIELD'],
  ['mode 오류', { mode: 'wrong' }, 'INVALID_FIELD'],
  ['playedAt 오류', { playedAt: 'invalid-date' }, 'INVALID_FIELD'],
  ['durationSec 오류', { durationSec: -1 }, 'INVALID_FIELD'],
  ['참가자 0명', { players: [] }, 'INVALID_PLAYERS'],
  ['참가자 9명', {
    players: Array.from({ length: 9 }, (_, i) => ({
      ...validBody.players[0],
      nickname: `player${i}`,
      rank: i + 1
    }))
  }, 'INVALID_PLAYERS'],
  ['nickname 오류', {
    players: [{ ...validBody.players[0], nickname: '' }]
  }, 'INVALID_PLAYERS'],
  ['rank 오류', {
    players: [{ ...validBody.players[0], rank: 2 }]
  }, 'INVALID_PLAYERS'],
  ['totalAsset 오류', {
    players: [{ ...validBody.players[0], totalAsset: -100 }]
  }, 'INVALID_PLAYERS']
])('%s 입력 시 HTTP 400을 반환한다', async (_, changes, code) => {
  const response = await request(app)
    .post('/api/results')
    .send({ ...validBody, ...changes });

  expect(response.status).toBe(400);
  expect(response.body.code).toBe(code);
  expect(pool.getConnection).not.toHaveBeenCalled();
});

test('DB 연결 실패 시 HTTP 503을 반환한다', async () => {
  pool.getConnection.mockRejectedValueOnce(
    Object.assign(new Error('Connection refused'), {
      code: 'ECONNREFUSED'
    })
  );

  const response = await request(app)
    .post('/api/results')
    .send(validBody);

  expect(response.status).toBe(503);
  expect(response.body).toEqual({
    code: 'DB_UNAVAILABLE',
    message: 'Database unavailable'
  });

  expect(pool.getConnection).toHaveBeenCalledTimes(1);
});

test('SQL 특수문자가 포함된 닉네임을 안전하게 전달한다', async () => {
  const connection = {
    execute: jest.fn()
      .mockResolvedValueOnce([[]])
      .mockResolvedValueOnce([{ insertId: 45 }])
      .mockResolvedValueOnce([{}]),
    beginTransaction: jest.fn().mockResolvedValue(),
    commit: jest.fn().mockResolvedValue(),
    rollback: jest.fn().mockResolvedValue(),
    release: jest.fn()
  };

  pool.getConnection.mockResolvedValueOnce(connection);

  const nickname = "x' OR 1=1";

  const response = await request(app)
    .post('/api/results')
    .send({
      ...validBody,
      players: [
        {
          ...validBody.players[0],
          nickname
        }
      ]
    });

  expect(response.status).toBe(201);
  expect(response.body).toEqual({ gameId: 45 });

  const [sql, params] = connection.execute.mock.calls[2];

  // SQL 문자열 안에 닉네임이 직접 들어가면 안 됨
  expect(sql).not.toContain(nickname);

  // 닉네임은 Prepared Statement 매개변수로 전달
  expect(sql).toMatch(/VALUES\s*\(\s*\?/i);
  expect(params[1]).toBe(nickname);

  expect(connection.commit).toHaveBeenCalledTimes(1);
  expect(connection.rollback).not.toHaveBeenCalled();
});

});
