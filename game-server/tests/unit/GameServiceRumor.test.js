// v1.0 루머 카드와 뉴스 전달 (protocol.md rumor:use, news:push, game:end rumors, market.news)
const { GameService } = require('../../src/game/GameService');
const { RoomManager } = require('../../src/game/RoomManager');

const templates = { up: ['{name}, 대형 수주 임박설'], down: ['{name}, 실적 쇼크 우려'] };

function setup({ mode = 'battle', durationSec = 600, results = null } = {}) {
  const sent = [];
  const io = { to: (target) => ({ emit: (event, data) => sent.push({ target, event, data }) }) };
  const market = { publishControl: () => {}, publishFlow: () => {} };
  const rooms = new RoomManager();
  const { room } = rooms.createRoom({ nickname: '방장', mode, socketId: 's1' });
  if (mode === 'battle') rooms.joinRoom({ roomId: room.roomId, nickname: '손님', socketId: 's2' });
  rooms.startRoom({ roomId: room.roomId, playerId: 'p1' });
  const games = new GameService({
    io, market, rooms, results,
    durationSec, startCash: 10_000_000, rumorCards: 2,
    scenarioIds: ['covid-2020'], backupGraceSec: 5, endedRoomTtlMs: 30_000,
    broadcastRoom: () => {}, random: () => 0, rumorTemplates: templates,
  });
  games.startGame(room);
  const roomId = room.roomId;
  const tick = (t) => games.handleTick({ roomId, t, prices: mode === 'battle' ? { GANA: 46_000, DARA: 18_000 } : { STOCK_A: 10_000 } });
  const rumor = (playerId, stock, direction = 'up') => games.useRumor({ roomId, playerId, stock, direction });
  const events = (event) => sent.filter((s) => s.event === event);
  return { games, roomId, tick, rumor, events };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('루머를 쓰면 방 전체에 진짜 뉴스와 같은 형식의 news:push가 간다', () => {
  const { roomId, tick, rumor, events } = setup();
  tick(30);
  expect(rumor('p2', 'GANA', 'up')).toEqual({ rumorCardsLeft: 1 });
  expect(events('news:push')).toEqual([
    { target: roomId, event: 'news:push', data: { newsId: 'n1', t: 30, stock: 'GANA', headline: '가나전자, 대형 수주 임박설' } },
  ]);
  // 루머 여부·보낸 사람은 화면에 가지 않는다
  expect(Object.keys(events('news:push')[0].data).sort()).toEqual(['headline', 'newsId', 'stock', 't']);
});

test('진짜 뉴스는 effectPct를 빼고 전달하고, 루머와 같은 번호 순서를 쓴다', () => {
  const { games, roomId, tick, rumor, events } = setup();
  tick(10);
  games.handleNews({ roomId, t: 10, stock: 'DARA', headline: '다라항공, 유가 급등에 실적 경고', effectPct: -4 });
  tick(20);
  rumor('p1', 'GANA', 'down');
  games.handleNews({ roomId, t: 25, stock: 'GANA', headline: '가나전자, 신규 생산 라인 조기 가동 결정', effectPct: 2 });

  const pushed = events('news:push').map((e) => e.data);
  expect(pushed.map((n) => n.newsId)).toEqual(['n1', 'n2', 'n3']);
  expect(pushed[0]).toEqual({ newsId: 'n1', t: 10, stock: 'DARA', headline: '다라항공, 유가 급등에 실적 경고' });
  expect(pushed[1]).toMatchObject({ newsId: 'n2', t: 20, stock: 'GANA', headline: '가나전자, 실적 쇼크 우려' });
});

test('끝난 방·없는 방·이 게임에 없는 종목의 뉴스는 버린다', () => {
  const { games, roomId, events } = setup({ durationSec: 2 });
  games.handleNews({ roomId: '000000', t: 1, stock: 'GANA', headline: 'x' });
  games.handleNews({ roomId, t: 1, stock: 'NOPE', headline: 'x' });
  games.handleTick({ roomId, t: 2, prices: { GANA: 46_000 } }); // 시간 종료
  games.handleNews({ roomId, t: 3, stock: 'GANA', headline: 'x' });
  expect(events('news:push')).toEqual([]);
});

test('같은 종목 10초 도배 방지, 카드 소진, 잘못된 값은 오류 코드로 거부한다', () => {
  const { tick, rumor } = setup();
  tick(100);
  rumor('p1', 'GANA');
  tick(105);
  expect(() => rumor('p2', 'GANA')).toThrow(expect.objectContaining({ code: 'RUMOR_COOLDOWN' }));
  expect(() => rumor('p2', 'NOPE')).toThrow(expect.objectContaining({ code: 'INVALID_STOCK' }));
  expect(() => rumor('p2', 'DARA', 'sideways')).toThrow(expect.objectContaining({ code: 'INVALID_DIRECTION' }));
  expect(rumor('p2', 'DARA')).toEqual({ rumorCardsLeft: 1 }); // 위 실패들로 카드가 줄지 않음
  tick(120);
  expect(rumor('p1', 'GANA')).toEqual({ rumorCardsLeft: 0 });
  tick(140);
  expect(() => rumor('p1', 'DARA')).toThrow(expect.objectContaining({ code: 'NO_RUMOR_CARD' }));
});

test('연습 모드·참가자가 아닌 사람·끝난 게임은 GAME_NOT_PLAYING', () => {
  const practice = setup({ mode: 'practice' });
  practice.tick(1);
  expect(() => practice.rumor('p1', 'STOCK_A')).toThrow(expect.objectContaining({ code: 'GAME_NOT_PLAYING' }));

  const battle = setup({ durationSec: 2 });
  battle.tick(1);
  expect(() => battle.rumor('p9', 'GANA')).toThrow(expect.objectContaining({ code: 'GAME_NOT_PLAYING' }));
  battle.tick(2);
  expect(() => battle.rumor('p1', 'GANA')).toThrow(expect.objectContaining({ code: 'GAME_NOT_PLAYING' }));
});

test('game:end에 어떤 뉴스가 누구의 루머였는지 공개하고, 결과 저장에 쓴 장 수가 들어간다', () => {
  const results = { save: jest.fn().mockResolvedValue(1) };
  const { games, roomId, tick, rumor, events } = setup({ durationSec: 60, results });
  tick(10);
  games.handleNews({ roomId, t: 10, stock: 'DARA', headline: '진짜 뉴스' });
  rumor('p2', 'GANA', 'up');
  tick(30);
  rumor('p2', 'DARA', 'down');
  tick(60);

  const [{ data }] = events('game:end');
  expect(data.rumors).toEqual([
    { newsId: 'n2', playerId: 'p2', nickname: '손님', stock: 'GANA', direction: 'up', t: 10, headline: '가나전자, 대형 수주 임박설' },
    { newsId: 'n3', playerId: 'p2', nickname: '손님', stock: 'DARA', direction: 'down', t: 30, headline: '다라항공, 실적 쇼크 우려' },
  ]);
  const players = results.save.mock.calls[0][0].players;
  expect(Object.fromEntries(players.map((p) => [p.nickname, p.rumorsUsed]))).toEqual({ 방장: 0, 손님: 2 });
});

test('루머를 안 쓰면 rumors는 빈 배열, 연습 모드도 빈 배열', () => {
  const battle = setup({ durationSec: 2 });
  battle.tick(2);
  expect(battle.events('game:end')[0].data.rumors).toEqual([]);
  const practice = setup({ mode: 'practice', durationSec: 2 });
  practice.tick(2);
  expect(practice.events('game:end')[0].data.rumors).toEqual([]);
});

test('재접속하면 남은 루머 카드 수와 지금까지의 뉴스를 받는다', () => {
  const { games, roomId, tick, rumor, events } = setup();
  tick(10);
  games.handleNews({ roomId, t: 10, stock: 'DARA', headline: '진짜 뉴스' });
  rumor('p2', 'GANA');

  games.resume({ roomId, playerId: 'p2', socketId: 's2-new' });
  games.resume({ roomId, playerId: 'p1', socketId: 's1-new' });
  const resumed = events('game:resume');
  expect(resumed[0].data.rumorCards).toBe(1);
  expect(resumed[1].data.rumorCards).toBe(2);
  expect(resumed[0].data.news.map((n) => n.newsId)).toEqual(['n1', 'n2']);
  expect(resumed[0].data.news[1]).not.toHaveProperty('playerId');
});
