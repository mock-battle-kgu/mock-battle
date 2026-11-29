// 모든 설정은 환경 변수로 받는다 (코드에 주소를 직접 쓰지 않기)
const path = require('path');

const list = (value, fallback) => (value ? value.split(',').map((s) => s.trim()).filter(Boolean) : fallback);

module.exports = {
  port: Number(process.env.PORT) || 4000,
  rabbitmqUrl: process.env.RABBITMQ_URL || 'amqp://localhost',
  apiUrl: process.env.API_URL || 'http://localhost:3000',
  gameDurationSec: Number(process.env.GAME_DURATION_SEC) || 600,
  logDir: process.env.LOG_DIR || './logs',

  // 게임 규칙 (docs/game-design.md 4장 초안)
  startCash: 10_000_000,
  rumorCards: 2,
  // 같은 종목에 루머를 다시 쓰려면 기다려야 하는 시간(초, 도배 방지)
  rumorCooldownSec: 10,
  // 루머 문장 파일 (Docker: 볼륨으로 연결해 이미지를 다시 빌드하지 않고 문장 수정)
  rumorTemplatesPath: process.env.RUMOR_TEMPLATES || path.resolve(__dirname, '../data/rumor-templates.json'),
  // 틱 몇 개로 캔들 하나를 만들지 (1초 틱 × 5 = 5초 캔들)
  candleTicks: 5,
  // 호가창 (v0.3): 매수·매도 5단계, 1호가 잔량 300만 원어치, 한 단계마다 1.5배
  orderBook: { levels: 5, baseDepthWon: 3_000_000, depthGrowth: 1.5 },
  // 시세가 끊겨도 게임이 끝나도록 하는 여유 시간(초)
  backupGraceSec: 5,
  // 게임이 끝난 뒤 방을 지우기까지 기다리는 시간(밀리초)
  endedRoomTtlMs: 30_000,
  // 결과 저장이 실패하면 2초 간격으로 3번까지 보낸다
  resultRetries: 3,
  resultRetryDelayMs: 2000,
  // 연습 모드 시나리오 폴더 (로컬: 저장소의 scenarios/, Docker: /app/scenarios)
  scenarioDir: process.env.SCENARIO_DIR || path.resolve(__dirname, '../../scenarios'),
  // index.json을 못 읽을 때만 쓰는 예비 목록
  scenarioIds: list(process.env.SCENARIO_IDS, ['covid-2020', 'chip-2024', 'battery-2023', 'platform-2021']),
};
