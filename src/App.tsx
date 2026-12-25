import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { runLogin, type LoginStartResponse } from '@concrnt/auth-client/browser'
import { Avatar, Button, CenterDialog, CssVar, EmojipackCard, OverlaySurface, Popover, TextField, useAnchor } from '@concrnt/ui'
import { ChevronsUpDown, ImagePlus, LayoutGrid, LogOut, Plus } from 'lucide-react'
import { api, json, toPng128, type Pack } from './api.ts'
import { CopyUrl } from './CopyUrl.tsx'
import { PackEdit } from './PackEdit.tsx'
import { btn, dialog, dialogTitle, error, icon, label, title } from './style.ts'

interface User {
    ccid: string
    name: string | null
    picture: string | null
}

type LoginStatus = { status: 'pending' } | { status: 'denied' } | { status: 'ok' }

export default function App() {
    const [user, setUser] = useState<User | null | undefined>(undefined) // undefined = 取得中
    const [userMenuOpen, setUserMenuOpen] = useState(false)
    const userMenuAnchor = useAnchor()
    const [path, setPath] = useState(location.pathname)
    const [packs, setPacks] = useState<Pack[]>([])

    const reloadPacks = useCallback(() => api<Pack[]>('/api/packs').then(setPacks), [])

    useEffect(() => {
        api<User>('/api/me').then(setUser, () => setUser(null))
        const onPopState = () => setPath(location.pathname)
        window.addEventListener('popstate', onPopState)
        return () => window.removeEventListener('popstate', onPopState)
    }, [])

    useEffect(() => {
        if (user) void reloadPacks()
    }, [user, reloadPacks])

    const navigate = (to: string) => {
        history.pushState(null, '', to)
        setPath(to)
    }

    if (user === undefined) return null

    const editing = path.startsWith('/edit/') ? path.slice('/edit/'.length) : undefined

    return (
        <div style={{ display: 'flex', minHeight: '100dvh' }}>
            <div
                style={{
                    width: '240px',
                    flexShrink: 0,
                    height: '100dvh',
                    position: 'sticky',
                    top: 0,
                    boxSizing: 'border-box',
                    padding: '12px',
                    background: 'var(--sidebar)',
                    borderRight: `1px solid ${CssVar.divider}`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px'
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '36px', padding: '0 8px', fontSize: '16px', fontWeight: 700 }}>
                    <img src="/favicon.svg" alt="" width={20} height={20} />
                    emojishop
                </div>
                {user && (
                    <>
                        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <button className="row" aria-current={editing ? undefined : 'page'} onClick={() => navigate('/')}>
                                <div style={{ width: '20px', display: 'flex', justifyContent: 'center' }}>
                                    <LayoutGrid {...icon} />
                                </div>
                                <span>絵文字パック</span>
                            </button>
                            {packs.map((pack) => (
                                <button
                                    key={pack.id}
                                    className="row"
                                    aria-current={editing === pack.id ? 'page' : undefined}
                                    onClick={() => navigate(`/edit/${pack.id}`)}
                                >
                                    <img src={pack.iconURL} alt="" width={20} height={20} style={{ borderRadius: '4px' }} />
                                    <span>{pack.name}</span>
                                </button>
                            ))}
                        </div>
                        <button className="row" style={{ height: '44px', anchorName: userMenuAnchor }} onClick={() => setUserMenuOpen(true)}>
                            <div style={{ width: '28px', height: '28px', borderRadius: '50%', overflow: 'hidden' }}>
                                <Avatar ccid={user.ccid} src={user.picture ?? undefined} style={{ width: '28px', height: '28px' }} />
                            </div>
                            <span>{user.name ?? user.ccid}</span>
                            <ChevronsUpDown {...icon} />
                        </button>
                        <Popover
                            open={userMenuOpen}
                            onClose={() => setUserMenuOpen(false)}
                            anchor={userMenuAnchor}
                            style={{ width: '216px', boxSizing: 'border-box', borderRadius: '12px', boxShadow: '0 8px 24px rgb(0 0 0 / 0.06)' }}
                        >
                            <button
                                className="row"
                                onClick={async () => {
                                    setUserMenuOpen(false)
                                    await api('/api/logout', { method: 'POST' })
                                    setUser(null)
                                }}
                            >
                                <LogOut {...icon} />
                                <span>ログアウト</span>
                            </button>
                        </Popover>
                    </>
                )}
            </div>
            <div style={{ flex: 1, minWidth: 0, padding: '32px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
                {!user ? (
                    <Login onLogin={() => api<User>('/api/me').then(setUser)} />
                ) : editing ? (
                    <PackEdit key={editing} id={editing} navigate={navigate} reloadPacks={reloadPacks} />
                ) : (
                    <PackList packs={packs} navigate={navigate} reloadPacks={reloadPacks} />
                )}
            </div>
        </div>
    )
}

const Login = (props: { onLogin: () => void }) => {
    const [waiting, setWaiting] = useState<{ qr: string; fragmentUri: string; displayCode: string } | null>(null)
    const [abort, setAbort] = useState<AbortController | null>(null)
    const [notice, setNotice] = useState(() => {
        // 同一端末フローの着地ページは失敗時に ?error= を付けて戻してくる
        const error = new URLSearchParams(location.search).get('error')
        return error ? `ログインに失敗しました (${error})` : ''
    })

    const login = async () => {
        setNotice('')
        const ac = new AbortController()
        setAbort(ac)
        try {
            const result = await runLogin<Exclude<LoginStatus, { status: 'pending' }>>({
                start: () => api<LoginStartResponse>('/api/login/start', { method: 'POST' }),
                poll: (pollToken) => api<LoginStatus>('/api/login/status', json('POST', { pollToken })),
                onChallenge: async (c) => {
                    // 同じ端末に Concrnt アプリがあれば開く。無ければ何も起きないので QR も出す
                    location.href = c.fragmentUri
                    setWaiting({ qr: await QRCode.toDataURL(c.postUri), fragmentUri: c.fragmentUri, displayCode: c.displayCode })
                },
                signal: ac.signal
            })
            if (result.status === 'ok') props.onLogin()
            if (result.status === 'denied') setNotice('ログインが拒否されました')
            if (result.status === 'expired') setNotice('ログイン要求の有効期限が切れました')
        } catch (e) {
            setNotice(`ログインに失敗しました (${(e as Error).message})`)
        } finally {
            setWaiting(null)
        }
    }

    if (waiting)
        return (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '16px', maxWidth: '480px' }}>
                <h1 style={title}>Concrnt アプリで承認</h1>
                <p style={label}>アプリが開かなかった場合は、別の端末の Concrnt アプリでこの QR コードを読み取ってください。</p>
                <img src={waiting.qr} alt="QR" width={256} height={256} style={{ border: `1px solid ${CssVar.divider}`, borderRadius: '12px' }} />
                <p style={{ fontSize: '32px', lineHeight: 1.25 }}>{waiting.displayCode}</p>
                <p style={label}>アプリの同意画面に同じ絵文字が表示されます。</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <Button style={btn} variant="outlined" onClick={() => abort?.abort()}>
                        やめる
                    </Button>
                    <a href={waiting.fragmentUri} style={{ fontSize: '14px' }}>
                        この端末のアプリで開く
                    </a>
                </div>
            </div>
        )

    return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '16px', maxWidth: '480px' }}>
            <h1 style={title}>絵文字パックを作って配る</h1>
            <p style={{ color: 'var(--text-secondary)' }}>
                画像をドロップするか、文字を組んで絵文字にします。できたパックは URL ひとつで Concrnt に追加できます。
            </p>
            {notice && (
                <p role="alert" style={error}>
                    {notice}
                </p>
            )}
            <Button style={btn} onClick={() => void login()}>
                Concrnt でログイン
            </Button>
        </div>
    )
}

