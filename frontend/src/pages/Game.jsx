import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import GameHeader from '../components/game/GameHeader'
import StockTabs from '../components/game/StockTabs'
import PriceChart from '../components/game/PriceChart'
import StockInfoCard from '../components/game/StockInfoCard'
import BuyPressure from '../components/game/BuyPressure'
import OrderBook from '../components/game/OrderBook'
import OrderPanel from '../components/game/OrderPanel'
import RankingPanel from '../components/game/RankingPanel'
import NewsPanel from '../components/game/NewsPanel'
import { TradeHistory, PracticeProgress } from '../components/game/PracticePanels'
import { changeClass, formatChangePct, formatWon } from '../utils/format'
import './Game.css'

const EMPTY = []

// 게임 화면 (v0.3): 대결 모드와 연습 모드가 같은 틀을 쓰고, 모드별로 패널만 바꾼다
function Game({ gameState, connectionStatus, rejoinStatus, placeOrder, leaveGame }) {
  const navigate = useNavigate()
  const [pickedStock, setPickedStock] = useState('GANA')
  const [profiles, setProfiles] = useState({}) // GET /api/stocks (대결 모드 업종·소개)

  const game = gameState.game
  const isBattle = game?.mode !== 'practice'
  const stocks = game?.stocks ?? EMPTY

<<<<<<< HEAD
  // 대결 모드 종목 소개는 한 번만 받아 온다 (실패해도 지표는 stock:info로 표시)
  useEffect(() => {
    if (!game || !isBattle) return
    let cancelled = false
    fetch('/api/stocks')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.stocks) return
        setProfiles(Object.fromEntries(data.stocks.map((s) => [s.code, s])))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [game, isBattle])
=======
const formatTime = (seconds) => {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(safeSeconds / 60)
  const remainingSeconds = safeSeconds % 60

  return `${String(minutes).padStart(2, '0')}:${String(
    remainingSeconds,
  ).padStart(2, '0')}`
}

const formatReturn = (value) => {
  const number = Number(value)

  if (!Number.isFinite(number)) return '—'

  return `${number > 0 ? '+' : ''}${number.toFixed(2)}%`
}

function Game({ gameState }) {
  const [pickedStock, setSelectedStock] = useState('GANA')
  const [chartHasData, setChartHasData] = useState(false)
  const [quantity, setQuantity] = useState('1')
  const [isOrdering, setIsOrdering] = useState(false)
  const [orderMessage, setOrderMessage] = useState('')
  const [orderMessageType, setOrderMessageType] = useState('')
  const [isRumorOpen, setIsRumorOpen] = useState(false)
  const [rumorStock, setRumorStock] = useState('')
  const [rumorDirection, setRumorDirection] = useState('up')
  const [isUsingRumor, setIsUsingRumor] = useState(false)
  const [rumorMessage, setRumorMessage] = useState('')
  const [rumorCount, setRumorCount] = useState({ roomId: null, count: null, })

  const chartContainerRef = useRef(null)
  const chartRef = useRef(null)
  const seriesRef = useRef(null)

  const candleHistoryRef = useRef({})
  const lastCandleTimeRef = useRef({})
  const chartTimeBaseRef = useRef(null)

  const stocks = gameState?.game?.stocks?.length
    ? gameState.game.stocks
    : DEFAULT_STOCKS
>>>>>>> origin/develop

  // 고른 종목이 이번 게임에 없으면(연습 모드 STOCK_A 등) 첫 종목을 선택
  const selected = stocks.some((s) => s.code === pickedStock) ? pickedStock : stocks[0]?.code
  const selectedInfo = stocks.find((s) => s.code === selected)
  const displayName = isBattle ? selectedInfo?.name : '??? 종목'

  const price = gameState.prices?.[selected]
  const basePrice = gameState.basePrices?.[selected]
  const changePct = price && basePrice ? ((price - basePrice) / basePrice) * 100 : null

  const holding = gameState.portfolio?.holdings?.[selected] ?? null
  const history = gameState.candleHistory?.[selected] ?? EMPTY

<<<<<<< HEAD
  const durationSec = game?.durationSec ?? 600
  const elapsed = gameState.elapsedTime ?? 0
  const remainingTime = Math.max(0, durationSec - elapsed)
  const totalDays = Math.round(durationSec / 5)
  const day = Math.min(totalDays, Math.floor(elapsed / 5))

  // 차트 시간축: 대결은 경과 시간, 연습은 D+거래일 (실제 날짜는 숨김)
  const formatTick = useCallback(
    (t) => {
      const sec = Number(t)
      if (!isBattle) return `D+${Math.ceil(sec / 5)}`
      return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
    },
    [isBattle],
  )

  const playerCount = gameState.room?.players?.length ?? 0
  const myTrades = useMemo(
    () => (gameState.myTrades ?? EMPTY).filter((trade) => trade.stock === selected),
    [gameState.myTrades, selected],
  )

  const goHome = () => {
    leaveGame()
    navigate('/')
  }

  if (!game) {
    return (
      <main className="gm-page">
        <div className="gm-card gm-waiting">
          {rejoinStatus === 'pending' ? (
            <>
              <h1 className="gm-h2">이전 게임에 다시 연결하는 중</h1>
              <p className="gm-muted">새로고침 전의 잔고와 순위를 그대로 불러옵니다.</p>
            </>
          ) : (
            <>
              <h1 className="gm-h2">진행 중인 게임이 없어요</h1>
              <p className="gm-muted">
                {rejoinStatus === 'failed'
                  ? '이전 게임에 다시 들어갈 수 없습니다. 게임이 끝났거나 대기실에서 연결이 끊겼어요.'
                  : '시작 화면에서 방을 만들거나 입장해 주세요.'}
              </p>
              <button type="button" className="gm-home-btn" onClick={goHome}>시작 화면으로</button>
            </>
=======
  const marketFlow = gameState?.marketFlow
  const rawBuyRatio = marketFlow?.buyRatio?.[selectedStock]
  const buyRatio = Number(rawBuyRatio)
  const hasMarketFlow =
    rawBuyRatio != null && Number.isFinite(buyRatio)

  const buyPercent = hasMarketFlow
    ? Math.round(Math.min(1, Math.max(0, buyRatio)) * 100)
    : 0
  const sellPercent = 100 - buyPercent

  const rawImpactPct = marketFlow?.impactPct?.[selectedStock]
  const impactPct = Number(rawImpactPct)
  const hasImpactPct =
    rawImpactPct != null && Number.isFinite(impactPct)

  // 기준가: game:start의 가격 → 없으면 처음 받은 시세(t=0 시작가)
  const basePrice =
    selectedInfo?.price ??
    gameState?.basePrices?.[selectedStock] ??
    currentPrice
  const change = currentPrice - basePrice
  const changePct = basePrice
    ? (change / basePrice) * 100
    : 0

  const portfolio = gameState?.portfolio
  const cash = portfolio?.cash
  const holdings = portfolio?.holdings
  const selectedHolding = holdings?.[selectedStock]
  const holdingQuantity = selectedHolding?.qty ?? 0
  const avgPrice = selectedHolding?.avgPrice ?? null

  const parsedQuantity = Number(quantity)
  const validQuantity =
    Number.isInteger(parsedQuantity) && parsedQuantity > 0

  const roomId = gameState?.room?.roomId
  const latestNews = [...(gameState?.news ?? [])].reverse()
  const isBattle = gameState?.game?.mode === 'battle'
  const remainingRumorCards =
    rumorCount.roomId === roomId && rumorCount.count !== null
      ? rumorCount.count
      : gameState?.game?.rumorCards ?? 0
  const rumorStockCode =
    stocks.find((stock) => stock.code === rumorStock)?.code ??
    stocks[0]?.code

  // 순위 및 남은 시간
  const ranks = gameState?.ranks ?? []
  const playerId = gameState?.playerId
  const durationSec = gameState?.game?.durationSec ?? 600
  const elapsedTime = gameState?.elapsedTime ?? 0
  const remainingTime = Math.max(0, durationSec - elapsedTime)

  const sortedRanks = [...ranks].sort(
    (a, b) => Number(a.rank) - Number(b.rank),
  )

  const useRumorCard = () => {
    if (
      !isBattle ||
      !roomId ||
      !rumorStockCode ||
      !socket.connected ||
      isUsingRumor ||
      remainingRumorCards <= 0
    ) {
      return
    }

    setIsUsingRumor(true)
    setRumorMessage('')

    socket.timeout(5000).emit(
      'rumor:use',
      {
        roomId,
        stock: rumorStockCode,
        direction: rumorDirection,
      },
      (error, response) => {
        setIsUsingRumor(false)

        if (error) {
          setRumorMessage('서버 응답 시간이 초과되었습니다.')
          return
        }

        if (!response?.ok) {
          const messages = {
            NO_RUMOR_CARD: '사용 가능한 루머 카드가 없습니다.',
            GAME_NOT_PLAYING: '게임 진행 중에만 루머 카드를 사용할 수 있습니다.',
          }

          setRumorMessage(
            messages[response?.code] ||
            response?.message ||
            '루머 카드 사용에 실패했습니다.',
          )
          return
        }

        setRumorCount({
          roomId,
          count:
            response.rumorCardsLeft ??
            Math.max(0, remainingRumorCards - 1),
        })
        setIsRumorOpen(false)
      },
    )
  }
  const placeOrder = (side) => {
    if (!validQuantity || isOrdering || !roomId || !socket.connected) {
      return
    }

    setIsOrdering(true)
    setOrderMessage('')
    setOrderMessageType('')

    const payload = {
      roomId,
      stock: selectedStock,
      side,
      qty: parsedQuantity,
    }

    socket.timeout(5000).emit('order:place', payload, (error, response) => {
      setIsOrdering(false)

      if (error) {
        setOrderMessage(ERROR_MESSAGES.REQUEST_TIMEOUT)
        setOrderMessageType('error')
        return
      }

      if (!response?.ok) {
        const code = response?.code
        setOrderMessage(
          ERROR_MESSAGES[code] ||
          response?.message ||
          '주문 처리에 실패했습니다.',
        )
        setOrderMessageType('error')
        return
      }

      setOrderMessage(
        side === 'buy'
          ? '매수 주문이 완료되었습니다.'
          : '매도 주문이 완료되었습니다.',
      )
      setOrderMessageType('success')
    })
  }

  // 차트 생성
  useEffect(() => {
    if (!chartContainerRef.current) return

    const chart = createChart(chartContainerRef.current, {
      width: chartContainerRef.current.clientWidth,
      height: 360,
      layout: {
        background: { color: '#ffffff' },
        textColor: '#64748b',
      },
      grid: {
        vertLines: { color: '#f1f5f9' },
        horzLines: { color: '#f1f5f9' },
      },
      rightPriceScale: {
        borderColor: '#e2e8f0',
      },
      timeScale: {
        borderColor: '#e2e8f0',
        timeVisible: true,
        secondsVisible: false,
      },
    })

    chartRef.current = chart

    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({
          width: chartContainerRef.current.clientWidth,
        })
      }
    }

    window.addEventListener('resize', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      chart.remove()
      chartRef.current = null
      seriesRef.current = null
    }
  }, [])

  // 선택한 종목의 캔들 표시
  useEffect(() => {
    if (!chartRef.current || !selectedStock) return

    if (seriesRef.current) {
      chartRef.current.removeSeries(seriesRef.current)
    }

    const series = chartRef.current.addSeries(CandlestickSeries, {
      upColor: '#ef4444',
      downColor: '#2563eb',
      borderUpColor: '#ef4444',
      borderDownColor: '#2563eb',
      wickUpColor: '#ef4444',
      wickDownColor: '#2563eb',
    })

    seriesRef.current = series

    const history = candleHistoryRef.current[selectedStock] || []

    series.setData(history)
    chartRef.current.timeScale().fitContent()

    setChartHasData(history.length > 0)
  }, [selectedStock])

  // 선택한 종목을 보유 중이면 평단가를 차트에 점선으로 표시
  useEffect(() => {
    const series = seriesRef.current
    if (!series || !avgPrice || holdingQuantity <= 0) return undefined

    const line = series.createPriceLine({
      price: avgPrice,
      color: '#f59e0b',
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '평단가',
    })

    return () => {
      // 차트가 이미 지워진 경우(화면 이동)에는 건너뜀
      if (seriesRef.current === series) series.removePriceLine(line)
    }
  }, [selectedStock, avgPrice, holdingQuantity])

  // 서버에서 받은 캔들 데이터 반영
  useEffect(() => {
    const candles = gameState?.candles
    const candleElapsedTime = gameState?.candleTime

    if (
      !candles ||
      Object.keys(candles).length === 0 ||
      !Number.isFinite(candleElapsedTime)
    ) {
      return
    }

    if (chartTimeBaseRef.current === null) {
      chartTimeBaseRef.current =
        Math.floor(Date.now() / 1000) - candleElapsedTime
    }

    const chartTime = chartTimeBaseRef.current + candleElapsedTime

    Object.entries(candles).forEach(([code, candle]) => {
      if (
        !candle ||
        !Number.isFinite(candle.o) ||
        !Number.isFinite(candle.h) ||
        !Number.isFinite(candle.l) ||
        !Number.isFinite(candle.c)
      ) {
        return
      }

      const previousTime = lastCandleTimeRef.current[code]

      if (
        previousTime !== undefined &&
        candleElapsedTime < previousTime
      ) {
        return
      }

      const history = candleHistoryRef.current[code] || []

      const newCandle = {
        time: chartTime,
        open: candle.o,
        high: candle.h,
        low: candle.l,
        close: candle.c,
      }

      if (candleElapsedTime === previousTime) {
        if (history.length > 0) {
          history[history.length - 1] = newCandle
        }
      } else {
        history.push(newCandle)
      }

      candleHistoryRef.current[code] = history
      lastCandleTimeRef.current[code] = candleElapsedTime

      if (code === selectedStock && seriesRef.current) {
        seriesRef.current.update(newCandle)
        setChartHasData(history.length > 0)
      }
    })
  }, [gameState?.candleTime, selectedStock])

  return (
    <main className="game-page">
      <header className="game-header">
        <div>
          <p className="game-label">MOCK INVESTMENT BATTLE</p>
          <h1>실시간 투자 게임</h1>
        </div>

        <div
          className="game-timer"
          style={{
            textAlign: 'center',
            minWidth: '90px',
          }}
        >
          <span
            style={{
              display: 'block',
              fontSize: '12px',
              marginBottom: '4px',
            }}
          >
            남은 시간
          </span>
          <strong
            style={{
              fontSize: '24px',
              fontVariantNumeric: 'tabular-nums',
              color: remainingTime <= 60 ? '#dc2626' : 'inherit',
            }}
          >
            {formatTime(remainingTime)}
          </strong>
        </div>
      </header>

      <section
        className="ranking-section"
        style={{
          marginTop: '24px',
          padding: '24px',
          border: '1px solid #e2e8f0',
          borderRadius: '12px',
          background: '#ffffff',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '16px',
          }}
        >
          <h2 style={{ margin: 0 }}>실시간 순위</h2>
          <span style={{ color: '#64748b', fontSize: '13px' }}>
            1초마다 갱신
          </span>
        </div>

        {sortedRanks.length === 0 ? (
          <p
            style={{
              margin: 0,
              padding: '24px 0',
              color: '#94a3b8',
              textAlign: 'center',
            }}
          >
            순위 데이터 수신 대기 중
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
                whiteSpace: 'nowrap',
              }}
            >
              <thead>
                <tr
                  style={{
                    color: '#64748b',
                    fontSize: '13px',
                    borderBottom: '1px solid #e2e8f0',
                  }}
                >
                  <th style={{ padding: '12px 8px' }}>순위</th>
                  <th style={{ padding: '12px 8px' }}>플레이어</th>
                  <th style={{ padding: '12px 8px', textAlign: 'right' }}>
                    수익률
                  </th>
                </tr>
              </thead>

              <tbody>
                {sortedRanks.map((rank) => {
                  const isMe =
                    playerId != null &&
                    rank.playerId === playerId

                  const returnPct = Number(rank.returnPct)
                  const isPositive = returnPct >= 0

                  return (
                    <tr
                      key={rank.playerId}
                      style={{
                        background: isMe ? '#eff6ff' : '#ffffff',
                        borderBottom: '1px solid #f1f5f9',
                        fontWeight: isMe ? 700 : 400,
                      }}
                    >
                      <td style={{ padding: '14px 8px' }}>
                        {rank.rank}위
                      </td>

                      <td style={{ padding: '14px 8px' }}>
                        {rank.nickname}
                        {isMe && (
                          <span
                            style={{
                              marginLeft: '8px',
                              padding: '3px 7px',
                              borderRadius: '5px',
                              background: '#dbeafe',
                              color: '#1d4ed8',
                              fontSize: '12px',
                            }}
                          >
                            나
                          </span>
                        )}
                      </td>

                      <td
                        style={{
                          padding: '14px 8px',
                          textAlign: 'right',
                          color: Number.isFinite(returnPct)
                            ? isPositive
                              ? '#dc2626'
                              : '#2563eb'
                            : '#64748b',
                        }}
                      >
                        {formatReturn(rank.returnPct)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="stock-section">
        <h2>종목 선택</h2>

        <div className="stock-tabs">
          {stocks.map((stock) => {
            const price =
              gameState?.prices?.[stock.code] ?? stock.price

            return (
              <button
                key={stock.code}
                type="button"
                className={`stock-tab ${selectedStock === stock.code ? 'active' : ''
                  }`}
                onClick={() => {
                  setSelectedStock(stock.code)
                  setOrderMessage('')
                }}
              >
                <span className="stock-name">{stock.name}</span>
                <strong>{price?.toLocaleString()}원</strong>
              </button>
            )
          })}
        </div>
      </section>

      <section className="price-section">
        <div>
          <span className="price-stock-name">
            {selectedInfo?.name}
          </span>

          <h2>{currentPrice.toLocaleString()}원</h2>

          <p className={change >= 0 ? 'price-up' : 'price-down'}>
            {change > 0 ? '+' : ''}
            {change.toLocaleString()}원
            ({changePct > 0 ? '+' : ''}
            {changePct.toFixed(2)}%)
          </p>
        </div>

        <span className="price-unit">실시간 현재가</span>
      </section>
      {isBattle && (
        <section className="rn-panel">
          <div className="rn-news-heading">
            <div>
              <p className="rn-eyebrow">LIVE NEWS</p>
              <h2>실시간 뉴스</h2>
            </div>

            <button
              type="button"
              className="rn-open-button"
              disabled={remainingRumorCards <= 0}
              onClick={() => {
                setRumorMessage('')
                setIsRumorOpen(true)
              }}
            >
              루머 카드 {remainingRumorCards}장
            </button>
          </div>

          {latestNews.length > 0 ? (
            <ul className="rn-news-list">
              {latestNews.map((item) => {
                const stockName =
                  stocks.find((stock) => stock.code === item.stock)?.name ||
                  item.stock

                return (
                  <li className="rn-news-item" key={item.newsId}>
                    <div className="rn-news-meta">
                      <span>{formatTime(item.t)}</span>
                      <span>{stockName}</span>
                      <span className="rn-news-tag">속보</span>
                    </div>
                    <strong>{item.headline}</strong>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="rn-news-empty">
              새로운 뉴스가 도착하면 여기에 표시됩니다.
            </p>
          )}

          {isRumorOpen && (
            <div className="rn-backdrop">
              <section
                className="rn-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="rn-dialog-title"
              >
                <div className="rn-dialog-heading">
                  <div>
                    <p className="rn-eyebrow">RUMOR CARD</p>
                    <h2 id="rn-dialog-title">루머 카드 사용</h2>
                  </div>

                  <button
                    type="button"
                    className="rn-close-button"
                    aria-label="루머 카드 창 닫기"
                    onClick={() => setIsRumorOpen(false)}
                  >
                    ×
                  </button>
                </div>

                <label className="rn-label" htmlFor="rn-stock">
                  종목 선택
                </label>
                <select
                  id="rn-stock"
                  className="rn-stock-select"
                  value={rumorStockCode ?? ''}
                  onChange={(event) => setRumorStock(event.target.value)}
                >
                  {stocks.map((stock) => (
                    <option key={stock.code} value={stock.code}>
                      {stock.name} ({stock.code})
                    </option>
                  ))}
                </select>

                <span className="rn-label">뉴스 방향</span>
                <div className="rn-directions">
                  <button
                    type="button"
                    className={`rn-direction rn-good ${rumorDirection === 'up' ? 'selected' : ''
                      }`}
                    aria-pressed={rumorDirection === 'up'}
                    onClick={() => setRumorDirection('up')}
                  >
                    ▲ 호재
                  </button>
                  <button
                    type="button"
                    className={`rn-direction rn-bad ${rumorDirection === 'down' ? 'selected' : ''
                      }`}
                    aria-pressed={rumorDirection === 'down'}
                    onClick={() => setRumorDirection('down')}
                  >
                    ▼ 악재
                  </button>
                </div>

                {rumorMessage && (
                  <p className="rn-error" role="alert">
                    {rumorMessage}
                  </p>
                )}

                <div className="rn-dialog-actions">
                  <button
                    type="button"
                    className="rn-send-button"
                    disabled={isUsingRumor || remainingRumorCards <= 0}
                    onClick={useRumorCard}
                  >
                    {isUsingRumor ? '전송 중...' : '속보 보내기'}
                  </button>
                </div>
              </section>
            </div>
          )}
        </section>
      )}

      {gameState?.game?.mode === 'battle' && (
        <section className="market-flow-section">
          <div className="market-flow-heading">
            <div>
              <p className="market-flow-eyebrow">MARKET FLOW</p>
              <h2>플레이어 시장 영향</h2>
            </div>
            <span className="market-flow-window">
              최근 {marketFlow?.windowSec ?? 10}초
            </span>
          </div>

          {hasMarketFlow ? (
            <>
              <div className="market-flow-summary">
                <span className="market-flow-buy-label">
                  매수 <strong>{buyPercent}%</strong>
                </span>
                <span className="market-flow-sell-label">
                  매도 <strong>{sellPercent}%</strong>
                </span>
              </div>

              <div
                className="market-flow-bar"
                role="img"
                aria-label={`매수 ${buyPercent}%, 매도 ${sellPercent}%`}
              >
                <span
                  className="market-flow-buy-bar"
                  style={{ width: `${buyPercent}%` }}
                />
                <span
                  className="market-flow-sell-bar"
                  style={{ width: `${sellPercent}%` }}
                />
              </div>

              <div className="market-flow-impact">
                <span>{selectedInfo?.name} 가격 반영</span>
                <strong
                  className={
                    !hasImpactPct
                      ? ''
                      : impactPct > 0
                        ? 'impact-up'
                        : impactPct < 0
                          ? 'impact-down'
                          : ''
                  }
                >
                  {hasImpactPct
                    ? `${impactPct > 0 ? '+' : ''}${impactPct.toFixed(1)}%`
                    : '대기 중'}
                </strong>
              </div>
            </>
          ) : (
            <p className="market-flow-empty">
              시장 영향 정보를 기다리는 중입니다.
            </p>
          )}
        </section>
      )}

      <section className="chart-section">
        <div className="section-heading">
          <h2>주가 차트</h2>
          <span>5초 단위 캔들</span>
        </div>

        <div
          style={{
            position: 'relative',
            width: '100%',
          }}
        >
          <div
            className="chart-container"
            ref={chartContainerRef}
          />

          {!chartHasData && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#94a3b8',
                fontSize: '14px',
                pointerEvents: 'none',
              }}
            >
              캔들 데이터 수신 대기 중
            </div>
>>>>>>> origin/develop
          )}
        </div>
      </main>
    )
  }

  const canOrder = connectionStatus === 'connected' || connectionStatus === 'mock'

  return (
    <main className="gm-page">
      <div className="gm-wrap">
        <GameHeader
          isBattle={isBattle}
          roomId={gameState.room?.roomId}
          playerCount={playerCount}
          remainingTime={remainingTime}
          totalAsset={gameState.portfolio?.totalAsset}
          returnPct={gameState.portfolio?.returnPct}
          connectionStatus={rejoinStatus === 'pending' ? 'reconnecting' : connectionStatus}
          progress={isBattle ? null : `거래일 ${day} / ${totalDays}`}
        />

        {isBattle && (
          <StockTabs
            stocks={stocks}
            prices={gameState.prices}
            basePrices={gameState.basePrices}
            selected={selected}
            onSelect={setPickedStock}
          />
        )}

        <div className="gm-grid">
          <div className="gm-main">
            <section aria-label="차트" className="gm-card gm-chart-card">
              <div className="gm-chart-head">
                <h1 className="gm-stock-title">{displayName}</h1>
                <span className="gm-stock-price">{formatWon(price)}</span>
                <span className={`gm-stock-change ${changeClass(changePct)}`}>
                  {formatChangePct(changePct)}
                  {!isBattle && <span className="gm-muted gm-small"> 시작가 대비</span>}
                </span>
                <div className="gm-legend">
                  <span><i className="ma5" />MA5</span>
                  <span><i className="ma20" />MA20</span>
                  <span><i className="avg" />내 평단</span>
                  <span>{isBattle ? '5초 캔들' : '캔들 1개 = 실제 하루'}</span>
                </div>
              </div>
              <PriceChart history={history} avgPrice={holding?.avgPrice ?? null} formatTick={formatTick} />
            </section>

            <div className="gm-two">
              <StockInfoCard
                isBattle={isBattle}
                name={selectedInfo?.name}
                info={gameState.stockInfo?.[selected] ?? null}
                profile={profiles[selected]}
                price={price}
              />
              {isBattle ? (
                <BuyPressure name={selectedInfo?.name} flow={gameState.marketFlow} stock={selected} playerCount={playerCount} />
              ) : (
                <TradeHistory trades={myTrades} />
              )}
            </div>
          </div>

          <div className="gm-col">
            <OrderBook book={gameState.orderBooks?.[selected] ?? null} price={price} changePct={changePct} isBattle={isBattle} />
            {isBattle && (
              <OrderPanel
                key={selected}
                stockName={displayName}
                stockCode={selected}
                holding={holding}
                price={price}
                book={gameState.orderBooks?.[selected]}
                canOrder={canOrder}
                onOrder={placeOrder}
                note="현재가가 아니라 매도 1호가부터 차례로 체결됩니다."
              />
            )}
          </div>

          <div className="gm-col">
            {isBattle ? (
              <>
                <RankingPanel ranks={gameState.ranks ?? EMPTY} playerId={gameState.playerId} />
                <NewsPanel news={gameState.news ?? EMPTY} elapsedTime={elapsed} rumorCards={game.rumorCards ?? 0} />
              </>
            ) : (
              <>
                <OrderPanel
                  key={selected}
                  stockName={displayName}
                  stockCode={selected}
                  holding={holding}
                  price={price}
                  book={gameState.orderBooks?.[selected]}
                  canOrder={canOrder}
                  onOrder={placeOrder}
                  note="혼자 하는 블라인드 모드라 순위·루머·매수 압력 게이지는 없습니다."
                />
                <PracticeProgress day={day} totalDays={totalDays} />
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}

export default Game
