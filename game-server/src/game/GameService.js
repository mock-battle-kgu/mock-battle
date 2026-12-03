// 한 판의 진행: 시작 신호 → 시세 전달 → 시간 종료 → 정리 (docs/game-design.md 6-2)
// 시계는 시세 엔진의 t를 따르고, 시세가 끊겨도 끝나도록 백업 타이머를 둔다.
const { randomUUID } = require('node:crypto');
const { BATTLE_STOCKS, PRACTICE_STOCKS } = require('./stocks');
const { CandleBuilder } = require('./CandleBuilder');
const { Portfolio } = require('./Portfolio');
const { GameError } = require('./errors');
const { visibleStockInfo } = require('./stockInfo');
const { rankPlayers } = require('./Ranking');
const { FlowTracker } = require('./FlowTracker');
const { RumorDeck } = require('./RumorDeck');

class GameService {
  constructor({
    io,
    market,
    rooms,
    logger,
    durationSec,
    startCash,
    rumorCards,
    scenarioIds,
    backupGraceSec,
    endedRoomTtlMs,
    broadcastRoom,
    candleTicks = 5,
    revealScenario = () => null,
    createOrderBook = null, // 종목마다 호가창을 만드는 함수 (없으면 v0.2처럼 현재가로 체결)
    random = Math.random,
    results = null, // ResultClient: 게임 결과 저장 (없으면 저장하지 않음)
    now = () => new Date(),
    rumorTemplates = null, // 루머 문장 (data/rumor-templates.json, 없으면 RumorDeck의 예비 문장)
    rumorCooldownSec = 10,
  }) {
    Object.assign(this, {
      io, market, rooms, logger, durationSec, startCash, rumorCards,
      scenarioIds, backupGraceSec, endedRoomTtlMs, broadcastRoom, candleTicks, revealScenario, random,
      results, now, rumorTemplates, rumorCooldownSec,
    });
    this.games = new Map(); // roomId → 진행 중인 게임
    this.createOrderBook = createOrderBook;
  }

  // 재접속한 참가자 한 명에게 지금 게임 상태를 한 번에 보낸다 (protocol.md game:resume, v0.3)
  // 끝난 게임이면(삭제 전 30초) 결과 화면을 다시 볼 수 있게 game:end를 다시 보낸다
  resume({ roomId, playerId, socketId }) {
    const game = this.games.get(roomId);
    if (!game) return false;
    const to = this.io.to(socketId);
    if (game.ended) {
      if (game.endPayload) to.emit('game:end', game.endPayload);
      return true;
    }
    const isBattle = game.mode === 'battle';
    const stocks = isBattle ? BATTLE_STOCKS : PRACTICE_STOCKS;
    const portfolio = game.portfolios.get(playerId);
    to.emit('game:resume', {
      mode: game.mode,
      durationSec: this.durationSec,
      startCash: this.startCash,
      rumorCards: game.rumorDeck ? game.rumorDeck.left(playerId) : 0, // 이 참가자의 남은 장 수
      stocks: stocks.map(({ code, name }) => ({ code, name })),
      t: game.t,
      prices: game.prices,
      candles: game.candles, // 지금까지 닫힌 캔들 전부 (candle:close 형식의 배열)
      portfolio: portfolio ? portfolio.snapshot(game.prices) : null,
      stockInfo: visibleStockInfo(game.mode, game.fundamentals), // stock:info와 같은 필터 (연습 모드는 업종 제외)
      books: Object.fromEntries(Object.entries(game.books ?? {}).map(([code, book]) => [code, book.snapshot()])),
      news: game.news, // 지금까지 나온 news:push 전부 (진짜 뉴스·루머 구분 없음)
    });
    return true;
  }

