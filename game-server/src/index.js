const config = require('./config');
const logger = require('./logger');
const { MarketClient } = require('./mq/marketClient');
const { ResultClient } = require('./api/resultClient');
const { ScenarioCatalog } = require('./game/ScenarioCatalog');
const { loadRumorTemplates } = require('./game/rumorTemplates');
const { createGameServer } = require('./server');

async function main() {
  const market = new MarketClient({ url: config.rabbitmqUrl, logger });
  await market.connect();

  const results = new ResultClient({
    apiUrl: config.apiUrl,
    logger,
    retries: config.resultRetries,
    retryDelayMs: config.resultRetryDelayMs,
  });
  const scenarios = ScenarioCatalog.load(config.scenarioDir, logger);
  const { server, io } = createGameServer({
    market,
    logger,
    results,
    orderBook: config.orderBook,
    game: {
      durationSec: config.gameDurationSec,
      startCash: config.startCash,
      rumorCards: config.rumorCards,
      candleTicks: config.candleTicks,
      scenarioIds: scenarios.ids().length > 0 ? scenarios.ids() : config.scenarioIds,
      revealScenario: (id) => scenarios.reveal(id),
      backupGraceSec: config.backupGraceSec,
      endedRoomTtlMs: config.endedRoomTtlMs,
      rumorTemplates: loadRumorTemplates(config.rumorTemplatesPath, logger),
      rumorCooldownSec: config.rumorCooldownSec,
    },
  });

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
