export interface Emoji {
    shortcode: string
    imageURL: string
}

export interface Pack {
    id: string
    name: string
    url: string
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
