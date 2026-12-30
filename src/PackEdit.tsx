import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, CenterDialog, CssVar, IconButton, OverlaySurface, Popover, TextArea, TextField, useAnchor } from '@concrnt/ui'
import { Ellipsis, Pencil, Trash2, Type, Upload } from 'lucide-react'
import { api, json, toPng128, type Emoji, type Pack } from './api.ts'
import { CopyUrl } from './CopyUrl.tsx'
import { btn, dialogTitle, error, icon, label } from './style.ts'

// index.html の Google Fonts と揃える
const FONTS = [
    { family: 'M PLUS 1p', weight: 800, label: 'M PLUS 1p' },
    { family: 'Zen Kaku Gothic New', weight: 700, label: 'ゴシック' },
    { family: 'M PLUS Rounded 1c', weight: 800, label: '丸ゴシック' },
    { family: 'Shippori Mincho B1', weight: 800, label: '明朝' },
    { family: 'Dela Gothic One', weight: 400, label: '極太' },
    { family: 'Yusei Magic', weight: 400, label: 'マジック' },
    { family: 'Potta One', weight: 400, label: '筆' }
]

export const PackEdit = (props: { id: string; navigate: (to: string) => void; reloadPacks: () => Promise<void> }) => {
    const [pack, setPack] = useState<Pack>()
    const [name, setName] = useState('')
    const [renaming, setRenaming] = useState(false)
    const [menuOpen, setMenuOpen] = useState(false)
    const menuAnchor = useAnchor()
    const [composing, setComposing] = useState(false)
    const [notice, setNotice] = useState('')
    const [progress, setProgress] = useState('')
    const [dragging, setDragging] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [selected, setSelected] = useState<Emoji>()
    const [selectedShortcode, setSelectedShortcode] = useState('')

    const [text, setText] = useState('')
    const [color, setColor] = useState('#e0245e')
    const [font, setFont] = useState(0)
    const [textShortcode, setTextShortcode] = useState('')
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const fileRef = useRef<HTMLInputElement>(null)
    const iconRef = useRef<HTMLInputElement>(null)

    const packPath = `/api/packs/${props.id}`

    const reloadPacks = props.reloadPacks
    const reload = useCallback(
        () =>
            Promise.all([api<Pack>(packPath), reloadPacks()]).then(([p]) => {
                setPack(p)
                setName(p.name)
            }),
        [packPath, reloadPacks]
    )

    useEffect(() => {
        void reload()
    }, [reload])

    // 組み文字: 各行を横幅いっぱい・高さ 1/行数 に引き伸ばして描く
    useEffect(() => {
        let stale = false
        const spec = `${FONTS[font].weight} 100px "${FONTS[font].family}"`
        // Google Fonts は使う文字の分だけ遅延ロードされるので、描く前に待つ
        void document.fonts.load(spec, text).then(() => {
            const ctx = canvasRef.current?.getContext('2d')
            if (stale || !ctx) return
            ctx.resetTransform()
            ctx.clearRect(0, 0, 128, 128)
            const lines = text.split('\n').filter((line) => line.trim().length > 0)
            ctx.fillStyle = color
            ctx.font = spec
            lines.forEach((line, i) => {
                const m = ctx.measureText(line)
                const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
                const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
                ctx.setTransform(128 / width, 0, 0, 128 / lines.length / height, 0, (128 / lines.length) * i)
                ctx.fillText(line, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent)
            })
        })
        return () => {
            stale = true
        }
    }, [text, color, font, composing])

    const upload = (shortcode: string, png: Blob) => api(`${packPath}/emojis/${shortcode}`, { method: 'PUT', body: png })

    const addFiles = async (files: File[]) => {
        const failed: string[] = []
        for (const [i, file] of files.entries()) {
            setProgress(`アップロード中 ${i + 1}/${files.length}`)
            try {
                const shortcode = file.name
                    .replace(/\.[^.]*$/, '')
                    .toLowerCase()
                    .replace(/[^a-z0-9_]/g, '_')
                    .slice(0, 64)
                // GIF と WebP は canvas を通すと静止画になり、SVG はラスタライズされるので、そのまま送る
                await upload(shortcode, ['image/gif', 'image/webp', 'image/svg+xml'].includes(file.type) ? file : await toPng128(file))
            } catch (e) {
                failed.push(`${file.name}: ${(e as Error).message}`)
            }
        }
        setProgress('')
        setNotice(failed.join('\n'))
        await reload()
    }

    const uploadIcon = (file: File | undefined) => {
        if (!file) return
        toPng128(file)
            .then((png) => api(`${packPath}/icon`, { method: 'PUT', body: png }))
            .then(reload, (e: Error) => setNotice(e.message))
    }

    if (!pack) return null

    return (
        <div
            style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                gap: '24px',
                borderRadius: '12px',
                outline: dragging ? `2px dashed ${CssVar.uiBackground}` : 'none',
                outlineOffset: '12px'
            }}
            onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                void addFiles([...e.dataTransfer.files])
            }}
        >
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="packhead">
                    <div
                        className="sheet"
                        title="アイコンを変更"
                        style={{ flexShrink: 0, cursor: 'pointer', overflow: 'hidden' }}
                        onClick={() => iconRef.current?.click()}
                        onDrop={(e) => {
                            e.preventDefault()
                            // 画面全体のドロップ (絵文字の追加) に流さない
                            e.stopPropagation()
                            setDragging(false)
                            uploadIcon(e.dataTransfer.files[0])
                        }}
                    >
                        <img src={pack.iconURL} alt="" />
                    </div>
                    <input ref={iconRef} type="file" accept="image/*" hidden onChange={(e) => uploadIcon(e.target.files?.[0])} />
                    {renaming ? (
                        <TextField
                            autofocus
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') e.currentTarget.blur()
                            }}
                            onBlur={() => {
                                setRenaming(false)
                                if (name === pack.name) return
                                api(packPath, json('PATCH', { name })).then(reload, (e: Error) => {
                                    setName(pack.name)
                                    setNotice(e.message)
                                })
                            }}
                        />
                    ) : (
                        <>
                            <h1 className="title" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pack.name}</h1>
                            <IconButton title="名前を変更" style={{ color: 'var(--text-muted)', flexShrink: 0 }} onClick={() => setRenaming(true)}>
                                <Pencil {...icon} />
                            </IconButton>
                            <div style={{ flex: 1 }} />
                        </>
                    )}
                    <IconButton
                        title="メニュー"
                        style={{ anchorName: menuAnchor, color: 'var(--text-muted)', flexShrink: 0 }}
                        onClick={() => setMenuOpen(true)}
                    >
                        <Ellipsis {...icon} />
                    </IconButton>
                    <Popover
                        open={menuOpen}
                        onClose={() => setMenuOpen(false)}
                        anchor={menuAnchor}
                        style={{ left: 'auto', right: 'anchor(right)', width: '200px', boxSizing: 'border-box', borderRadius: '12px', boxShadow: '0 8px 24px rgb(0 0 0 / 0.06)' }}
                    >
                        <button
                            className="row"
                            style={{ color: 'var(--negative)' }}
                            onClick={() => {
                                setMenuOpen(false)
                                setConfirmDelete(true)
                            }}
                        >
                            <Trash2 {...icon} />
                            <span>パックを削除</span>
                        </button>
                    </Popover>
                </div>

                <div className="toolbar">
                    <div className="url">
                        <p
                            className="mono"
                            style={{ minWidth: 0, fontSize: '13px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        >
                            {pack.url}
                        </p>
                        <CopyUrl url={pack.url} />
                    </div>
                    <Button style={btn} onClick={() => fileRef.current?.click()}>
                        <Upload {...icon} />
                        アップロード
                    </Button>
                    <Button
                        style={btn}
                        variant="outlined"
                        onClick={() => {
                            setText('')
                            setTextShortcode('')
                            setNotice('')
                            setComposing(true)
                        }}
                    >
                        <Type {...icon} />
                        組み文字を作成
                    </Button>
                    <input
                        ref={fileRef}
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        onChange={(e) => {
                            void addFiles([...(e.target.files ?? [])])
                            e.target.value = ''
                        }}
                    />
                </div>
            </div>

            {progress && <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{progress}</p>}
            {notice && !composing && (
                <p role="alert" style={error}>
                    {notice}
                </p>
            )}

            {pack.emojis.length === 0 ? (
                <div
                    className="sheet"
                    style={{
                        flex: 1,
                        minHeight: '240px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--text-muted)',
                        cursor: 'pointer'
                    }}
                    onClick={() => fileRef.current?.click()}
                >
                    <span className="wide-only">画像をドロップして追加</span>
                    <span className="narrow-only">タップして画像を追加</span>
                </div>
            ) : (
                <div className="tiles">
                    {pack.emojis.map((emoji) => (
                        <button
                            key={emoji.shortcode}
                            className="tile mono"
                            onClick={() => {
                                setSelected(emoji)
                                setSelectedShortcode(emoji.shortcode)
                            }}
                        >
                            <div className="sheet">
                                <img src={emoji.imageURL} alt="" width={48} height={48} loading="lazy" />
                            </div>
                            <span>:{emoji.shortcode}:</span>
                        </button>
                    ))}
                </div>
            )}

            <OverlaySurface open={composing} onClose={() => setComposing(false)}>
                <CenterDialog onBackdropClick={() => setComposing(false)}>
                    <div className="dialog">
                        <h2 style={dialogTitle}>組み文字を作成</h2>
                        <div style={{ display: 'flex', gap: '16px' }}>
                            <canvas ref={canvasRef} className="sheet" width={128} height={128} style={{ width: '128px', height: '128px', flexShrink: 0 }} />
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <TextArea autofocus value={text} placeholder={'改行で\n段を分ける'} rows={3} onChange={(e) => setText(e.target.value)} />
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <input className="swatch" type="color" title="文字の色" value={color} onChange={(e) => setColor(e.target.value)} />
                                    <select className="field" style={{ flex: 1, minWidth: 0 }} value={font} onChange={(e) => setFont(Number(e.target.value))}>
                                        {FONTS.map((f, i) => (
                                            <option key={f.family} value={i}>
                                                {f.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <p style={label}>shortcode</p>
                            <div className="mono">
                                <TextField value={textShortcode} placeholder="a-z 0-9 _" onChange={(e) => setTextShortcode(e.target.value)} />
                            </div>
                        </div>
                        {notice && (
                            <p role="alert" style={error}>
                                {notice}
                            </p>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                            <Button style={btn} variant="text" onClick={() => setComposing(false)}>
                                キャンセル
                            </Button>
                            <Button
                                style={btn}
                                disabled={text.trim().length === 0 || textShortcode.length === 0}
                                onClick={() =>
                                    new Promise<Blob>((resolve) => canvasRef.current!.toBlob((blob) => resolve(blob!), 'image/png'))
                                        .then((png) => upload(textShortcode, png))
                                        .then(
                                            () => {
                                                setNotice('')
                                                setComposing(false)
                                                return reload()
                                            },
                                            (e: Error) => setNotice(e.message)
                                        )
                                }
                            >
                                追加
                            </Button>
                        </div>
                    </div>
                </CenterDialog>
            </OverlaySurface>

            <OverlaySurface open={selected !== undefined} onClose={() => setSelected(undefined)}>
                {selected && (
                    <CenterDialog onBackdropClick={() => setSelected(undefined)}>
                        <div className="dialog">
                            <div style={{ display: 'flex', gap: '16px' }}>
                                <div className="sheet" style={{ width: '128px', height: '128px', flexShrink: 0, overflow: 'hidden' }}>
                                    <img src={selected.imageURL} alt="" width={128} height={128} style={{ display: 'block' }} />
                                </div>
                                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                    <p style={label}>shortcode</p>
                                    <div className="mono">
                                        <TextField value={selectedShortcode} placeholder="a-z 0-9 _" onChange={(e) => setSelectedShortcode(e.target.value)} />
                                    </div>
                                </div>
                            </div>
                            <div className="actions" style={{ display: 'flex', gap: '8px' }}>
                                <Button
                                    style={{ ...btn, color: 'var(--negative)' }}
                                    variant="text"
                                    onClick={() =>
                                        api(`${packPath}/emojis/${selected.shortcode}`, { method: 'DELETE' }).then(() => {
                                            setSelected(undefined)
                                            return reload()
                                        })
                                    }
                                >
                                    <Trash2 {...icon} />
                                    削除
                                </Button>
                                <div style={{ flex: 1 }} />
                                <Button style={btn} variant="text" onClick={() => setSelected(undefined)}>
                                    キャンセル
                                </Button>
                                <Button
                                    style={btn}
                                    disabled={selectedShortcode === selected.shortcode}
                                    onClick={() =>
                                        api(`${packPath}/emojis/${selected.shortcode}`, json('PATCH', { shortcode: selectedShortcode })).then(
                                            () => {
                                                setSelected(undefined)
                                                setNotice('')
                                                return reload()
                                            },
                                            (e: Error) => {
                                                setSelected(undefined)
                                                setNotice(e.message)
                                            }
                                        )
                                    }
                                >
                                    名前を変更
                                </Button>
                            </div>
                        </div>
                    </CenterDialog>
                )}
            </OverlaySurface>

            <OverlaySurface open={confirmDelete} onClose={() => setConfirmDelete(false)}>
                <CenterDialog onBackdropClick={() => setConfirmDelete(false)}>
                    <div className="dialog">
                        <h2 style={dialogTitle}>「{pack.name}」を削除</h2>
                        <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                            絵文字の画像もすべて削除され、パックの URL は使えなくなります。元には戻せません。
                        </p>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                            <Button style={btn} variant="text" onClick={() => setConfirmDelete(false)}>
                                キャンセル
                            </Button>
                            <Button
                                style={{ ...btn, backgroundColor: 'var(--negative)' }}
                                onClick={() =>
                                    api(packPath, { method: 'DELETE' })
                                        .then(reloadPacks)
                                        .then(() => props.navigate('/'))
                                }
                            >
                                削除
                            </Button>
                        </div>
                    </div>
                </CenterDialog>
            </OverlaySurface>
        </div>
    )
}
