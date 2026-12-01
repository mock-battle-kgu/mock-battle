const request = require('supertest');

jest.mock('../src/db', () => ({
  pool: {
    execute: jest.fn(),
    getConnection: jest.fn()
  }
}));

const app = require('../src/app');
const { pool } = require('../src/db');

const body = {
  gameKey: '3f2b8c1e-9d4a-4e7b-8a61-2c5d0f9e7a13',
  roomId: '482913',
  mode: 'battle',
  playedAt: '2026-11-23T05:00:00.000Z',
  durationSec: 600,
  players: [
    { nickname: '단타의신', rank: 1, returnPct: 31.8, totalAsset: 13180000, rumorsUsed: 2 },
    { nickname: '존버왕', rank: 2, returnPct: -3.2, totalAsset: 9680000, rumorsUsed: 0 }
  ]
};

// 아주 작은 가짜 DB: games(game_key UNIQUE) + game_players
// 커밋 전 내용은 트랜잭션 안에만 있다가 commit 때 반영된다
function fakeDb() {
  const db = { games: [], players: [], nextId: 1 };

  const connect = () => {
    let pending = null;
    return {
      beginTransaction: jest.fn(async () => { pending = { games: [], players: [] }; }),
      commit: jest.fn(async () => {
        db.games.push(...pending.games);
        db.players.push(...pending.players);
        pending = null;
      }),
      rollback: jest.fn(async () => { pending = null; }),
      release: jest.fn(),
      execute: jest.fn(async (sql, params) => {
        if (/^SELECT id FROM games WHERE game_key/i.test(sql.trim())) {
          const row = db.games.find((g) => g.game_key === params[0]);
          return [row ? [{ id: row.id }] : []];
        }
        if (/INSERT INTO games/i.test(sql)) {
          const all = [...db.games, ...(pending?.games ?? [])];
          if (all.some((g) => g.game_key === params[0])) {
            const err = new Error("Duplicate entry for key 'uq_games_game_key'");
            err.code = 'ER_DUP_ENTRY';
            throw err;
          }
          const id = db.nextId++;
          pending.games.push({ id, game_key: params[0], room_id: params[1] });
          return [{ insertId: id }];
        }
        if (/INSERT INTO game_players/i.test(sql)) {
          pending.players.push({ game_id: params[0], nickname: params[1] });
          return [{}];
        }
        throw new Error(`unexpected sql: ${sql}`);
      })
    };
  };

  pool.getConnection.mockImplementation(async () => connect());
  return db;
}

describe('POST /api/results 중복 저장 방지', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('처음 저장하면 201과 gameId를 돌려준다', async () => {
    const db = fakeDb();

    const response = await request(app).post('/api/results').send(body);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ gameId: 1 });
    expect(db.games).toHaveLength(1);
    expect(db.players).toHaveLength(2);
  });

  test('같은 요청을 다시 보내면 저장하지 않고 200과 처음 gameId를 돌려준다', async () => {
    const db = fakeDb();

    const first = await request(app).post('/api/results').send(body);
    const second = await request(app).post('/api/results').send(body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body).toEqual({ gameId: first.body.gameId, duplicate: true });
    expect(db.games).toHaveLength(1);
    expect(db.players).toHaveLength(2);
  });

  test('같은 roomId라도 gameKey가 다르면 다른 게임으로 저장한다', async () => {
    const db = fakeDb();

    await request(app).post('/api/results').send(body);
    const next = await request(app)
      .post('/api/results')
      .send({ ...body, gameKey: '9a1d7e40-5c3b-4f62-b8d9-0e4a6c2f1b57' });

    expect(next.status).toBe(201);
    expect(db.games.map((g) => g.room_id)).toEqual(['482913', '482913']);
    expect(db.players).toHaveLength(4);
  });

  test('동시에 두 번 들어와 UNIQUE에 걸려도 200과 먼저 저장된 gameId를 돌려준다', async () => {
    const db = fakeDb();
    // 먼저 들어온 요청이 이미 커밋한 상태에서, 나중 요청은 SELECT 때는 못 보고 INSERT에서 걸린 상황
    db.games.push({ id: 7, game_key: body.gameKey, room_id: body.roomId });
    let firstSelect = true;
    const real = pool.getConnection.getMockImplementation();
    pool.getConnection.mockImplementation(async () => {
      const conn = await real();
      const execute = conn.execute.getMockImplementation();
      conn.execute.mockImplementation(async (sql, params) => {
        if (/^SELECT id FROM games/i.test(sql.trim()) && firstSelect) {
          firstSelect = false;
          return [[]];
        }
        return execute(sql, params);
      });
      return conn;
    });

    const response = await request(app).post('/api/results').send(body);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ gameId: 7, duplicate: true });
    expect(db.games).toHaveLength(1);
    expect(db.players).toHaveLength(0);
  });

  test('gameKey가 없거나 UUID가 아니면 400', async () => {
    fakeDb();
    const { gameKey, ...withoutKey } = body;

    const missing = await request(app).post('/api/results').send(withoutKey);
    const wrong = await request(app).post('/api/results').send({ ...body, gameKey: '482913' });

    expect(gameKey).toBeDefined();
    expect(missing.status).toBe(400);
    expect(wrong.status).toBe(400);
    expect(missing.body.code).toBe('INVALID_FIELD');
    expect(pool.getConnection).not.toHaveBeenCalled();
  });
});
