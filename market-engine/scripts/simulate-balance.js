// 밸런스 점검 시뮬레이션 (H단계)
// 대결 모드 한 판(600초)을 여러 시드로 돌려서
//  1) 한 판 가격 변동 폭  2) 뉴스 개수
//  3) 실력(PER·뉴스 판단)이 운보다 유리한지 확인
// 사용법: node scripts/simulate-balance.js [판 수, 기본 2000]
const PriceModel = require("../src/model/PriceModel");
const NewsEngine = require("../src/model/NewsEngine");
const { makeFundamentals } = require("../src/model/Fundamentals");
const { createRandom } = require("../src/model/random");
const STOCKS = require("../src/data/stocks.json");

const GAMES = Number(process.argv[2]) || 2000;
const CODES = Object.keys(STOCKS);
const T = 600;

// 한 판 진행: 시세 엔진 MarketRoom과 같은 순서 (뉴스 효과 → 가격 → 새 뉴스)
function playGame(seed) {
  const fundamentals = makeFundamentals(CODES, createRandom(seed + 1));
  const model = new PriceModel({ codes: CODES, seed, fundamentals });
  const news = new NewsEngine({ codes: CODES, seed: (seed ^ 0x9e3779b9) >>> 0 });
  const history = [model.snapshot()];
  const events = [];
  for (let t = 1; t <= T; t++) {
    history.push(model.step(news.effectsAt(t)));
    const n = news.emit(t, T);
    if (n) events.push(n);
  }
  return { fundamentals, history, events };
}

const ret = (history, code, from = 0, to = T) => history[to][code] / history[from][code] - 1;

// 전략 1: 운 — 아무 종목이나 하나 사서 끝까지 보유
function luck(game, rng) {
  const code = CODES[Math.floor(rng.next() * CODES.length)];
  return ret(game.history, code);
}

// 전략 2: PER — 적정가 대비 가장 싼(업종 PER보다 PER이 가장 낮은) 종목을 사서 보유
function per(game) {
  const start = game.history[0];
  const best = CODES.reduce((a, c) => {
    const f = game.fundamentals[c];
    const score = (f.eps * f.sectorPer) / start[c]; // 클수록 저평가
    return score > a.score ? { c, score } : a;
  }, { c: null, score: -Infinity });
  return ret(game.history, best.c);
}

// 전략 3: 뉴스 — 호재를 보고 2초 뒤(사람 반응 시간) 사서 10초 뒤 팔고, 그 외에는 현금
function newsTrader(game) {
  let value = 1;
  for (const n of game.events) {
    if (n.effectPct <= 0 || n.t + 12 > T) continue;
    value *= 1 + ret(game.history, n.stock, n.t + 2, n.t + 12);
  }
  return value - 1;
}

const results = { luck: [], per: [], news: [] };
const moves = [];
let newsCount = 0;
let perBeatsLuck = 0;
const rng = createRandom(777);

for (let seed = 1; seed <= GAMES; seed++) {
  const game = playGame(seed);
  const l = luck(game, rng);
  const p = per(game);
  const nw = newsTrader(game);
  results.luck.push(l);
  results.per.push(p);
  results.news.push(nw);
  if (p > l) perBeatsLuck++;
  newsCount += game.events.length;
  for (const c of CODES) moves.push(Math.abs(ret(game.history, c)) * 100);
}

const pct = (v) => `${(v * 100).toFixed(2)}%`;
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const winRate = (a) => a.filter((v) => v > 0).length / a.length;
moves.sort((a, b) => a - b);
const q = (p) => moves[Math.floor(moves.length * p)].toFixed(1);

console.log(`판 수: ${GAMES}`);
console.log(`한 판 종목별 변동 폭 |등락률|: 중앙값 ${q(0.5)}%, 하위 10% ${q(0.1)}%, 상위 10% ${q(0.9)}%`);
console.log(`한 판 뉴스 개수 평균: ${(newsCount / GAMES).toFixed(1)}개`);
console.log("전략별 평균 수익률 / 수익 낸 판 비율");
console.log(`  운(아무 종목 보유)   ${pct(mean(results.luck))} / ${pct(winRate(results.luck))}`);
console.log(`  PER(저평가 종목 보유) ${pct(mean(results.per))} / ${pct(winRate(results.per))}`);
console.log(`  뉴스(호재 단타)       ${pct(mean(results.news))} / ${pct(winRate(results.news))}`);
console.log(`PER 전략이 운 전략을 이긴 판: ${pct(perBeatsLuck / GAMES)}`);
