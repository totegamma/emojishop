import { useCallback, useEffect, useRef, useState } from 'react'
import {
    Button,
    CenterDialog,
    Confirm,
    CopyButton,
    CssVar,
    IconButton,
    ListItem,
    OverlaySurface,
    Popover,
    Text,
    TextArea,
    TextField,
    useAnchor
} from '@concrnt/ui'
import { api, json, toPng128, type Emoji, type Pack } from './api.ts'

const FONTS = ['sans-serif', 'serif', 'monospace', 'cursive']

export const PackEdit = (props: { id: string; navigate: (to: string) => void; reloadPacks: () => Promise<void> }) => {
    const [pack, setPack] = useState<Pack>()
    const [name, setName] = useState('')
    const [renaming, setRenaming] = useState(false)
    const [menuOpen, setMenuOpen] = useState(false)
    const menuAnchor = useAnchor()
    const [composing, setComposing] = useState(false)
    const [notice, setNotice] = useState('')
    const [dragging, setDragging] = useState(false)
    const [confirmDelete, setConfirmDelete] = useState(false)
    const [selected, setSelected] = useState<Emoji>()
    const [selectedShortcode, setSelectedShortcode] = useState('')

    const [text, setText] = useState('')
    const [color, setColor] = useState('#e0245e')
    const [font, setFont] = useState(FONTS[0])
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
        const ctx = canvasRef.current?.getContext('2d')
        if (!ctx) return
        ctx.resetTransform()
        ctx.clearRect(0, 0, 128, 128)
        const lines = text.split('\n').filter((line) => line.trim().length > 0)
        ctx.fillStyle = color
        ctx.font = `bold 100px ${font}`
        lines.forEach((line, i) => {
            const m = ctx.measureText(line)
            const width = m.actualBoundingBoxLeft + m.actualBoundingBoxRight
            const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent
            ctx.setTransform(128 / width, 0, 0, 128 / lines.length / height, 0, (128 / lines.length) * i)
            ctx.fillText(line, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent)
        })
    }, [text, color, font])

    const upload = (shortcode: string, png: Blob) => api(`${packPath}/emojis/${shortcode}`, { method: 'PUT', body: png })

    const addFiles = async (files: File[]) => {
        const failed: string[] = []
        for (const [i, file] of files.entries()) {
            setNotice(`アップロード中 ${i + 1}/${files.length}`)
            try {
                const shortcode = file.name
                    .replace(/\.[^.]*$/, '')
                    .toLowerCase()
                    .replace(/[^a-z0-9_]/g, '_')
                    .slice(0, 64)
                await upload(shortcode, await toPng128(file))
            } catch (e) {
                failed.push(`${file.name}: ${(e as Error).message}`)
            }
        }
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
                display: 'flex',
                flexDirection: 'column',
                gap: CssVar.space(4),
                outline: dragging ? `2px dashed ${CssVar.uiBackground}` : 'none',
                outlineOffset: CssVar.space(2)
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
            <div style={{ display: 'flex', alignItems: 'center', gap: CssVar.space(3) }}>
                <div
                    title="アイコンを変更"
                    style={{
                        width: '64px',
                        height: '64px',
                        flexShrink: 0,
                        border: `1px dashed ${CssVar.divider}`,
                        borderRadius: CssVar.round(2),
                        cursor: 'pointer',
                        overflow: 'hidden'
                    }}
                    onClick={() => iconRef.current?.click()}
                    onDrop={(e) => {
                        e.preventDefault()
                        // 画面全体のドロップ (絵文字の追加) に流さない
                        e.stopPropagation()
                        setDragging(false)
                        uploadIcon(e.dataTransfer.files[0])
                    }}
                >
                    <img src={pack.iconURL} alt="" width={64} height={64} />
                </div>
                <input
                    ref={iconRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => uploadIcon(e.target.files?.[0])}
                />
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
                        <Text variant="h1" style={{ fontSize: '2.2em', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {pack.name}
                        </Text>
                        <IconButton title="名前を変更" onClick={() => setRenaming(true)}>
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                            </svg>
                        </IconButton>
                        <div style={{ flex: 1 }} />
                    </>
                )}
                <IconButton title="メニュー" style={{ anchorName: menuAnchor, flexShrink: 0 }} onClick={() => setMenuOpen(true)}>
                    ⋯
                </IconButton>
                <Popover open={menuOpen} onClose={() => setMenuOpen(false)} anchor={menuAnchor} style={{ left: 'auto', right: 'anchor(right)' }}>
                    <ListItem
                        onClick={() => {
                            setMenuOpen(false)
                            setConfirmDelete(true)
                        }}
                    >
                        パックを削除
                    </ListItem>
                </Popover>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: CssVar.space(2) }}>
                <Text variant="caption" style={{ minWidth: 0 }}>
                    {pack.url}
                </Text>
                <CopyButton text={pack.url} />
                <div style={{ flex: 1 }} />
                <Button style={{ flexShrink: 0 }} onClick={() => fileRef.current?.click()}>アップロード</Button>
                <Button
                    variant="outlined"
                    style={{ flexShrink: 0 }}
                    onClick={() => {
                        setText('')
                        setTextShortcode('')
                        setNotice('')
                        setComposing(true)
                    }}
                >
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

            {notice && !composing && <Text>{notice}</Text>}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: CssVar.space(2) }}>
                {pack.emojis.map((emoji) => (
                    <div
                        key={emoji.shortcode}
                        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: CssVar.space(1), cursor: 'pointer' }}
                        onClick={() => {
                            setSelected(emoji)
                            setSelectedShortcode(emoji.shortcode)
                        }}
                    >
                        <img src={emoji.imageURL} alt={emoji.shortcode} width={48} height={48} loading="lazy" />
                        <Text variant="caption" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            :{emoji.shortcode}:
                        </Text>
                    </div>
                ))}
            </div>

            <OverlaySurface open={composing} onClose={() => setComposing(false)}>
                <CenterDialog onBackdropClick={() => setComposing(false)}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: CssVar.space(3) }}>
                        <Text variant="h3">組み文字を作成</Text>
                        <div style={{ display: 'flex', gap: CssVar.space(3) }}>
                            <canvas
                                ref={canvasRef}
                                width={128}
                                height={128}
                                style={{
                                    width: '128px',
                                    height: '128px',
                                    flexShrink: 0,
                                    border: `1px solid ${CssVar.divider}`,
                                    borderRadius: CssVar.round(1)
                                }}
                            />
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: CssVar.space(2) }}>
                                <TextArea autofocus value={text} placeholder={'改行で\n段を分ける'} rows={3} onChange={(e) => setText(e.target.value)} />
                                <div style={{ display: 'flex', alignItems: 'center', gap: CssVar.space(2) }}>
                                    <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
                                    <select value={font} onChange={(e) => setFont(e.target.value)}>
                                        {FONTS.map((f) => (
                                            <option key={f}>{f}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                        </div>
                        <Text variant="caption">shortcode (a-z 0-9 _)</Text>
                        <TextField value={textShortcode} onChange={(e) => setTextShortcode(e.target.value)} />
                        {notice && <Text>{notice}</Text>}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: CssVar.space(2) }}>
                            <Button variant="text" onClick={() => setComposing(false)}>
                                キャンセル
                            </Button>
                            <Button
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
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: CssVar.space(3) }}>
                            <img src={selected.imageURL} alt={selected.shortcode} width={128} height={128} />
                            <TextField value={selectedShortcode} placeholder="shortcode" onChange={(e) => setSelectedShortcode(e.target.value)} />
                            <div style={{ display: 'flex', gap: CssVar.space(2), alignSelf: 'flex-end' }}>
                                <Button
                                    variant="outlined"
                                    onClick={() =>
                                        api(`${packPath}/emojis/${selected.shortcode}`, { method: 'DELETE' }).then(() => {
                                            setSelected(undefined)
                                            return reload()
                                        })
                                    }
                                >
                                    削除
                                </Button>
                                <Button
                                    disabled={selectedShortcode === selected.shortcode}
                                    onClick={() =>
                                        api(
                                            `${packPath}/emojis/${selected.shortcode}`,
                                            json('PATCH', { shortcode: selectedShortcode })
                                        ).then(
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

            <Confirm
                open={confirmDelete}
                onClose={() => setConfirmDelete(false)}
                title="このパックを削除しますか?"
                description="絵文字の画像もすべて削除されます"
                confirmText="削除"
                cancelText="キャンセル"
                onConfirm={() =>
                    void api(packPath, { method: 'DELETE' })
                        .then(reloadPacks)
                        .then(() => props.navigate('/'))
                }
            />
        </div>
    )
}
