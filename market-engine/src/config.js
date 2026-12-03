// 환경 변수와 상수를 한곳에 모아둡니다.
// 수치는 H단계(튜닝)에서 scripts/simulate-balance.js 2,000판 결과로 조정했습니다.
const path = require("path");

module.exports = {
  rabbitmq: {
    // 로컬: amqp://localhost / Docker Compose: amqp://rabbitmq
    url: process.env.RABBITMQ_URL || "amqp://localhost",
    exchange: "market", // protocol.md 3장
    retryCount: 5, // 연결 실패 시 재시도 횟수
    retryDelayMs: 3000, // 재시도 간격 (3초)
  },
  // 연습 모드 시나리오 폴더 (컨테이너에서는 /app/scenarios)
  scenarioDir:
    process.env.SCENARIO_DIR || path.resolve(__dirname, "../../scenarios"),
  // 틱 간격 (테스트에서는 줄여서 사용)
  tickMs: Number(process.env.TICK_MS) || 1000,
  logLevel: process.env.LOG_LEVEL || "info",

  // 가격 규칙 (가이드 4-1)
  price: {
    maxTickChange: 0.05, // 한 틱에 ±5% 넘게 움직이지 않음
    minPrice: 1000, // 최저 1,000원
    unit: 10, // 10원 단위
    meanReversion: 0.0015, // 적정가 회귀 세기 κ (격차가 1초에 0.15%씩 줄어듦, 가이드 4-5)
    // H단계: 0.005 → 0.0015 (PER 전략이 거의 무조건 이기던 것을 완화)
  },

  // 대결 모드 뉴스 (가이드 4-2)
  news: {
    minGapSec: 40, // 뉴스 간격 최소
    maxGapSec: 90, // 뉴스 간격 최대
    spreadTicks: 3, // 효과를 3틱에 나눠 반영
    // H단계: 5 → 3 (늦게 보고 따라 사도 이득이던 것을 완화, 빨리 반응해야 유리)
    quietEndSec: 15, // 끝나기 15초 전부터는 새 뉴스 없음
  },

  // 대결 모드 시장 거래량 (가이드 4-6)
  volume: {
    baseWon: 10000000, // 1초 기본 거래 금액 (약 1,000만 원어치)
    noise: 0.3, // 무작위 배수 exp(0.3 × Z), 평균 약 1
  },

  // 플레이어 시장 영향 (가이드 4-3)
  // impactPct = 최근 10초 순매수량 ÷ 기준 거래량 × 계수, 범위 ±3%
  flow: {
    windowSec: 10, // 최근 10초 순매수량을 합산, 10초에 걸쳐 나눠 반영
    baseVolume: 1000, // 기준 거래량 (주)
    multiplier: 2, // 기준 거래량만큼 사면 +2%
    maxImpactPct: 3, // 최대 ±3%
  },
};