  startGame(room) {
    const isBattle = room.mode === 'battle';
    const stocks = isBattle ? BATTLE_STOCKS : PRACTICE_STOCKS;
    const game = {
      roomId: room.roomId,
      mode: room.mode,
      startedAt: this.now(), // 결과 저장의 playedAt
      gameKey: randomUUID(), // 게임 한 판의 고유 ID: 결과 중복 저장 방지 (roomId는 재사용되는 PIN)
      t: 0,
      prices: {},
      ended: false,
      scenarioId: isBattle ? null : this.pickScenario(),
      candleBuilder: new CandleBuilder(this.candleTicks),
      candles: [], // 완성된 캔들 기록 (결과 화면·복기용)
      books: {}, // 종목별 호가창 (createOrderBook이 있을 때만)
      fundamentals: null, // 종목 지표 (stock:info, 재접속 때 다시 보냄)
      stockCodes: stocks.map((s) => s.code),
      // 참가자마다 시작 자금으로 계좌를 만든다
      portfolios: new Map(room.players.map((p) => [p.playerId, new Portfolio(this.startCash)])),
      orders: [], // 체결 기록 (플레이어 시장 영향·결과 분석용)
      flow: isBattle ? new FlowTracker() : null, // 플레이어 시장 영향 (대결 모드만)
      news: [], // 방에 나간 news:push 기록 (재접속 때 다시 보냄)
      newsSeq: 0, // newsId 번호 (진짜 뉴스와 루머가 같은 순서를 씀)
      rumors: [], // 루머 기록: 게임이 끝날 때만 공개
      rumorDeck: isBattle
        ? new RumorDeck({
          cardsPerPlayer: this.rumorCards,
          cooldownSec: this.rumorCooldownSec,
          templates: this.rumorTemplates,
          random: this.random,
        })
        : null, // 루머 카드 (대결 모드만)
      backupTimer: null,
    };
    this.games.set(room.roomId, game);

    // 참가자 전원에게 게임 시작 알림을 먼저 보낸다 (시작가는 곧 오는 t=0 price:tick으로 전달)
    this.io.to(room.roomId).emit('game:start', {
      mode: room.mode,
      durationSec: this.durationSec,
      startCash: this.startCash,
      rumorCards: isBattle ? this.rumorCards : 0,
      stocks: stocks.map(({ code, name }) => ({ code, name })),
    });

    // 시세 엔진에 시장 시작 신호 (protocol.md 3장 market.control)
    const control = { type: 'start', roomId: room.roomId, mode: room.mode, durationSec: this.durationSec };
    if (isBattle) control.stocks = stocks.map((s) => s.code);
    else control.scenarioId = game.scenarioId;
    this.market.publishControl(control);

    game.backupTimer = setTimeout(
      () => this.endGame(room.roomId, 'backup-timer'),
      (this.durationSec + this.backupGraceSec) * 1000,
    );
    this.logger?.info({ roomId: room.roomId, mode: room.mode, scenarioId: game.scenarioId }, 'game started');
  }

  pickScenario() {
    return this.scenarioIds[Math.floor(this.random() * this.scenarioIds.length)];
  }

  // 시세 엔진의 market.tick 처리
  handleTick({ roomId, t, prices, impactPct = {} }) {
    const game = this.games.get(roomId);
    if (!game || game.ended || !prices) return;
    game.t = t;
    game.prices = { ...game.prices, ...prices };
    this.io.to(roomId).emit('price:tick', { t, prices });
    this.emitFlow(game, impactPct);
    this.emitCandle(game, game.candleBuilder.add(t, prices));
    this.refreshBooks(game, prices);
    this.emitStandings(game);
    if (t >= this.durationSec) this.endGame(roomId, 'time');
  }

  players(game) {
    return this.rooms.get(game.roomId)?.players ?? [];
  }

  // 참가자 한 명에게 내 계좌 상태 (protocol.md portfolio:update)
  emitPortfolio(game, player) {
    if (!player.connected) return;
    const portfolio = game.portfolios.get(player.playerId);
    if (portfolio) this.io.to(player.socketId).emit('portfolio:update', portfolio.snapshot(game.prices));
  }

  // 1초마다: 각자에게 portfolio:update, 대결 모드는 방 전체에 rank:update
  emitStandings(game) {
    const players = this.players(game);
    for (const player of players) this.emitPortfolio(game, player);
    if (game.mode !== 'battle') return;
    const ranks = rankPlayers(players, game.portfolios, game.prices)
      .map(({ rank, playerId, nickname, returnPct }) => ({ rank, playerId, nickname, returnPct }));
    this.io.to(game.roomId).emit('rank:update', { t: game.t, ranks });
  }

