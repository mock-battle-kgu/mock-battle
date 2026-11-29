const express = require('express');
const { pool } = require('../db');
const { validateResult } = require('../validate');

const router = express.Router();

// 같은 gameKey로 이미 저장된 게임의 id (없으면 null)
async function findGameId(conn, gameKey) {
  const [rows] = await conn.execute(
    'SELECT id FROM games WHERE game_key = ?',
    [gameKey]
  );
  return rows.length > 0 ? rows[0].id : null;
}

router.post('/', async (req, res) => {
  const validationError = validateResult(req.body);

  if (validationError) {
    return res.status(400).json(validationError);
  }
  
  const {
    gameKey,
    roomId,
    mode,
    playedAt,
    durationSec,
    players
  } = req.body || {};

  // 기본 입력 확인 (상세 검증은 E단계)
  if (
    !roomId ||
    !mode ||
    !playedAt ||
    !Number.isInteger(durationSec) ||
    !Array.isArray(players) ||
    players.length === 0
  ) {
    return res.status(400).json({
      code: 'INVALID_FIELD',
      message: 'Invalid game result data'
    });
  }

  const date = new Date(playedAt);

  if (Number.isNaN(date.getTime())) {
    return res.status(400).json({
      code: 'INVALID_FIELD',
      message: 'Invalid playedAt'
    });
  }

  // MySQL DATETIME에 UTC 기준으로 저장
  const dbPlayedAt = date.toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  let connection;

  try {
    connection = await pool.getConnection();

    // 0. 이미 저장된 게임이면 다시 저장하지 않고 처음 gameId를 돌려준다
    //    (저장은 됐는데 응답이 끊겨 게임 서버가 재시도한 경우)
    const savedId = await findGameId(connection, gameKey);
    if (savedId !== null) {
      return res.status(200).json({ gameId: savedId, duplicate: true });
    }

    // 트랜잭션 시작
    await connection.beginTransaction();

    // 1. 게임 정보 저장 (game_key UNIQUE: 동시에 두 번 들어와도 하나만 저장)
    const [result] = await connection.execute(
      `INSERT INTO games
       (game_key, room_id, mode, played_at, duration_sec)
       VALUES (?, ?, ?, ?, ?)`,
      [gameKey, roomId, mode, dbPlayedAt, durationSec]
    );

    const gameId = result.insertId;

    // 2. 참가자별 결과 저장
    for (const player of players) {
      await connection.execute(
        `INSERT INTO game_players
         (game_id, nickname, rank_no, return_pct,
          total_asset, rumors_used)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          gameId,
          player.nickname,
          player.rank,
          player.returnPct,
          player.totalAsset,
          player.rumorsUsed ?? 0
        ]
      );
    }

    // 3. 모든 저장에 성공하면 확정
    await connection.commit();

    return res.status(201).json({ gameId });

  } catch (error) {
    // 오류 발생 시 전체 저장 취소
    if (connection) {
      await connection.rollback().catch(() => {});
    }

    // 같은 gameKey 요청이 동시에 들어와 다른 쪽이 먼저 저장한 경우
    if (error.code === 'ER_DUP_ENTRY' && connection) {
      const savedId = await findGameId(connection, gameKey).catch(() => null);
      if (savedId !== null) {
        return res.status(200).json({ gameId: savedId, duplicate: true });
      }
    }

    console.error('Result save failed:', error.code);

    const dbErrors = [
      'ECONNREFUSED',
      'ENOTFOUND',
      'ETIMEDOUT',
      'PROTOCOL_CONNECTION_LOST',
      'ER_CON_COUNT_ERROR',
      'ER_GET_CONNECTION_TIMEOUT',
      'ER_SERVER_SHUTDOWN'
    ];

    if (dbErrors.includes(error.code)) {
      return res.status(503).json({
        code: 'DB_UNAVAILABLE',
        message: 'Database unavailable'
      });
    }

    return res.status(500).json({
      code: 'INTERNAL_ERROR',
      message: 'Failed to save game result'
    });

  } finally {
    if (connection) {
      connection.release();
    }
  }
});

module.exports = router;