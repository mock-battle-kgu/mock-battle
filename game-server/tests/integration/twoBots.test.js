// 통합 테스트 (M단계): 봇이 실제 소켓으로 접속해 한 판을 끝까지 플레이한다
// 가짜 시세 엔진(FakeMarket)을 넣어 RabbitMQ·API 서버 없이 같은 프로세스에서 돌린다 (30초 게임 = 약 1.5초)
const { createGameServer } = require('../../src/server');
const { FakeMarket } = require('./FakeMarket');
const { Bot } = require('./Bot');

const DURATION = 30;
let market;
let app;
let results;
let url;
const bots = [];

beforeEach(async () => {
  market = new FakeMarket({ tickMs: 50 });
  results = { save: jest.fn().mockResolvedValue(1) };
  app = createGameServer({
    market,
    results,
    orderBook: { levels: 5, baseDepthWon: 3_000_000, depthGrowth: 1.5 },
    game: {
      durationSec: DURATION,
      startCash: 10_000_000,
      rumorCards: 2,
      rumorCooldownSec: 10,
      scenarioIds: ['covid-2020'],
      revealScenario: (id) => ({ scenarioId: id, name: '삼성전자', period: '2020-01-02 ~ 2020-06-30' }),
      backupGraceSec: 5,
      endedRoomTtlMs: 100,
    },
  });
  await new Promise((resolve) => app.server.listen(0, resolve));
  url = `http://127.0.0.1:${app.server.address().port}`;
});

afterEach(async () => {
  bots.splice(0).forEach((b) => b.close());
  market.close();
  for (const game of app.games.games.values()) clearTimeout(game.backupTimer);
  await new Promise((resolve) => app.io.close(resolve));
});

const bot = async (nickname) => {
  const b = await new Bot(url, nickname).connect();
  bots.push(b);
  return b;
};
const tickAt = (b, t) => b.waitFor('price:tick', (tick) => tick.t >= t);

