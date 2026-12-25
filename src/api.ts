export interface Emoji {
    shortcode: string
    imageURL: string
}

export interface PackSummary {
    id: string
    name: string
    iconURL: string
    count: number
    emojis: Emoji[]
}

export interface Pack {
    id: string
    name: string
    url: string
    iconURL: string
    emojis: Emoji[]
}

export const api = async <T = void,>(path: string, init?: RequestInit): Promise<T> => {
    const res = await fetch(path, init)
    if (!res.ok) throw new Error(((await res.json()) as { message: string }).message)
    return (res.status === 204 ? undefined : await res.json()) as T
}

export const json = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
})

// 128x128 の枠に収めて中央に置いた PNG にする
export const toPng128 = async (file: Blob): Promise<Blob> => {
    const bitmap = await createImageBitmap(file)
    const canvas = new OffscreenCanvas(128, 128)
    const scale = Math.min(128 / bitmap.width, 128 / bitmap.height)
    const w = bitmap.width * scale
    const h = bitmap.height * scale
    canvas.getContext('2d')!.drawImage(bitmap, (128 - w) / 2, (128 - h) / 2, w, h)
    return canvas.convertToBlob({ type: 'image/png' })
}
