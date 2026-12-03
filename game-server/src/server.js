// 게임 서버 조립: Express + Socket.IO + 방·게임 로직 + 소켓 핸들러를 한곳에서 묶는다
// index.js는 실제 RabbitMQ·API 서버를 넣어 쓰고, 통합 테스트(tests/integration)는 가짜 시세 엔진을 넣어 쓴다
const { createApp } = require('./app');
const { RoomManager } = require('./game/RoomManager');
const { GameService } = require('./game/GameService');
const { OrderBook } = require('./game/OrderBook');
const { registerRoomHandlers, broadcastRoom } = require('./socket/roomHandlers');
const { registerGameHandlers } = require('./socket/gameHandlers');
const { registerRejoinHandlers } = require('./socket/rejoinHandlers');

// market: onTick·onNews·publishControl·publishFlow를 가진 객체 (MarketClient 또는 가짜)
// game: GameService에 그대로 넘길 설정 (durationSec, startCash, scenarioIds, rumorTemplates 등)
function createGameServer({ market, logger, results = null, orderBook, game = {} }) {
  const { server, io } = createApp({ logger });
  const rooms = new RoomManager();
  const games = new GameService({
    io,
    market,
    rooms,
    logger,
    results,
    createOrderBook: orderBook ? () => new OrderBook(orderBook) : undefined,
    broadcastRoom: (room) => broadcastRoom(io, room),
    ...game,
  });

  market.onTick((tick) => games.handleVolumes(tick)); // 거래량을 먼저 넣고 아래 handleTick에서 캔들로 묶는다
  market.onTick((tick) => {
    games.handleTick(tick);
    if (tick.fundamentals) games.handleStockInfo(tick); // t=0에만 옴
  });
  market.onNews((news) => games.handleNews(news)); // 진짜 뉴스 → news:push

  registerRoomHandlers({ io, rooms, logger, onGameStart: (room) => games.startGame(room) });
  registerGameHandlers({ io, games, logger });
  registerRejoinHandlers({ io, rooms, games, logger });

  return { server, io, rooms, games };
}

module.exports = { createGameServer };
