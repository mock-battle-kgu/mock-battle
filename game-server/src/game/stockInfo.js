// 화면에 보낼 종목 지표 (stock:info, game:resume 공통, protocol.md stock:info)
// 연습 모드는 종목을 숨기므로 업종(sector) 등 종목을 짐작할 수 있는 정보는 빼고 지표만 보낸다.
// 실제 종목·업종은 게임이 끝난 뒤 game:end의 reveal에서 공개한다.
const PRACTICE_INFO_KEYS = ['eps', 'bps', 'sectorPer'];

function visibleStockInfo(mode, fundamentals) {
  if (!fundamentals) return null;
  if (mode !== 'practice') return fundamentals;
  return Object.fromEntries(
    Object.entries(fundamentals).map(([code, info]) => [
      code,
      Object.fromEntries(
        PRACTICE_INFO_KEYS.filter((key) => info?.[key] !== undefined).map((key) => [key, info[key]]),
      ),
    ]),
  );
}

module.exports = { visibleStockInfo, PRACTICE_INFO_KEYS };
