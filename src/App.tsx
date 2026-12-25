import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { runLogin, type LoginStartResponse } from '@concrnt/auth-client/browser'
import {
    Avatar,
    Button,
    CenterDialog,
    CopyButton,
    CssVar,
    EmojipackCard,
    List,
    ListItem,
    OverlaySurface,
    Popover,
    Text,
    TextField,
    useAnchor
} from '@concrnt/ui'
import { api, json, toPng128, type Pack } from './api.ts'
import { PackEdit } from './PackEdit.tsx'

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
                    borderRight: `1px solid ${CssVar.divider}`,
                    display: 'flex',
                    flexDirection: 'column'
                }}
            >
                <Text variant="h2" style={{ padding: CssVar.space(4) }}>
                    emojishop
                </Text>
                {user && (
                    <>
                        <List style={{ flex: 1, overflowY: 'auto' }}>
                            <ListItem onClick={() => navigate('/')}>
                                <span style={{ fontWeight: editing ? 400 : 700 }}>絵文字パック</span>
                            </ListItem>
                            {packs.map((pack) => (
                                <ListItem
                                    key={pack.id}
                                    dense
                                    onClick={() => navigate(`/edit/${pack.id}`)}
                                    icon={<img src={pack.iconURL} alt="" width={20} height={20} />}
                                >
                                    <span style={{ fontWeight: editing === pack.id ? 700 : 400 }}>{pack.name}</span>
                                </ListItem>
                            ))}
                        </List>
                        <ListItem
                            onClick={() => setUserMenuOpen(true)}
                            style={{ anchorName: userMenuAnchor, padding: CssVar.space(3), gap: CssVar.space(3) }}
                            icon={<Avatar ccid={user.ccid} src={user.picture ?? undefined} style={{ width: '32px', height: '32px' }} />}
                        >
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name ?? user.ccid}</span>
                        </ListItem>
                        <Popover open={userMenuOpen} onClose={() => setUserMenuOpen(false)} anchor={userMenuAnchor}>
                            <ListItem
                                onClick={async () => {
                                    setUserMenuOpen(false)
                                    await api('/api/logout', { method: 'POST' })
                                    setUser(null)
                                }}
                            >
                                ログアウト
                            </ListItem>
                        </Popover>
                    </>
                )}
            </div>
            <div
                style={{
                    flex: 1,
                    minWidth: 0,
                    padding: CssVar.space(6),
                    display: 'flex',
                    flexDirection: 'column',
                    gap: CssVar.space(4)
                }}
            >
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
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: CssVar.space(3) }}>
                <Text variant="h2">Concrnt アプリで承認してください</Text>
                <Text variant="caption">アプリが開かなかった場合は、別の端末の Concrnt アプリでこの QR コードを読み取ってください</Text>
                <img src={waiting.qr} alt="QR" width={256} height={256} />
                <Text style={{ fontSize: '2rem' }}>{waiting.displayCode}</Text>
                <Text variant="caption">アプリの同意画面に同じ絵文字が表示されます</Text>
                <a href={waiting.fragmentUri}>この端末のアプリで開く</a>
                <Button variant="outlined" onClick={() => abort?.abort()}>
                    やめる
                </Button>
            </div>
        )

    return (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: CssVar.space(3) }}>
            <Text variant="h2">ログイン</Text>
            <Text>Concrnt 向けの絵文字パックを作って公開できます</Text>
            {notice && <Text>{notice}</Text>}
            <Button onClick={() => void login()}>Concrnt でログイン</Button>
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
                <Text variant="h2">絵文字パック</Text>
                <Button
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
                    新規作成
                </Button>
            </div>
            {props.packs.length === 0 && <Text variant="caption">まだパックがありません</Text>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: CssVar.space(3) }}>
                {props.packs.map((pack) => (
                    <div key={pack.id} style={{ cursor: 'pointer', minWidth: 0 }}>
                        <EmojipackCard
                            pack={pack}
                            onClick={() => props.navigate(`/edit/${pack.id}`)}
                            action={
                                <div onClick={(e) => e.stopPropagation()}>
                                    <CopyButton text={pack.url} />
                                </div>
                            }
                        />
                    </div>
                ))}
            </div>

            <OverlaySurface open={creating} onClose={() => setCreating(false)}>
                <CenterDialog onBackdropClick={() => setCreating(false)}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: CssVar.space(3) }}>
                        <Text variant="h3">絵文字パックを作成</Text>
                        <div style={{ display: 'flex', gap: CssVar.space(3) }}>
                            <div
                                style={{
                                    width: '96px',
                                    height: '96px',
                                    flexShrink: 0,
                                    border: `1px dashed ${CssVar.divider}`,
                                    borderRadius: CssVar.round(2),
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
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
                                {iconPreview ? <img src={iconPreview} alt="" width={96} height={96} /> : <Text variant="caption">アイコン</Text>}
                            </div>
                            <input
                                ref={fileRef}
                                type="file"
                                accept="image/*"
                                hidden
                                onChange={(e) => void pickIcon(e.target.files?.[0])}
                            />
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: CssVar.space(2) }}>
                                <Text variant="caption">パック名</Text>
                                <TextField autofocus value={name} onChange={(e) => setName(e.target.value)} />
                                <details>
                                    <summary style={{ cursor: 'pointer', fontSize: '0.875em' }}>高度な設定</summary>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: CssVar.space(2), paddingTop: CssVar.space(2) }}>
                                        <Text variant="caption">ID (a-z 0-9 _)</Text>
                                        <TextField value={id} onChange={(e) => setId(e.target.value)} />
                                        <Text variant="caption">ID はパックの URL に入り、後から変更できません</Text>
                                    </div>
                                </details>
                            </div>
                        </div>
                        {notice && <Text>{notice}</Text>}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: CssVar.space(2) }}>
                            <Button variant="text" onClick={() => setCreating(false)}>
                                キャンセル
                            </Button>
                            <Button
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
