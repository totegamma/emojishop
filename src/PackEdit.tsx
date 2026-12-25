import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, CenterDialog, Confirm, CopyButton, CssVar, Divider, OverlaySurface, Text, TextArea, TextField } from '@concrnt/ui'
import { api, json, toPng128, type Emoji, type Pack } from './api.ts'

const FONTS = ['sans-serif', 'serif', 'monospace', 'cursive']

export const PackEdit = (props: { id: string; navigate: (to: string) => void; reloadPacks: () => Promise<void> }) => {
    const [pack, setPack] = useState<Pack>()
    const [name, setName] = useState('')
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

    // canvas は pack の取得後にマウントされる
    const loaded = pack !== undefined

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
    }, [text, color, font, loaded])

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
                <TextField
                    value={name}
                    placeholder="パック名"
                    onChange={(e) => setName(e.target.value)}
                    onBlur={() => {
                        if (name === pack.name) return
                        api(packPath, json('PATCH', { name })).then(reload, (e: Error) => setNotice(e.message))
                    }}
                />
                <Button variant="outlined" style={{ flexShrink: 0 }} onClick={() => setConfirmDelete(true)}>
                    削除
                </Button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: CssVar.space(1) }}>
                <Text variant="caption" style={{ flex: 1 }}>
                    {pack.url}
                </Text>
                <CopyButton text={pack.url} />
            </div>

            {notice && <Text>{notice}</Text>}

            <Divider />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text variant="h3">絵文字 ({pack.emojis.length}/2000)</Text>
                <Button onClick={() => fileRef.current?.click()}>画像を追加</Button>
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
            <Text variant="caption">画像をこの画面にドラッグ&ドロップしても追加できます。128x128 に縮小され、ファイル名が shortcode になります</Text>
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

            <Divider />

            <Text variant="h3">組み文字を作る</Text>
            <div style={{ display: 'flex', gap: CssVar.space(4), flexWrap: 'wrap' }}>
                <canvas
                    ref={canvasRef}
                    width={128}
                    height={128}
                    style={{ width: '128px', height: '128px', border: `1px solid ${CssVar.divider}`, borderRadius: CssVar.round(1) }}
                />
                <div style={{ flex: 1, minWidth: '240px', display: 'flex', flexDirection: 'column', gap: CssVar.space(2) }}>
                    <TextArea value={text} placeholder={'改行で\n段を分ける'} rows={3} onChange={(e) => setText(e.target.value)} />
                    <div style={{ display: 'flex', alignItems: 'center', gap: CssVar.space(2) }}>
                        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
                        <select value={font} onChange={(e) => setFont(e.target.value)}>
                            {FONTS.map((f) => (
                                <option key={f}>{f}</option>
                            ))}
                        </select>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: CssVar.space(2) }}>
                        <TextField value={textShortcode} placeholder="shortcode" onChange={(e) => setTextShortcode(e.target.value)} />
                        <Button
                            disabled={text.trim().length === 0 || textShortcode.length === 0}
                            style={{ flexShrink: 0 }}
                            onClick={() =>
                                new Promise<Blob>((resolve) => canvasRef.current!.toBlob((blob) => resolve(blob!), 'image/png'))
                                    .then((png) => upload(textShortcode, png))
                                    .then(
                                        () => {
                                            setNotice('')
                                            setText('')
                                            setTextShortcode('')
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
            </div>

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