const PackList = (props: { packs: Pack[]; navigate: (to: string) => void; reloadPacks: () => Promise<void> }) => {
    const [creating, setCreating] = useState(false)
    const [id, setId] = useState('')
    const [name, setName] = useState('')
    const [icon, setIcon] = useState<Blob>()
    const [iconPreview, setIconPreview] = useState('')
    const [notice, setNotice] = useState('')
    const fileRef = useRef<HTMLInputElement>(null)

    const pickIcon = async (file: File | undefined) => {
        if (!file) return
        const png = await toPng128(file)
        setIcon(png)
        setIconPreview(URL.createObjectURL(png))
    }

    return (
        <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h1 style={title}>絵文字パック</h1>
                <Button
                    style={btn}
                    disabled={props.packs.length >= 30}
                    onClick={() => {
                        setId(String(Math.floor(Date.now() / 1000)))
                        setName('')
                        setIcon(undefined)
                        setIconPreview('')
                        setNotice('')
                        setCreating(true)
                    }}
                >
                    <Plus {...icon} />
                    新規作成
                </Button>
            </div>
            {props.packs.length === 0 && <p style={{ color: 'var(--text-muted)' }}>まだパックがありません</p>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '12px' }}>
                {props.packs.map((pack) => (
                    <div key={pack.id} style={{ cursor: 'pointer', minWidth: 0 }}>
                        <EmojipackCard
                            pack={pack}
                            onClick={() => props.navigate(`/edit/${pack.id}`)}
                            action={<CopyUrl url={pack.url} />}
                        />
                    </div>
                ))}
            </div>

            <OverlaySurface open={creating} onClose={() => setCreating(false)}>
                <CenterDialog onBackdropClick={() => setCreating(false)}>
                    <div style={dialog}>
                        <h2 style={dialogTitle}>絵文字パックを作成</h2>
                        <div style={{ display: 'flex', gap: '16px' }}>
                            <div
                                className="sheet"
                                title="アイコンを選ぶ"
                                style={{
                                    width: '96px',
                                    height: '96px',
                                    flexShrink: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: 'var(--text-muted)',
                                    cursor: 'pointer',
                                    overflow: 'hidden'
                                }}
                                onClick={() => fileRef.current?.click()}
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => {
                                    e.preventDefault()
                                    void pickIcon(e.dataTransfer.files[0])
                                }}
                            >
                                {iconPreview ? <img src={iconPreview} alt="" width={96} height={96} /> : <ImagePlus size={24} strokeWidth={1.5} />}
                            </div>
                            <input
                                ref={fileRef}
                                type="file"
                                accept="image/*"
                                hidden
                                onChange={(e) => void pickIcon(e.target.files?.[0])}
                            />
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <p style={label}>パック名</p>
                                <TextField autofocus value={name} onChange={(e) => setName(e.target.value)} />
                                <details>
                                    <summary style={{ ...label, cursor: 'pointer' }}>高度な設定</summary>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '8px' }}>
                                        <p style={label}>ID</p>
                                        <div className="mono">
                                            <TextField value={id} onChange={(e) => setId(e.target.value)} />
                                        </div>
                                        <p style={label}>a-z 0-9 _ が使えます。パックの URL に入り、後から変更できません。</p>
                                    </div>
                                </details>
                            </div>
                        </div>
                        {notice && (
                            <p role="alert" style={error}>
                                {notice}
                            </p>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                            <Button style={btn} variant="text" onClick={() => setCreating(false)}>
                                キャンセル
                            </Button>
                            <Button
                                style={btn}
                                disabled={id.length === 0 || name.length === 0}
                                onClick={() =>
                                    api('/api/packs', json('POST', { id, name }))
                                        .then(() => icon && api(`/api/packs/${id}/icon`, { method: 'PUT', body: icon }))
                                        .then(props.reloadPacks)
                                        .then(
                                            () => props.navigate(`/edit/${id}`),
                                            (e: Error) => setNotice(e.message)
                                        )
                                }
                            >
                                作成
                            </Button>
                        </div>
                    </div>
                </CenterDialog>
            </OverlaySurface>
        </>
    )
}
