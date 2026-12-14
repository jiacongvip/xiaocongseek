// @ts-nocheck
import { useEffect, useState } from 'react'

type PluginId = 'dy_hot' | 'dy_index' | 'dy'

interface SearchPluginStatus {
  pluginId: PluginId | 'xhs'
  name: string
  platformLabel: string
  status: 'ready' | 'missing_cookie' | 'cookie_expired' | 'captcha_required' | 'env_missing' | 'error'
  ready: boolean
  statusLabel: string
  detail: string
  actionHint: string
  cookieSource: string
  cookieCount?: number
  supportsManualCookie: boolean
}

interface QrSessionSnapshot {
  sessionId: string
  pluginId: PluginId
  name: string
  platformLabel: string
  appName: string
  status: 'starting' | 'waiting_scan' | 'succeeded' | 'failed' | 'cancelled'
  qrDataUrl?: string
  message: string
  error?: string
  plugins?: SearchPluginStatus[]
}

const ROLE_TAG: Record<PluginId, string> = {
  dy_hot: '热点话题 / 飙升词',
  dy_index: '行业趋势 / 关联词',
  dy: '关键词热门视频',
}

export function DouyinHotDataSourcesPanel({
  spaceId,
  primaryClassName,
  ghostClassName,
  triggerQr,
}: {
  spaceId: string
  primaryClassName?: string
  ghostClassName?: string
  triggerQr?: { pluginId: PluginId; seq: number } | null
}) {
  const [plugins, setPlugins] = useState<SearchPluginStatus[]>([])
  const [loading, setLoading] = useState(false)
  const [authorizingId, setAuthorizingId] = useState('')
  const [cookieEditId, setCookieEditId] = useState('')
  const [cookieDraft, setCookieDraft] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [qrSession, setQrSession] = useState<QrSessionSnapshot | null>(null)

  const loadStatuses = async () => {
    setLoading(true)
    try {
      const res = await fetch('/digital-human-studio/quick-build/search-plugins/status', { cache: 'no-store' })
      const data = await res.json().catch(() => ({}))
      if (Array.isArray(data?.plugins)) {
        setPlugins(data.plugins.filter((p: SearchPluginStatus) => p.pluginId === 'dy_hot'))
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadStatuses()
  }, [spaceId])

  useEffect(() => {
    if (!triggerQr?.pluginId) return
    const el = document.getElementById('douyin-hot-data-sources-panel')
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    void startQr(triggerQr.pluginId)
  }, [triggerQr?.seq])

  useEffect(() => {
    if (!qrSession || (qrSession.status !== 'starting' && qrSession.status !== 'waiting_scan')) return
    let cancelled = false
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/digital-human-studio/quick-build/search-plugins/qr-status?sessionId=${encodeURIComponent(qrSession.sessionId)}`,
          { cache: 'no-store' },
        )
        const data = await res.json().catch(() => ({}))
        if (cancelled) return
        if (!res.ok || !data?.session) return
        const snap = data.session as QrSessionSnapshot
        if (Array.isArray(snap.plugins)) {
          setPlugins(snap.plugins.filter((p: SearchPluginStatus) => p.pluginId === 'dy_hot'))
        }
        if (snap.status === 'succeeded') {
          setQrSession(null)
          setAuthorizingId('')
          setError('')
          setNotice(snap.message || `「${snap.platformLabel}」扫码授权成功，凭据已入库！`)
          void loadStatuses()
        } else if (snap.status === 'failed' || snap.status === 'cancelled') {
          setQrSession(null)
          setAuthorizingId('')
          if (snap.status === 'failed') {
            setError(snap.error || snap.message || '扫码授权失败，请重试或改用填 Cookie')
          } else {
            setNotice('已取消扫码授权')
          }
          void loadStatuses()
        } else {
          setQrSession(snap)
        }
      } catch {
        /* ignore transient poll error */
      }
    }, 1000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [qrSession?.sessionId, qrSession?.status])

  const startQr = async (pluginId: PluginId) => {
    setError('')
    setNotice('')
    setAuthorizingId(pluginId)
    try {
      const res = await fetch('/digital-human-studio/quick-build/search-plugins/qr-start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pluginId,
          spaceId: spaceId || 'default',
          keyword: '短视频',
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.session) {
        setError(data?.error || '启动扫码授权失败，请重试')
        setAuthorizingId('')
        return
      }
      setQrSession(data.session)
    } catch (e: any) {
      setError(e?.message || '启动扫码授权异常')
      setAuthorizingId('')
    }
  }

  const cancelQr = async () => {
    if (!qrSession) return
    const sid = qrSession.sessionId
    setQrSession(null)
    setAuthorizingId('')
    try {
      await fetch('/digital-human-studio/quick-build/search-plugins/qr-cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sid }),
      })
    } catch { /* ignore */ }
  }

  const saveCookie = async (pluginId: PluginId) => {
    if (!cookieDraft.trim()) return
    setError('')
    setNotice('')
    setAuthorizingId(pluginId)
    try {
      const res = await fetch('/digital-human-studio/quick-build/search-plugins/authorize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pluginId,
          spaceId: spaceId || 'default',
          mode: 'cookie',
          cookieText: cookieDraft.trim(),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (Array.isArray(data?.plugins)) {
        setPlugins(data.plugins.filter((p: SearchPluginStatus) => p.pluginId === 'dy_hot'))
      }
      if (!res.ok || !data?.success) {
        setError(data?.error || '写入 Cookie 失败')
      } else {
        setCookieEditId('')
        setCookieDraft('')
        setNotice(`「${data?.plugin?.platformLabel || pluginId}」Cookie 已存入独立凭据库，可直接用于热点搜索！`)
      }
    } catch (e: any) {
      setError(e?.message || '写入 Cookie 异常')
    } finally {
      setAuthorizingId('')
    }
  }

  const readyCount = plugins.filter(p => p.ready).length

  return (
    <div
      id="douyin-hot-data-sources-panel"
      style={{
        marginTop: 22,
        padding: '18px 20px',
        borderRadius: 14,
        border: '1px solid #e5e7eb',
        background: '#ffffff',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: 15, color: '#111827' }}>抖音热点宝（独立数据源）</strong>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: '#92400e',
                background: '#fef3c7',
                border: '1px solid #fde68a',
                borderRadius: 999,
                padding: '2px 9px',
              }}
            >
              独立 Cookie · 不与抖音账号共用
            </span>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: '#6b7280', lineHeight: 1.5 }}>
            抖音指数和抖音搜索会自动复用上方已授权的「抖音」账号 Cookie；仅「抖音热点宝（douhot.douyin.com）」使用独立登录态，需在此单独授权。
          </p>
        </div>
        <button
          type="button"
          className={ghostClassName}
          disabled={loading}
          onClick={() => { void loadStatuses() }}
          style={{ flexShrink: 0 }}
        >
          刷新状态
        </button>
      </div>

      {error && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 12px',
            borderRadius: 10,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            fontSize: 12,
          }}
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 12px',
            borderRadius: 10,
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#166534',
            fontSize: 12,
          }}
        >
          {notice}
        </div>
      )}

      {qrSession && (
        <div
          style={{
            border: '1px solid #d1d5db',
            borderRadius: 12,
            padding: 16,
            marginBottom: 14,
            background: '#f9fafb',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 14, fontWeight: 600, color: '#111827' }}>
            正在授权：{qrSession.platformLabel}
          </div>
          <div style={{ fontSize: 12, color: '#374151' }}>
            请打开「<strong>{qrSession.appName}</strong>」扫描下方二维码
          </div>
          {qrSession.qrDataUrl ? (
            <img
              src={qrSession.qrDataUrl}
              alt={`${qrSession.platformLabel}登录二维码`}
              style={{
                width: 200,
                height: 200,
                objectFit: 'contain',
                background: '#ffffff',
                borderRadius: 12,
                padding: 8,
                border: '1px solid #e5e7eb',
              }}
            />
          ) : (
            <div
              style={{
                width: 200,
                height: 200,
                borderRadius: 12,
                background: '#ffffff',
                border: '1px dashed #d1d5db',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 14,
                fontSize: 12,
                color: '#6b7280',
              }}
            >
              正在获取「{qrSession.platformLabel}」登录二维码，请稍候…
            </div>
          )}
          <div style={{ fontSize: 12, color: '#4b5563' }}>{qrSession.message}</div>
          <button type="button" className={ghostClassName} onClick={() => { void cancelQr() }}>
            取消扫码
          </button>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {plugins.map((pl) => {
          const isBusy = authorizingId === pl.pluginId
          const isOk = pl.ready
          const isErr = pl.status === 'cookie_expired' || pl.status === 'captcha_required' || pl.status === 'error'
          const badgeBg = isOk ? '#ecfdf5' : isErr ? '#fef2f2' : '#fffbeb'
          const badgeColor = isOk ? '#15803d' : isErr ? '#b91c1c' : '#b45309'
          const badgeBorder = isOk ? '#bbf7d0' : isErr ? '#fecaca' : '#fde68a'
          const roleTag = ROLE_TAG[pl.pluginId as PluginId] || '热点采集源'

          return (
            <div
              key={pl.pluginId}
              style={{
                border: '1px solid #eef0f2',
                borderRadius: 10,
                padding: '12px 14px',
                background: '#fafafa',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <strong style={{ fontSize: 13, color: '#111827' }}>{pl.platformLabel}</strong>
                    <span
                      style={{
                        fontSize: 11,
                        color: '#4b5563',
                        background: '#ffffff',
                        border: '1px solid #e5e7eb',
                        borderRadius: 999,
                        padding: '1px 8px',
                      }}
                    >
                      {roleTag}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 500,
                        color: badgeColor,
                        background: badgeBg,
                        border: `1px solid ${badgeBorder}`,
                        borderRadius: 999,
                        padding: '1px 8px',
                      }}
                    >
                      {pl.statusLabel}
                    </span>
                  </div>
                  <span style={{ fontSize: 12, color: '#6b7280' }}>{pl.detail}</span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  {pl.status !== 'env_missing' && (
                    <button
                      type="button"
                      className={pl.ready ? ghostClassName : primaryClassName}
                      disabled={Boolean(authorizingId)}
                      onClick={() => { void startQr(pl.pluginId as PluginId) }}
                    >
                      {isBusy ? '等待扫码…' : (pl.ready ? '重新扫码' : '扫码授权')}
                    </button>
                  )}
                  {pl.supportsManualCookie && pl.status !== 'env_missing' && (
                    <button
                      type="button"
                      className={ghostClassName}
                      disabled={Boolean(authorizingId)}
                      onClick={() => {
                        setCookieEditId(prev => (prev === pl.pluginId ? '' : pl.pluginId))
                        setCookieDraft('')
                      }}
                    >
                      {cookieEditId === pl.pluginId ? '取消' : '填 Cookie'}
                    </button>
                  )}
                </div>
              </div>

              {cookieEditId === pl.pluginId && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4 }}>
                  <input
                    type="text"
                    placeholder={`粘贴「${pl.platformLabel}」Cookie 字符串存入独立凭据库…`}
                    value={cookieDraft}
                    onChange={e => setCookieDraft(e.target.value)}
                    style={{
                      flex: 1,
                      height: 34,
                      padding: '0 10px',
                      borderRadius: 8,
                      border: '1px solid #d1d5db',
                      fontSize: 12,
                      background: '#ffffff',
                    }}
                  />
                  <button
                    type="button"
                    className={primaryClassName}
                    disabled={Boolean(authorizingId) || !cookieDraft.trim()}
                    onClick={() => { void saveCookie(pl.pluginId as PluginId) }}
                  >
                    存入库
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
