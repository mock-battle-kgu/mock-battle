const request = require('supertest');
const { randomUUID } = require('node:crypto');

const app = require('../src/app');
const { pool } = require('../src/db');

// 실제 DB 테스트는 환경 변수를 지정했을 때만 실행
const describeDb =
  process.env.RUN_DB_INTEGRATION === '1'
    ? describe
    : describe.skip;

describeDb('실제 MySQL 통합 테스트', () => {
  const createdGameKeys = [];

  function makeBody(nickname = 'gtest') {
    const gameKey = randomUUID();
    createdGameKeys.push(gameKey);

    return {
      gameKey,
      roomId: '918273',
      mode: 'battle',
      playedAt: '2026-11-28T12:00:00.000Z',
      durationSec: 600,
      players: [
        {
          nickname,
          rank: 1,
          returnPct: 12.5,
          totalAsset: 11250000,
          rumorsUsed: 0
        }
      ]
    };
  }

  afterAll(async () => {
    try {
      // 통합 테스트에서 생성한 게임만 삭제
      for (const gameKey of createdGameKeys) {
        await pool.execute(
          'DELETE FROM games WHERE game_key = ?',
          [gameKey]
        );
      }
    } finally {
      await pool.end();
    }
  });

  test('게임 결과가 실제 두 테이블에 저장된다', async () => {
    const body = makeBody('gtest1');

    const response = await request(app)
      .post('/api/results')
      .send(body);

    expect(response.status).toBe(201);
    expect(response.body.gameId).toEqual(expect.any(Number));

    const [games] = await pool.execute(
      'SELECT id FROM games WHERE game_key = ?',
      [body.gameKey]
    );

    expect(games).toHaveLength(1);
    expect(games[0].id).toBe(response.body.gameId);

    const [players] = await pool.execute(
      'SELECT nickname, return_pct FROM game_players WHERE game_id = ?',
      [response.body.gameId]
    );

    expect(players).toHaveLength(1);
    expect(players[0].nickname).toBe('gtest1');
    expect(Number(players[0].return_pct)).toBe(12.5);
  });

  test('같은 gameKey를 다시 보내도 한 번만 저장한다', async () => {
    const body = makeBody('gtest2');

    const first = await request(app)
      .post('/api/results')
      .send(body);

    const second = await request(app)
      .post('/api/results')
      .send(body);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body).toEqual({
      gameId: first.body.gameId,
      duplicate: true
    });

    const [rows] = await pool.execute(
      'SELECT COUNT(*) AS count FROM games WHERE game_key = ?',
      [body.gameKey]
    );

    expect(rows[0].count).toBe(1);
  });

  test('SQL 특수문자가 포함된 닉네임을 그대로 저장한다', async () => {
    const nickname = "x' OR 1=1";
    const body = makeBody(nickname);

    const response = await request(app)
      .post('/api/results')
      .send(body);

    expect(response.status).toBe(201);

    const [players] = await pool.execute(
      'SELECT nickname FROM game_players WHERE game_id = ?',
      [response.body.gameId]
    );

    expect(players).toHaveLength(1);
    expect(players[0].nickname).toBe(nickname);
  });

  test('stocks 테이블에서 6개 종목을 조회한다', async () => {
    const response = await request(app)
      .get('/api/stocks');

    expect(response.status).toBe(200);
    expect(response.body.stocks).toHaveLength(6);

    expect(response.body.stocks.map(s => s.code)).toEqual([
      'DARA', 'GANA', 'JACHA',
      'KATA', 'MABA', 'SAAH'
    ]);
  });

test('명예의 전당은 연습 모드를 제외하고 수익률순으로 정렬한다', async () => {
  const battleLow = makeBody('battlelow');
  battleLow.players[0].returnPct = 10;

  const battleOld = makeBody('battleold');
  battleOld.players[0].returnPct = 60;
  battleOld.playedAt = '2026-11-27T12:00:00.000Z';

  const battleNew = makeBody('battlenew');
  battleNew.players[0].returnPct = 60;
  battleNew.playedAt = '2026-11-28T12:00:00.000Z';

  const practice = makeBody('practest');
  practice.mode = 'practice';
  practice.players[0].returnPct = 99.9;

  for (const body of [battleLow, battleOld, battleNew, practice]) {
    const saved = await request(app)
      .post('/api/results')
      .send(body);

    expect(saved.status).toBe(201);
  }

  const response = await request(app)
    .get('/api/hall-of-fame?limit=50');

  expect(response.status).toBe(200);

  const names = response.body.map(row => row.nickname);

  expect(names).toContain('battlelow');
  expect(names).toContain('battleold');
  expect(names).toContain('battlenew');
  expect(names).not.toContain('practest');

  // 수익률이 높을수록 먼저 나와야 함
  expect(names.indexOf('battlenew'))
    .toBeLessThan(names.indexOf('battlelow'));

  // 같은 수익률이면 오래된 기록이 먼저 나와야 함
  expect(names.indexOf('battleold'))
    .toBeLessThan(names.indexOf('battlenew'));
});

test('실제 MySQL에서 참가자 저장 실패 시 게임 기록도 롤백된다', async () => {
  const body = makeBody('grollback');

  // 테스트용 트리거를 만들어 특정 닉네임의 저장을 실패시킴
  await pool.query(`
    CREATE TRIGGER g_test_force_rollback
    BEFORE INSERT ON game_players
    FOR EACH ROW
    BEGIN
      IF NEW.nickname = 'grollback' THEN
        SIGNAL SQLSTATE '45000'
          SET MESSAGE_TEXT = 'Forced rollback test';
      END IF;
    END
  `);

  try {
    const response = await request(app)
      .post('/api/results')
      .send(body);

    // 참가자 저장 실패 → API 오류 응답
    expect(response.status).toBe(500);
    expect(response.body.code).toBe('INTERNAL_ERROR');

    // games 테이블에 게임 기록이 남지 않아야 함
    const [games] = await pool.execute(
      'SELECT id FROM games WHERE game_key = ?',
      [body.gameKey]
    );

    expect(games).toHaveLength(0);

  } finally {
    // 테스트 종료 후 임시 트리거 삭제
    await pool.query(
      'DROP TRIGGER IF EXISTS g_test_force_rollback'
    );
  }
});

});
