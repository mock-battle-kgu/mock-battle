// 통합 테스트용 가짜 시세 엔진 (RabbitMQ 없이 같은 프로세스에서 동작)
// MarketClient와 같은 모양(onTick·onNews·publishControl·publishFlow)이라 createGameServer에 그대로 넣는다.
// - market.control start를 받으면 t=0(지표 포함)부터 tickMs마다 market.tick을 보내고 durationSec에서 멈춤
// - market.flow를 받으면 기록해 두고, 최근 순매수량만큼 다음 가격을 올리거나 내린다 (시장 영향의 간이 버전)
const BASE = { GANA: 46000, DARA: 19000, MABA: 33000, SAAH: 71000, JACHA: 12500, KATA: 27000, STOCK_A: 10000 };

class FakeMarket {
  constructor({ tickMs = 20 } = {}) {
    this.tickMs = tickMs;
    this.handlers = { tick: [], news: [] };
    this.controls = []; // 받은 market.control
    this.flows = []; // 받은 market.flow
    this.rooms = new Map(); // roomId → { timer, t, prices, durationSec }
  }

  onTick(handler) { this.handlers.tick.push(handler); }

  onNews(handler) { this.handlers.news.push(handler); }

  publishControl(message) {
    this.controls.push(message);
    if (message.type === 'start') this.start(message);
    if (message.type === 'stop') this.stop(message.roomId);
  }

  publishFlow(message) {
    this.flows.push(message);
    const room = this.rooms.get(message.roomId);
    if (!room) return;
    for (const [code, qty] of Object.entries(message.netQty)) {
      room.impactPct[code] = Math.max(-5, Math.min(5, (room.impactPct[code] ?? 0) + qty * 0.05));
    }
  }

  // 진짜 뉴스 한 건 (시세 엔진의 market.news 흉내)
  news(roomId, stock, headline) {
    this.handlers.news.forEach((h) => h({ roomId, t: this.rooms.get(roomId)?.t ?? 0, stock, headline, effectPct: 3 }));
  }

  start({ roomId, mode, durationSec, stocks }) {
    const codes = mode === 'battle' ? stocks : ['STOCK_A'];
    const room = { t: 0, durationSec, prices: Object.fromEntries(codes.map((c) => [c, BASE[c] ?? 10000])), impactPct: {} };
    this.rooms.set(roomId, room);
    const fundamentals = Object.fromEntries(codes.map((c) => [c, { sector: '반도체', eps: 4000, bps: 30000, sectorPer: 12 }]));
    this.emitTick(roomId, room, { fundamentals });
    room.timer = setInterval(() => {
      room.t += 1;
      for (const code of codes) {
        // 시장 영향만큼 가격이 움직인다 (순매수가 몰리면 오름)
        room.prices[code] = Math.round((room.prices[code] * (1 + (room.impactPct[code] ?? 0) / 100)) / 10) * 10;
      }
      this.emitTick(roomId, room);
      if (room.t >= durationSec) this.stop(roomId);
    }, this.tickMs);
  }

  emitTick(roomId, room, extra = {}) {
    const codes = Object.keys(room.prices);
    const tick = {
      roomId,
      t: room.t,
      prices: { ...room.prices },
      impactPct: Object.fromEntries(codes.map((c) => [c, room.impactPct[c] ?? 0])),
      volumes: Object.fromEntries(codes.map((c) => [c, 100])),
      ...extra,
    };
    this.handlers.tick.forEach((h) => h(tick));
  }

  stop(roomId) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    clearInterval(room.timer);
    this.rooms.delete(roomId);
  }

  close() {
    for (const roomId of [...this.rooms.keys()]) this.stop(roomId);
  }
}

module.exports = { FakeMarket };
