// 명예의 전당 조회 (docs/protocol.md GET /api/hall-of-fame)
// 응답: [{ nickname, returnPct, playedAt }] — 대결 모드 수익률 높은 순
const isMock = import.meta.env.VITE_MOCK === 'true'

// Mock 모드(서버 없이 화면 개발)에서 쓰는 예시 기록
const MOCK_RECORDS = [
  { nickname: '단타의신', returnPct: 31.8, playedAt: '2026-11-20T05:05:00.000Z' },
  { nickname: '존버왕', returnPct: 24.25, playedAt: '2026-11-21T09:40:00.000Z' },
  { nickname: '루머장인', returnPct: 18.6, playedAt: '2026-11-22T11:12:00.000Z' },
  { nickname: '가나러버', returnPct: 12.4, playedAt: '2026-11-25T02:30:00.000Z' },
  { nickname: '호가사냥꾼', returnPct: 9.07, playedAt: '2026-11-26T07:55:00.000Z' },
  { nickname: '불개미', returnPct: 6.5, playedAt: '2026-11-27T13:20:00.000Z' },
  { nickname: '눌림목', returnPct: 3.1, playedAt: '2026-11-28T04:10:00.000Z' },
  { nickname: '익절은과학', returnPct: 1.02, playedAt: '2026-11-29T08:45:00.000Z' },
  { nickname: '물타기', returnPct: -0.8, playedAt: '2026-11-30T10:00:00.000Z' },
  { nickname: '손절못함', returnPct: -4.35, playedAt: '2026-12-01T03:25:00.000Z' },
]

export class HallOfFameError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

export async function fetchHallOfFame({ limit = 10, signal } = {}) {
  if (isMock) return MOCK_RECORDS.slice(0, limit)

  let response
  try {
    response = await fetch(`/api/hall-of-fame?limit=${limit}`, { signal })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new HallOfFameError('NETWORK_ERROR', '서버에 연결할 수 없습니다.')
  }

  const body = await response.json().catch(() => null)
  // API 서버가 꺼져 있으면 nginx·개발 서버가 본문 없는 502·503·504를 돌려준다
  if (!response.ok && !body && response.status >= 500) {
    throw new HallOfFameError('NETWORK_ERROR', '서버에 연결할 수 없습니다.')
  }
  if (!response.ok) {
    throw new HallOfFameError(body?.code ?? 'INTERNAL_ERROR', body?.message ?? '기록을 불러오지 못했습니다.')
  }
  if (!Array.isArray(body)) throw new HallOfFameError('INTERNAL_ERROR', '응답 형식이 올바르지 않습니다.')
  return body
}
