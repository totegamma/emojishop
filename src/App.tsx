import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { runLogin, type LoginStartResponse } from '@concrnt/auth-client/browser'
import { Button, CssVar, EmojipackCard, Text, TextField } from '@concrnt/ui'
import { api, json, type Pack } from './api.ts'
import { PackEdit } from './PackEdit.tsx'

type LoginStatus = { status: 'pending' } | { status: 'denied' } | { status: 'ok' }

export default function App() {
    const [ccid, setCcid] = useState<string | null | undefined>(undefined) // undefined = 取得中
    const [path, setPath] = useState(location.pathname)

    useEffect(() => {
        api<{ ccid: string }>('/api/me').then(
            (me) => setCcid(me.ccid),
            () => setCcid(null)
        )
        const onPopState = () => setPath(location.pathname)
        window.addEventListener('popstate', onPopState)
        return () => window.removeEventListener('popstate', onPopState)
    }, [])

    const navigate = (to: string) => {
        history.pushState(null, '', to)
        setPath(to)
    }

    if (ccid === undefined) return null

    return (
        <div
            style={{
                maxWidth: '960px',
                margin: '0 auto',
                padding: CssVar.space(4),
                boxSizing: 'border-box',
                display: 'flex',
                flexDirection: 'column',
                gap: CssVar.space(4)
            }}
        >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: CssVar.backdropText }}>
                <Text variant="h1">emojishop</Text>
                {ccid && (
                    <Button
                        variant="text"
                        style={{ color: CssVar.backdropText }}
                        onClick={async () => {
                            await api('/api/logout', { method: 'POST' })
                            setCcid(null)
                        }}
                    >
                        ログアウト
                    </Button>
                )}
            </div>
            <div
                style={{
                    backgroundColor: CssVar.contentBackground,
                    color: CssVar.contentText,
                    borderRadius: CssVar.round(2),
                    padding: CssVar.space(4),
                    display: 'flex',
                    flexDirection: 'column',
                    gap: CssVar.space(4)
                }}
            >
                {!ccid ? (
                    <Login onLogin={() => api<{ ccid: string }>('/api/me').then((me) => setCcid(me.ccid))} />
                ) : path === '/new' ? (
                    <PackCreate navigate={navigate} />
                ) : path.startsWith('/edit/') ? (
                    <PackEdit id={path.slice('/edit/'.length)} navigate={navigate} />
                ) : (
                    <PackList navigate={navigate} />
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
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: CssVar.space(3) }}>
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
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: CssVar.space(3) }}>
            <Text>Concrnt 向けの絵文字パックを作って公開できます</Text>
            {notice && <Text>{notice}</Text>}
            <Button onClick={() => void login()}>Concrnt でログイン</Button>
        </div>
    )
}

const PackList = (props: { navigate: (to: string) => void }) => {
    const [packs, setPacks] = useState<(Omit<Pack, 'url'> & { count: number; iconURL: string })[]>()

    useEffect(() => {
        void api<(Omit<Pack, 'url'> & { count: number; iconURL: string })[]>('/api/packs').then(setPacks)
    }, [])

    if (!packs) return null

    return (
        <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text variant="h2">絵文字パック ({packs.length}/30)</Text>
                <Button disabled={packs.length >= 30} onClick={() => props.navigate('/new')}>
                    新規作成
                </Button>
            </div>
            {packs.length === 0 && <Text variant="caption">まだパックがありません</Text>}
            {packs.map((pack) => (
                <div key={pack.id} style={{ cursor: 'pointer' }}>
                    <EmojipackCard
                        pack={pack}
                        onClick={() => props.navigate(`/edit/${pack.id}`)}
                        action={<Text variant="caption">{pack.count} 個</Text>}
                    />
                </div>
            ))}
        </>
    )
}

const PackCreate = (props: { navigate: (to: string) => void }) => {
    const [id, setId] = useState('')
    const [name, setName] = useState('')
    const [notice, setNotice] = useState('')

    return (
        <>
            <Text variant="h2">絵文字パックを作成</Text>
            <TextField autofocus value={id} placeholder="ID (a-z 0-9 _)" onChange={(e) => setId(e.target.value)} />
            <Text variant="caption">ID はパックの URL に入り、後から変更できません</Text>
            <TextField value={name} placeholder="パック名" onChange={(e) => setName(e.target.value)} />
            {notice && <Text>{notice}</Text>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: CssVar.space(2) }}>
                <Button variant="text" onClick={() => props.navigate('/')}>
                    キャンセル
                </Button>
                <Button
                    disabled={id.length === 0 || name.length === 0}
                    onClick={() =>
                        api('/api/packs', json('POST', { id, name })).then(
                            () => props.navigate(`/edit/${id}`),
                            (e: Error) => setNotice(e.message)
                        )
                    }
                >
                    作成
                </Button>
            </div>
        </>
    )
}
