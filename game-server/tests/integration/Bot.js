// 통합 테스트용 봇: 실제 화면처럼 Socket.IO로 접속해 요청을 보내고 받은 알림을 모아 둔다
const { io: connectClient } = require('socket.io-client');

class Bot {
  constructor(url, nickname) {
    this.url = url;
    this.nickname = nickname;
    this.events = []; // { event, data } 받은 순서대로
    this.socket = null;
    this.roomId = null;
    this.playerId = null;
    this.token = null;
  }

  async connect() {
    this.socket = connectClient(this.url, { transports: ['websocket'], reconnection: false, forceNew: true });
    this.socket.onAny((event, data) => this.events.push({ event, data }));
    await new Promise((resolve, reject) => {
      this.socket.once('connect', resolve);
      this.socket.once('connect_error', reject);
    });
    return this;
  }

  request(event, payload = {}) {
    return new Promise((resolve, reject) => {
      this.socket.timeout(3000).emit(event, payload, (err, res) => (err ? reject(new Error(`${event} timeout`)) : resolve(res)));
    });
  }

  async create(mode) {
    const res = await this.request('room:create', { nickname: this.nickname, mode });
    Object.assign(this, { roomId: res.roomId, playerId: res.playerId, token: res.token });
    return res;
  }

  async join(roomId) {
    const res = await this.request('room:join', { roomId, nickname: this.nickname });
    Object.assign(this, { roomId, playerId: res.playerId, token: res.token });
    return res;
  }

  start() { return this.request('room:start', { roomId: this.roomId }); }

  order(stock, side, qty) { return this.request('order:place', { roomId: this.roomId, stock, side, qty }); }

  rumor(stock, direction) { return this.request('rumor:use', { roomId: this.roomId, stock, direction }); }

  // 같은 참가자로 새 소켓 재접속 (새로고침 흉내)
  async reconnect() {
    this.socket.disconnect();
    await this.connect();
    return this.request('room:rejoin', { roomId: this.roomId, playerId: this.playerId, token: this.token });
  }

  received(event) {
    return this.events.filter((e) => e.event === event).map((e) => e.data);
  }

  // 조건에 맞는 알림이 올 때까지 기다린다 (이미 받았으면 바로)
  waitFor(event, match = () => true, timeoutMs = 5000) {
    const found = this.received(event).find(match);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.socket.off(event, handler);
        reject(new Error(`${this.nickname}: ${event} not received`));
      }, timeoutMs);
      const handler = (data) => {
        if (!match(data)) return;
        clearTimeout(timer);
        this.socket.off(event, handler);
        resolve(data);
      };
      this.socket.on(event, handler);
    });
  }

  close() { this.socket?.disconnect(); }
}

module.exports = { Bot };
