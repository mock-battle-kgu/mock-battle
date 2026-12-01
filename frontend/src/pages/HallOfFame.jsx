import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchHallOfFame } from '../api/hallOfFame'
import './HallOfFame.css'

const ERROR_MESSAGES = {
  DB_UNAVAILABLE: '기록 저장소에 잠시 연결할 수 없어요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해 주세요.',
}

const MEDALS = ['🥇', '🥈', '🥉']

const formatPct = (value) => `${value > 0 ? '+' : ''}${value.toFixed(2)}%`

const pctClass = (value) => (value > 0 ? 'up' : value < 0 ? 'down' : 'flat')

// 2026-11-20T05:05:00Z → 2026.11.20 14:05 (보는 사람의 시간대)
const formatPlayedAt = (value) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function HallOfFame() {
  const navigate = useNavigate()
  const [records, setRecords] = useState([])
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [errorMessage, setErrorMessage] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  const reload = useCallback(() => {
    setStatus('loading')
    setReloadKey((key) => key + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    fetchHallOfFame({ limit: 10, signal: controller.signal })
      .then((data) => {
        setRecords(data)
        setStatus('ready')
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setErrorMessage(ERROR_MESSAGES[error.code] || error.message || '기록을 불러오지 못했어요.')
        setStatus('error')
      })
    return () => controller.abort()
  }, [reloadKey])

  const podium = records.slice(0, 3)
  const rest = records.slice(3)

  return (
    <main className="hof">
      <section className="hof-container">
        <header className="hof-header">
          <p className="hof-label">HALL OF FAME</p>
          <h1>명예의 전당</h1>
          <p className="hof-description">대결 모드에서 가장 높은 수익률을 낸 기록 TOP 10</p>
        </header>

        {status === 'loading' && (
          <ol className="hof-list" aria-busy="true" aria-label="불러오는 중">
            {Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="hof-row hof-skeleton" />
            ))}
          </ol>
        )}

        {status === 'error' && (
          <div className="hof-message" role="alert">
            <p>{errorMessage}</p>
            <button type="button" className="hof-retry" onClick={reload}>
              다시 불러오기
            </button>
          </div>
        )}

        {status === 'ready' && records.length === 0 && (
          <div className="hof-message">
            <p className="hof-empty-title">아직 기록이 없어요</p>
            <p>첫 대결의 주인공이 되어 보세요.</p>
          </div>
        )}

        {status === 'ready' && records.length > 0 && (
          <>
            <ol className="hof-podium" aria-label="1~3위">
              {podium.map((record, index) => (
                <li key={`${record.nickname}-${record.playedAt}`} className={`hof-podium-item rank-${index + 1}`}>
                  <span className="hof-medal" aria-label={`${index + 1}위`}>{MEDALS[index]}</span>
                  <strong className="hof-nickname">{record.nickname}</strong>
                  <span className={`hof-pct ${pctClass(record.returnPct)}`}>{formatPct(record.returnPct)}</span>
                  <span className="hof-date">{formatPlayedAt(record.playedAt)}</span>
                </li>
              ))}
            </ol>

            {rest.length > 0 && (
              <ol className="hof-list" start={4} aria-label="4위 이하">
                {rest.map((record, index) => (
                  <li key={`${record.nickname}-${record.playedAt}`} className="hof-row">
                    <span className="hof-rank">{index + 4}</span>
                    <span className="hof-nickname">{record.nickname}</span>
                    <span className="hof-date">{formatPlayedAt(record.playedAt)}</span>
                    <span className={`hof-pct ${pctClass(record.returnPct)}`}>{formatPct(record.returnPct)}</span>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}

        <div className="hof-actions">
          <button type="button" className="hof-home" onClick={() => navigate('/')}>
            홈으로
          </button>
          {status === 'ready' && (
            <button type="button" className="hof-refresh" onClick={reload}>
              새로고침
            </button>
          )}
        </div>
      </section>
    </main>
  )
}

export default HallOfFame
