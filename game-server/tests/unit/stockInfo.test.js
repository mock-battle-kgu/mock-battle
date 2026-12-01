// 종목 지표 공개 범위 (stock:info, game:resume 공통 필터)
const { visibleStockInfo } = require('../../src/game/stockInfo');

const practice = { STOCK_A: { sector: '반도체', name: '가나전자', eps: 610, bps: 6890, sectorPer: 11 } };
const battle = { GANA: { sector: '반도체', eps: 4120, bps: 30000, sectorPer: 13 } };

test('연습 모드는 EPS·BPS·업종 평균 PER만 남기고 업종 등은 뺀다', () => {
  expect(visibleStockInfo('practice', practice)).toEqual({ STOCK_A: { eps: 610, bps: 6890, sectorPer: 11 } });
});

test('원본은 바꾸지 않는다', () => {
  visibleStockInfo('practice', practice);
  expect(practice.STOCK_A.sector).toBe('반도체');
});

test('여러 번 걸러도 결과가 같다', () => {
  const once = visibleStockInfo('practice', practice);
  expect(visibleStockInfo('practice', once)).toEqual(once);
});

test('대결 모드는 그대로 보낸다', () => {
  expect(visibleStockInfo('battle', battle)).toBe(battle);
});

test('지표가 없으면 null', () => {
  expect(visibleStockInfo('practice', null)).toBeNull();
  expect(visibleStockInfo('battle', undefined)).toBeNull();
});
