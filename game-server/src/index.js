const config = require('./config');
const logger = require('./logger');
const { createApp } = require('./app');
const { MarketClient } = require('./mq/marketClient');
const { ResultClient } = require('./api/resultClient');
const { RoomManager } = require('./game/RoomManager');
const { GameService } = require('./game/GameService');
const { ScenarioCatalog } = require('./game/ScenarioCatalog');
const { OrderBook } = require('./game/OrderBook');
const { registerRoomHandlers, broadcastRoom } = require('./socket/roomHandlers');
const { registerGameHandlers } = require('./socket/gameHandlers');
const { registerRejoinHandlers } = require('./socket/rejoinHandlers');
const { loadRumorTemplates } = require('./game/rumorTemplates');

async function main() {
  const { server, io } = createApp({ logger });

  const market = new MarketClient({ url: config.rabbitmqUrl, logger });
  await market.connect();

  const rooms = new RoomManager();
  const results = new ResultClient({
    apiUrl: config.apiUrl,
    logger,
    retries: config.resultRetries,
    retryDelayMs: config.resultRetryDelayMs,
  });
  const scenarios = ScenarioCatalog.load(config.scenarioDir, logger);
  const games = new GameService({
    io,
    market,
    rooms,
    logger,
    durationSec: config.gameDurationSec,
    startCash: config.startCash,
    rumorCards: config.rumorCards,
    candleTicks: config.candleTicks,
    scenarioIds: scenarios.ids().length > 0 ? scenarios.ids() : config.scenarioIds,
    revealScenario: (id) => scenarios.reveal(id),
    backupGraceSec: config.backupGraceSec,
    endedRoomTtlMs: config.endedRoomTtlMs,
    createOrderBook: () => new OrderBook(config.orderBook),
    broadcastRoom: (room) => broadcastRoom(io, room),
    results,
    rumorTemplates: loadRumorTemplates(config.rumorTemplatesPath, logger),
    rumorCooldownSec: config.rumorCooldownSec,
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

  server.listen(config.port, () => {
    logger.info({ port: config.port, gameDurationSec: config.gameDurationSec }, 'game-server started');
  });

  // docker compose down 때 깔끔하게 종료
  const shutdown = async (signal) => {
    logger.info({ signal }, 'shutting down');
    setTimeout(() => process.exit(1), 5000).unref();
    await market.close().catch(() => {});
    io.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  logger.error({ err: err.message }, 'failed to start');
  process.exit(1);
});