  // order:place 처리: 호가창을 차례로 먹으며 체결 (화면이 보낸 가격은 받지 않음)
  placeOrder({ roomId, playerId, stock, side, qty }) {
    const game = this.games.get(roomId);
    if (!game || game.ended) throw new GameError('GAME_NOT_PLAYING', 'game is not playing');
    const portfolio = game.portfolios.get(playerId);
    if (!portfolio) throw new GameError('GAME_NOT_PLAYING', 'player is not in this game');
    if (!game.stockCodes.includes(stock)) throw new GameError('INVALID_STOCK', 'unknown stock');
    if (side !== 'buy' && side !== 'sell') throw new GameError('INVALID_SIDE', 'side must be buy or sell');
    const lastPrice = game.prices[stock];
    if (lastPrice === undefined) throw new GameError('GAME_NOT_PLAYING', 'price is not ready yet');

    const { result, fills } = this.execute(game, portfolio, { stock, side, qty, lastPrice });
    const requestedQty = qty;
    const { price } = result; // 평균 체결가
    qty = result.qty; // 호가 잔량이 모자라면 일부만 체결된다
    game.orders.push({ t: game.t, playerId, stock, side, qty, price });
    game.flow?.record(stock, side, qty);
    // 체결되면 1초를 기다리지 않고 바로 내 계좌 상태를 보낸다
    const player = this.players(game).find((p) => p.playerId === playerId);
    if (player) this.emitPortfolio(game, player);
    game.candleBuilder.addVolume(stock, qty); // 체결 수량은 다음 틱 캔들 거래량에 더한다
    this.logger?.debug({ roomId, playerId, stock, side, qty, price }, 'order filled');
    return fills ? { ...result, requestedQty, fills } : result;
  }

  // 체결: 호가창이 있으면 호가를 차례로 먹고, 없으면 현재가로 바로 체결 (v0.2 방식)
  // 순서: 미리보기(quote) → 계좌 반영(오류면 여기서 멈춤, 호가는 그대로) → 잔량 차감(commit)
  execute(game, portfolio, { stock, side, qty, lastPrice }) {
    const book = game.books[stock];
    if (!book) {
      const result = side === 'buy' ? portfolio.buy(stock, qty, lastPrice) : portfolio.sell(stock, qty, lastPrice);
      return { result, fills: null };
    }
    Portfolio.checkQty(qty);
    const { fills } = book.quote(side, qty);
    const result = portfolio.applyFills(stock, side, fills);
    book.commit(side, fills);
    this.io.to(game.roomId).emit('orderbook:update', { t: game.t, books: { [stock]: book.snapshot() } });
    return { result, fills };
  }

  // 1초마다: 새 시세로 호가와 잔량을 다시 만들고 방 전체에 보낸다
  refreshBooks(game, prices) {
    if (!this.createOrderBook) return;
    const books = {};
    for (const [code, price] of Object.entries(prices)) {
      game.books[code] ??= this.createOrderBook();
      game.books[code].refresh(price);
      books[code] = game.books[code].snapshot();
    }
    this.io.to(game.roomId).emit('orderbook:update', { t: game.t, books });
  }

  // 방 전체에 뉴스 한 건 (진짜 뉴스·루머 같은 형식, 루머 여부는 넣지 않음)
  pushNews(game, { t, stock, headline }) {
    game.newsSeq += 1;
    const news = { newsId: `n${game.newsSeq}`, t, stock, headline };
    game.news.push(news);
    this.io.to(game.roomId).emit('news:push', news);
    return news;
  }

  // 시세 엔진의 market.news 처리: effectPct는 빼고 화면에 전달 (protocol.md market.news)
  handleNews({ roomId, t, stock, headline }) {
    const game = this.games.get(roomId);
    if (!game || game.ended || !game.stockCodes.includes(stock) || typeof headline !== 'string') return;
    this.pushNews(game, { t: t ?? game.t, stock, headline });
  }

  // rumor:use 처리 (protocol.md rumor:use, 대결 모드만)
  useRumor({ roomId, playerId, stock, direction }) {
    const game = this.games.get(roomId);
    if (!game || game.ended || !game.rumorDeck) throw new GameError('GAME_NOT_PLAYING', 'rumor cards are battle only');
    const player = this.players(game).find((p) => p.playerId === playerId);
    if (!player || !game.portfolios.has(playerId)) throw new GameError('GAME_NOT_PLAYING', 'player is not in this game');
    const info = BATTLE_STOCKS.find((s) => s.code === stock);
    if (!info || !game.stockCodes.includes(stock)) throw new GameError('INVALID_STOCK', 'unknown stock');

    const { headline, left } = game.rumorDeck.use({ playerId, stock, stockName: info.name, direction, t: game.t });
    const news = this.pushNews(game, { t: game.t, stock, headline });
    game.rumors.push({ newsId: news.newsId, playerId, nickname: player.nickname, stock, direction, t: game.t, headline });
    this.logger?.info({ roomId, playerId, stock, direction, newsId: news.newsId }, 'rumor used');
    return { rumorCardsLeft: left };
  }

