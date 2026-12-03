// 루머 카드 규칙 (protocol.md rumor:use, v1.0)
const { RumorDeck, FALLBACK_TEMPLATES } = require('../../src/game/RumorDeck');

const templates = { up: ['{name}, 호재 A', '{name}, 호재 B'], down: ['{name}, 악재 A'] };
const deck = (options = {}) => new RumorDeck({ cardsPerPlayer: 2, cooldownSec: 10, templates, random: () => 0, ...options });
const use = (d, playerId, stock, t, direction = 'up') => d.use({ playerId, stock, stockName: '가나전자', direction, t });

test('카드를 쓰면 종목 이름을 넣은 문장과 남은 장 수를 돌려준다', () => {
  const d = deck();
  expect(use(d, 'p1', 'GANA', 5)).toEqual({ headline: '가나전자, 호재 A', left: 1 });
  expect(d.used('p1')).toBe(1);
  expect(d.left('p2')).toBe(2);
});

test('2장을 다 쓰면 NO_RUMOR_CARD', () => {
  const d = deck();
  use(d, 'p1', 'GANA', 0);
  use(d, 'p1', 'DARA', 1);
  expect(() => use(d, 'p1', 'MABA', 2)).toThrow(expect.objectContaining({ code: 'NO_RUMOR_CARD' }));
  expect(d.left('p1')).toBe(0);
});

test('같은 종목은 10초 안에 누가 쓰든 RUMOR_COOLDOWN, 카드는 줄지 않는다', () => {
  const d = deck();
  use(d, 'p1', 'GANA', 100);
  expect(() => use(d, 'p2', 'GANA', 109)).toThrow(expect.objectContaining({ code: 'RUMOR_COOLDOWN' }));
  expect(d.left('p2')).toBe(2);
  expect(() => use(d, 'p2', 'DARA', 109)).not.toThrow(); // 다른 종목은 바로 가능
  expect(() => use(d, 'p2', 'GANA', 110)).not.toThrow(); // 10초가 지나면 가능
});

test('direction이 up·down이 아니면 INVALID_DIRECTION, 카드는 줄지 않는다', () => {
  const d = deck();
  expect(() => use(d, 'p1', 'GANA', 0, 'sideways')).toThrow(expect.objectContaining({ code: 'INVALID_DIRECTION' }));
  expect(d.left('p1')).toBe(2);
});

test('한 판에 같은 문장은 다 쓸 때까지 다시 고르지 않는다', () => {
  const d = deck({ cardsPerPlayer: 9 });
  const first = use(d, 'p1', 'GANA', 0).headline;
  const second = use(d, 'p1', 'DARA', 0).headline;
  expect(new Set([first, second]).size).toBe(2);
  // 다 쓰면 처음부터 다시 고른다
  expect(templates.up.map((s) => s.replace('{name}', '가나전자'))).toContain(use(d, 'p1', 'MABA', 0).headline);
});

test('문장이 없으면 예비 문장을 쓴다', () => {
  const d = new RumorDeck({ cardsPerPlayer: 2, templates: null, random: () => 0 });
  expect(use(d, 'p1', 'GANA', 0, 'down').headline).toBe(FALLBACK_TEMPLATES.down[0].replace('{name}', '가나전자'));
});

test('up·down 문장 목록이 비어 있으면 만들 수 없다', () => {
  expect(() => new RumorDeck({ cardsPerPlayer: 2, templates: { up: ['{name}'], down: [] } })).toThrow();
});
