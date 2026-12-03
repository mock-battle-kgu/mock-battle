// room:leave: 직접 나가기와 네트워크 끊김 구분 (#63 리뷰, docs/protocol.md room:leave)
const { io: connectClient } = require('socket.io-client');
const { createApp } = require('../../src/app');
const { RoomManager } = require('../../src/game/RoomManager');
const { registerRoomHandlers } = require('../../src/socket/roomHandlers');
const { registerGameHandlers } = require('../../src/socket/gameHandlers');
const { registerRejoinHandlers } = require('../../src/socket/rejoinHandlers');
const { GameService } = require('../../src/game/GameService');

let server;
let io;
let url;
let games;
let rooms;
const clients = [];

beforeEach(async () => {
  ({ server, io } = createApp());
  rooms = new RoomManager();
  games = new GameService({
    io, rooms, market: { publishControl: () => {}, publishFlow: () => {} },
    durationSec: 600, startCash: 10_000_000, rumorCards: 2,
    scenarioIds: ['covid-2020'], backupGraceSec: 5, endedRoomTtlMs: 30_000,
    broadcastRoom: () => {},
  });
  registerRoomHandlers({ io, rooms, onGameStart: (room) => games.startGame(room) });
  registerGameHandlers({ io, games });
  registerRejoinHandlers({ io, rooms, games });
  await new Promise((resolve) => server.listen(0, resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  clients.splice(0).forEach((c) => c.close());
  for (const game of games.games.values()) clearTimeout(game.backupTimer);
  await new Promise((resolve) => io.close(resolve));
});

async function connect() {
  const client = connectClient(url, { transports: ['websocket'], reconnection: false });
  clients.push(client);
  await new Promise((resolve) => client.on('connect', resolve));
  return client;
}

const request = (client, event, payload) => new Promise((resolve) => client.emit(event, payload, resolve));
const nextUpdate = (client) => new Promise((resolve) => client.once('room:update', resolve));

async function battleRoom() {
  const a = await connect();
  const created = await request(a, 'room:create', { nickname: 'A', mode: 'battle' });
  const b = await connect();
  const joined = await request(b, 'room:join', { roomId: created.roomId, nickname: 'B' });
  return { a, b, roomId: created.roomId, aToken: created.token, bToken: joined.token };
}

test('대기 중 room:leave: 소켓을 끊지 않아도 목록에서 빠지고 방장이 넘어간다', async () => {
  const { a, b, roomId } = await battleRoom();
  const update = nextUpdate(b);
  expect(await request(a, 'room:leave', { roomId })).toEqual({ ok: true });

  const state = await update;
  expect(state.players.map((p) => p.nickname)).toEqual(['B']);
  expect(state.hostId).toBe('p2');
  expect(a.connected).toBe(true); // 소켓은 그대로 (다른 방을 만들 수 있음)
  expect((await request(a, 'room:create', { nickname: 'A', mode: 'practice' })).ok).toBe(true);
});

test('게임 중 room:leave: 목록에 connected:false로 남고 재접속할 수 없다', async () => {
  const { a, b, roomId, aToken } = await battleRoom();
  const started = nextUpdate(b);
  await request(a, 'room:start', { roomId });
  await started; // 시작 알림을 먼저 받아 둔다

  const update = nextUpdate(b);
  expect(await request(a, 'room:leave', { roomId })).toEqual({ ok: true });
  const state = await update;
  expect(state.players).toEqual([
    { playerId: 'p1', nickname: 'A', connected: false },
    { playerId: 'p2', nickname: 'B', connected: true },
  ]);

  // 나간 뒤에는 주문도 안 되고, 저장해 둔 token으로도 돌아올 수 없다
  expect(await request(a, 'order:place', { roomId, stock: 'GANA', side: 'buy', qty: 1 })).toMatchObject({ ok: false });
  const again = await connect();
  expect(await request(again, 'room:rejoin', { roomId, playerId: 'p1', token: aToken })).toMatchObject({ ok: false, code: 'REJOIN_FAILED' });
});

test('게임 중 네트워크 끊김(room:leave 없음)은 지금처럼 재접속할 수 있다', async () => {
  const { a, b, roomId, aToken } = await battleRoom();
  const started = nextUpdate(b);
  await request(a, 'room:start', { roomId });
  await started; // 시작 알림을 먼저 받아 둔다

  const update = nextUpdate(b);
  a.disconnect();
  expect((await update).players[0]).toEqual({ playerId: 'p1', nickname: 'A', connected: false });

  const again = await connect();
  expect(await request(again, 'room:rejoin', { roomId, playerId: 'p1', token: aToken })).toMatchObject({ ok: true, status: 'playing' });
});

test('방에 없을 때 room:leave를 보내도 성공 (여러 번 눌러도 안전)', async () => {
  const { a, roomId } = await battleRoom();
  expect(await request(a, 'room:leave', { roomId })).toEqual({ ok: true });
  expect(await request(a, 'room:leave', { roomId })).toEqual({ ok: true });
  const lone = await connect();
  expect(await request(lone, 'room:leave', {})).toEqual({ ok: true });
});

test('RoomManager: 직접 나가면 left 표시와 token 삭제, 끊김은 token 유지', () => {
  const manager = new RoomManager();
  const { room } = manager.createRoom({ nickname: 'A', mode: 'battle', socketId: 'sa' });
  manager.joinRoom({ roomId: room.roomId, nickname: 'B', socketId: 'sb' });
  manager.startRoom({ roomId: room.roomId, playerId: 'p1', socketId: 'sa' });

  manager.leave('sa', { explicit: true });
  manager.leave('sb');
  const [a, b] = room.players;
  expect(a).toMatchObject({ connected: false, left: true, token: null });
  expect(b.connected).toBe(false);
  expect(b.left).toBeUndefined();
  expect(typeof b.token).toBe('string');
});