  // market.tick t=0의 종목 지표를 화면에 전달 (protocol.md stock:info)
  handleStockInfo({ roomId, fundamentals }) {
    const game = this.games.get(roomId);
    if (!game || game.ended || !fundamentals) return;
    // 연습 모드는 종목을 숨기므로 업종(sector) 등 지표 외 정보는 빼고 보낸다 (공개는 game:end의 reveal)
    // 재접속(game:resume)도 이 값을 다시 보내므로 걸러낸 값을 저장한다
    game.fundamentals = visibleStockInfo(game.mode, fundamentals);
    this.io.to(roomId).emit('stock:info', { stocks: game.fundamentals });
  }

  // 1초마다 (대결 모드만): 지난 1초 순매수량 → 시세 엔진, 최근 10초 매수 비율 → 화면
  emitFlow(game, impactPct) {
    if (!game.flow) return;
    const netQty = game.flow.roll();
    this.market.publishFlow({ roomId: game.roomId, t: game.t, netQty });
    this.io.to(game.roomId).emit('market:flow', {
      t: game.t,
      windowSec: game.flow.windowSec,
      buyRatio: game.flow.buyRatio(),
      impactPct,
    });
  }

  emitCandle(game, closed) {
    if (!closed) return;
    if (Array.isArray(closed)) return closed.forEach((c) => this.emitCandle(game, c));
    game.candles.push(closed);
    this.io.to(game.roomId).emit('candle:close', closed);
  }

  // market.tick의 시장 거래량을 이번 틱 캔들에 넣는다 (handleTick보다 먼저 호출, v0.3)
  handleVolumes({ roomId, volumes }) {
    const game = this.games.get(roomId);
    if (!game || game.ended || !volumes) return;
    for (const [code, qty] of Object.entries(volumes)) game.candleBuilder.addVolume(code, qty);
  }

  endGame(roomId, reason) {
    const game = this.games.get(roomId);
    if (!game || game.ended) return; // 두 번 끝나지 않게
    game.ended = true;
    clearTimeout(game.backupTimer);
    // 5초를 다 못 채운 마지막 캔들도 닫아서 보낸다
    this.emitCandle(game, game.candleBuilder.flush(game.t));

    // 마지막 시세로 최종 순위 (saveResult로 API 서버에 저장)
    game.finalRanks = rankPlayers(this.players(game), game.portfolios, game.prices);

    const room = this.rooms.endRoom(roomId);
    if (room) this.broadcastRoom(room);

    // 연습 모드는 끝나면 실제 종목·기간 공개, 대결 모드는 어떤 뉴스가 누구의 루머였는지 공개
    const reveal = game.mode === 'practice' ? this.revealScenario(game.scenarioId) : null;
    game.endPayload = { ranks: game.finalRanks, rumors: game.rumors, reveal }; // 재접속하면 다시 보냄
    this.io.to(roomId).emit('game:end', game.endPayload);
    this.market.publishControl({ type: 'stop', roomId });
    this.logger?.info({ roomId, reason, t: game.t }, 'game ended');
    this.saveResult(game);

    setTimeout(() => {
      this.games.delete(roomId);
      this.rooms.remove(roomId);
    }, this.endedRoomTtlMs);
  }

  // 최종 순위를 API 서버에 저장 (기다리지 않음, 실패해도 게임에는 영향 없음)
  saveResult(game) {
    if (!this.results) return;
    this.results
      .save({
        gameKey: game.gameKey,
        roomId: game.roomId,
        mode: game.mode,
        playedAt: game.startedAt.toISOString(),
        durationSec: this.durationSec,
        players: game.finalRanks.map(({ rank, playerId, nickname, returnPct, totalAsset }) => ({
          nickname,
          rank,
          returnPct,
          totalAsset,
          rumorsUsed: game.rumorDeck?.used(playerId) ?? 0,
        })),
      })
      .catch(() => {}); // save는 오류를 던지지 않지만 혹시 몰라 막아 둔다
  }

  get(roomId) {
    return this.games.get(roomId) ?? null;
  }
}

module.exports = { GameService };
