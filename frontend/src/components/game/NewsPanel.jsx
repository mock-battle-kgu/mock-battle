import { useState } from 'react'
import { formatTime } from '../../utils/format'

const RUMOR_ERRORS = {
  NO_RUMOR_CARD: '사용 가능한 루머 카드가 없습니다.',
  GAME_NOT_PLAYING: '게임 진행 중에만 루머 카드를 사용할 수 있습니다.',
  RUMOR_COOLDOWN: '이 종목에는 방금 루머가 나왔어요. 10초 뒤에 다시 시도하세요.',
  INVALID_STOCK: '이 게임에 없는 종목입니다.',
  INVALID_DIRECTION: '호재 또는 악재를 골라 주세요.',
  SERVER_DISCONNECTED: '서버에 연결되어 있지 않습니다.',
  TIMEOUT: '서버 응답 시간이 초과되었습니다.',
}

// 뉴스 피드 + 루머 카드 사용 창 (대결 모드만)
// 진짜 뉴스와 루머가 같은 모양으로 보인다
function NewsPanel({ news, elapsedTime, stocks, rumorCards, sendRumor }) {
  const latest = [...news].reverse().slice(0, 5)
  const [isOpen, setIsOpen] = useState(false)
  const [stock, setStock] = useState('')
  const [direction, setDirection] = useState('up')
  const [isSending, setIsSending] = useState(false)
  const [message, setMessage] = useState('')

  const stockCode = stocks.find((s) => s.code === stock)?.code ?? stocks[0]?.code
  const nameOf = (code) => stocks.find((s) => s.code === code)?.name ?? code

  const submit = async () => {
    if (isSending || rumorCards <= 0 || !stockCode) return
    setIsSending(true)
    setMessage('')
    const response = await sendRumor({ stock: stockCode, direction })
    setIsSending(false)
    if (!response?.ok) {
      setMessage(RUMOR_ERRORS[response?.code] || response?.message || '루머 카드 사용에 실패했습니다.')
      return
    }
    setIsOpen(false)
  }

  return (
    <section aria-label="뉴스 피드" className="gm-card gm-panel">
      <div className="gm-row">
        <h2 className="gm-h2">뉴스 피드</h2>
        <span className="gm-hint-badge">진짜일까?</span>
      </div>
      {latest.length === 0 ? (
        <p className="gm-empty">아직 속보가 없어요</p>
      ) : (
        latest.map((item, index) => (
          <article key={item.newsId} className={`gm-news ${index === 0 ? 'hot' : ''}`}>
            <div className="gm-news-meta">
              <span className="gm-news-tag">속보</span>
              <span className="gm-muted gm-small">{nameOf(item.stock)}</span>
              <span className="gm-muted gm-small">
                {elapsedTime - item.t < 10 ? '방금' : `${formatTime(elapsedTime - item.t)} 전`}
              </span>
            </div>
            <span>{item.headline}</span>
          </article>
        ))
      )}
      <button
        type="button"
        className="gm-rumor"
        disabled={rumorCards <= 0}
        onClick={() => {
          setMessage('')
          setIsOpen(true)
        }}
      >
        루머 카드 사용 · {rumorCards}장 남음
      </button>

      {isOpen && (
        <div className="gm-backdrop" onClick={() => setIsOpen(false)}>
          <div
            className="gm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="gm-rumor-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="gm-row">
              <h2 id="gm-rumor-title" className="gm-h2">루머 카드 사용</h2>
              <button type="button" className="gm-close" aria-label="닫기" onClick={() => setIsOpen(false)}>×</button>
            </div>
            <p className="gm-note">서버가 준비된 문장으로 속보를 만들어 모두에게 보냅니다.</p>

            <label className="gm-label" htmlFor="gm-rumor-stock">종목</label>
            <select
              id="gm-rumor-stock"
              className="gm-select"
              value={stockCode ?? ''}
              onChange={(event) => setStock(event.target.value)}
            >
              {stocks.map((s) => (
                <option key={s.code} value={s.code}>{s.name}</option>
              ))}
            </select>

            <span className="gm-label">방향</span>
            <div className="gm-seg">
              <button
                type="button"
                className={`gm-seg-btn up ${direction === 'up' ? 'on' : ''}`}
                aria-pressed={direction === 'up'}
                onClick={() => setDirection('up')}
              >
                ▲ 호재
              </button>
              <button
                type="button"
                className={`gm-seg-btn down ${direction === 'down' ? 'on' : ''}`}
                aria-pressed={direction === 'down'}
                onClick={() => setDirection('down')}
              >
                ▼ 악재
              </button>
            </div>

            {message && <p className="gm-error" role="alert">{message}</p>}

            <button type="button" className="gm-send" disabled={isSending || rumorCards <= 0} onClick={submit}>
              {isSending ? '전송 중...' : '속보 보내기'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

export default NewsPanel