test('대결 모드: 봇 2명이 주문·루머·뉴스·재접속을 거쳐 한 판을 끝까지 플레이한다', async () => {
  // 1. 방 만들기 → 참가 → 시작
  const host = await bot('호스트봇');
  const guest = await bot('게스트봇');
  const { roomId } = await host.create('battle');
  await guest.join(roomId);
  expect(await host.start()).toEqual({ ok: true });

  for (const b of [host, guest]) {
    const start = await b.waitFor('game:start');
    expect(start).toMatchObject({ mode: 'battle', durationSec: DURATION, rumorCards: 2 });
    expect((await b.waitFor('stock:info')).stocks.GANA.sector).toBe('반도체'); // 대결 모드는 업종 공개
    expect((await b.waitFor('orderbook:update')).books.GANA.asks).toHaveLength(5);
  }
  expect(market.controls[0]).toMatchObject({ type: 'start', roomId, mode: 'battle', durationSec: DURATION });

  // 2. 둘 다 같은 종목을 산다 → 호가대로 체결, 순매수량이 시세 엔진에 가고 가격이 오른다 (L단계)
  await tickAt(host, 2);
  const startPrice = host.received('price:tick')[0].prices.GANA;
  const [hostBuy, guestBuy] = await Promise.all([host.order('GANA', 'buy', 30), guest.order('GANA', 'buy', 30)]);
  for (const res of [hostBuy, guestBuy]) {
    expect(res).toMatchObject({ ok: true, qty: 30, requestedQty: 30 });
    expect(res.fills.length).toBeGreaterThanOrEqual(1);
  }
  const flow = await guest.waitFor('market:flow', (f) => f.buyRatio.GANA === 1);
  expect(flow.windowSec).toBe(10);
  const sentNet = market.flows.filter((f) => f.roomId === roomId).reduce((sum, f) => sum + (f.netQty.GANA ?? 0), 0);
  expect(sentNet).toBe(60);
  await host.waitFor('market:flow', (f) => f.impactPct.GANA > 0);
  const risen = await host.waitFor('price:tick', (tick) => tick.prices.GANA > startPrice);
  expect(risen.prices.GANA).toBeGreaterThan(startPrice);

  // 3. 루머 카드 → 상대 화면에 속보, 같은 종목 10초 도배 방지 (K단계)
  const rumorRes = await host.rumor('GANA', 'up');
  expect(rumorRes).toEqual({ ok: true, rumorCardsLeft: 1 });
  const rumorNews = await guest.waitFor('news:push', (n) => n.stock === 'GANA');
  expect(rumorNews.headline).toContain('가나전자');
  expect(Object.keys(rumorNews).sort()).toEqual(['headline', 'newsId', 'stock', 't']); // 루머 표시 없음
  expect(await guest.rumor('GANA', 'down')).toMatchObject({ ok: false, code: 'RUMOR_COOLDOWN' });

  // 4. 진짜 뉴스도 같은 형식·같은 번호 순서로 온다
  market.news(roomId, 'DARA', '다라항공, 유가 급등에 실적 경고');
  const realNews = await host.waitFor('news:push', (n) => n.stock === 'DARA');
  expect(realNews.newsId).toBe(`n${Number(rumorNews.newsId.slice(1)) + 1}`);

  // 5. 게스트 새로고침 → 같은 참가자로 돌아와 잔고·뉴스·루머 카드가 이어진다
  expect(await guest.reconnect()).toMatchObject({ ok: true, status: 'playing' });
  const resume = await guest.waitFor('game:resume');
  expect(resume.portfolio.holdings.GANA.qty).toBe(30);
  expect(resume.rumorCards).toBe(2);
  expect(resume.news.map((n) => n.newsId)).toEqual([rumorNews.newsId, realNews.newsId]);

  // 6. 시간이 끝나면 둘 다 game:end: 순위, 루머 공개, 결과 저장
  const [hostEnd, guestEnd] = await Promise.all([host.waitFor('game:end'), guest.waitFor('game:end')]);
  expect(hostEnd).toEqual(guestEnd);
  expect(hostEnd.ranks.map((r) => r.nickname).sort()).toEqual(['게스트봇', '호스트봇']);
  expect(hostEnd.rumors).toEqual([
    expect.objectContaining({ newsId: rumorNews.newsId, nickname: '호스트봇', stock: 'GANA', direction: 'up' }),
  ]);
  expect(market.controls.at(-1)).toEqual({ type: 'stop', roomId });

  const candles = host.received('candle:close');
  expect(candles.length).toBeGreaterThanOrEqual(DURATION / 5);
  expect(candles.some((c) => c.candles.GANA.v >= 30)).toBe(true); // 체결 수량이 거래량에 들어감

  await new Promise((resolve) => setImmediate(resolve));
  expect(results.save).toHaveBeenCalledTimes(1);
  const saved = results.save.mock.calls[0][0];
  expect(saved).toMatchObject({ roomId, mode: 'battle', durationSec: DURATION, gameKey: expect.any(String) });
  expect(Object.fromEntries(saved.players.map((p) => [p.nickname, p.rumorsUsed]))).toEqual({ 호스트봇: 1, 게스트봇: 0 });
});

test('연습 모드: 봇 1명이 업종 없이 지표를 받고, 끝나면 실제 종목이 공개된다', async () => {
  const solo = await bot('연습봇');
  const { roomId } = await solo.create('practice');
  await solo.start();

  const start = await solo.waitFor('game:start');
  expect(start).toMatchObject({ mode: 'practice', rumorCards: 0, stocks: [{ code: 'STOCK_A' }] });
  expect((await solo.waitFor('stock:info')).stocks).toEqual({ STOCK_A: { eps: 4000, bps: 30000, sectorPer: 12 } });
  expect(market.controls[0]).toMatchObject({ type: 'start', roomId, mode: 'practice', scenarioId: 'covid-2020' });

  await tickAt(solo, 2);
  expect(await solo.order('STOCK_A', 'buy', 10)).toMatchObject({ ok: true, qty: 10 });
  expect(await solo.rumor('STOCK_A', 'up')).toMatchObject({ ok: false, code: 'GAME_NOT_PLAYING' });

  const end = await solo.waitFor('game:end');
  expect(end.rumors).toEqual([]);
  expect(end.reveal).toMatchObject({ scenarioId: 'covid-2020', name: '삼성전자' });
  expect(solo.received('market:flow')).toEqual([]); // 매수 압력 게이지 없음
  expect(market.flows.filter((f) => f.roomId === roomId)).toEqual([]);
});
