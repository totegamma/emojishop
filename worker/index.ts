import { AuthError, ConcrntAuth, landingPage, parseAuthorizationResponse, type LoginResult } from '@concrnt/auth-client'

const SESSION_TTL = 60 * 60 * 24 * 30
const MAX_PACKS = 30
const MAX_EMOJIS = 2000
const MAX_IMAGE_BYTES = 256 * 1024

const PACK_ID = /^[a-z0-9_]{1,32}$/
const SHORTCODE = /^[a-z0-9_]{1,64}$/

// PNG 以外は中身を見ず、容量だけ確かめる
const EXT: Record<string, string> = { 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' }

const CORS = { 'Access-Control-Allow-Origin': '*' }

// PNG シグネチャと IHDR の幅・高さ
const isPng128 = (body: ArrayBuffer) => {
    const view = new DataView(body)
    return (
        body.byteLength >= 24 &&
        body.byteLength <= MAX_IMAGE_BYTES &&
        view.getUint32(0) === 0x89504e47 &&
        view.getUint32(4) === 0x0d0a1a0a &&
        view.getUint32(16) === 128 &&
        view.getUint32(20) === 128
    )
}

const error = (status: number, message: string) => Response.json({ message }, { status })

export default {
    async fetch(request, env) {
        const url = new URL(request.url)
        const method = request.method
        const path = url.pathname
        const db = env.DB
        const now = Math.floor(Date.now() / 1000)

        // ローカル開発では R2 に公開ドメインが無いので、PUBLIC_BASE をここに向ける
        if (method === 'GET' && path.startsWith('/images/')) {
            const object = await env.BUCKET.get(path.slice('/images/'.length))
            if (!object) return error(404, 'not found')
            // sandbox が無いと、直接開かれた SVG のスクリプトがこのオリジン (= ログイン中の API) で動く
            return new Response(object.body, { headers: { 'Content-Type': object.httpMetadata!.contentType!, 'Content-Security-Policy': 'sandbox' } })
        }

        // ログイン (CIP-17)
        const auth = new ConcrntAuth({
            origin: url.origin,
            store: {
                put: async (key, value, expiresAt) => {
                    await db.batch([
                        db.prepare('DELETE FROM login_store WHERE expires_at <= ?').bind(now),
                        db.prepare('INSERT OR REPLACE INTO login_store (key, value, expires_at) VALUES (?, ?, ?)').bind(key, value, expiresAt)
                    ])
                },
                get: async (key) =>
                    (await db.prepare('SELECT value FROM login_store WHERE key = ? AND expires_at > ?').bind(key, now).first<{ value: string }>())
                        ?.value ?? null,
                consume: async (key) =>
                    (
                        await db
                            .prepare('DELETE FROM login_store WHERE key = ? AND expires_at > ? RETURNING value')
                            .bind(key, now)
                            .first<{ value: string }>()
                    )?.value ?? null
            }
        })

        const deliver = async (result: LoginResult): Promise<Response> => {
            if (result.status !== 'ok') return Response.json({ status: 'denied', callbackURL: '/' })
            const token = crypto.randomUUID()
            await db.batch([
                db.prepare('DELETE FROM login_session WHERE expires_at <= ?').bind(now),
                db
                    .prepare('INSERT INTO login_session (token, ccid, name, picture, expires_at) VALUES (?, ?, ?, ?, ?)')
                    .bind(token, result.claims.sub, result.claims.name ?? null, result.claims.picture ?? null, now + SESSION_TTL)
            ])
            return Response.json(
                { status: 'ok', callbackURL: '/' },
                { headers: { 'Set-Cookie': `sid=${token}; Path=/; Max-Age=${SESSION_TTL}; HttpOnly; Secure; SameSite=Lax` } }
            )
        }

        try {
            if (method === 'POST' && path === '/api/login/start') return Response.json(await auth.start())

            if (path === '/auth/callback') {
                if (method === 'POST') {
                    await auth.receivePost(parseAuthorizationResponse(await request.formData()))
                    return new Response(null, { status: 204, headers: CORS })
                }
                if (method === 'GET')
                    return landingPage({
                        exchangeUrl: '/api/login/exchange',
                        callbackURL: '/',
                        texts: { title: 'Concrnt でログイン', working: 'ログインしています…', denied: 'ログインが拒否されました', back: '戻る' }
                    })
            }

            // cookie を発行する 2 つは JSON だけを受ける。form を受けると cross-site の <form> で他人としてログインさせられる
            if (method === 'POST' && (path === '/api/login/exchange' || path === '/api/login/status')) {
                if (!/^application\/json\b/i.test(request.headers.get('Content-Type') ?? '')) return error(415, 'application/json required')
                const body = await request.json<Record<string, unknown>>()
                if (path === '/api/login/exchange') return deliver(await auth.exchange(parseAuthorizationResponse(body)))
                const result = await auth.pollResult(String(body.pollToken))
                return result ? deliver(result) : Response.json({ status: 'pending' })
            }
        } catch (e) {
            if (e instanceof AuthError) return Response.json({ code: e.code, message: e.message }, { status: e.status, headers: CORS })
            throw e
        }

        // ここから先はログイン必須
        const sid = request.headers.get('Cookie')?.match(/(?:^|; )sid=([^;]+)/)?.[1]
        const session = sid
            ? await db
                  .prepare('SELECT ccid, name, picture FROM login_session WHERE token = ? AND expires_at > ?')
                  .bind(sid, now)
                  .first<{ ccid: string; name: string | null; picture: string | null }>()
            : null
        if (!session) return error(401, 'not logged in')
        const ccid = session.ccid
        // emojis.worldfile.cc は same-site なので、そこで開かれた SVG からの POST には cookie が付く
        if (method !== 'GET' && request.headers.get('Origin') !== url.origin) return error(403, 'cross-origin request')

        if (method === 'GET' && path === '/api/me') return Response.json(session)

        if (method === 'POST' && path === '/api/logout') {
            await db.prepare('DELETE FROM login_session WHERE token = ?').bind(sid).run()
            return new Response(null, { status: 204, headers: { 'Set-Cookie': 'sid=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' } })
        }

        // 公開物は R2 (emojis.worldfile.cc) に <ccid>/<pack>/emojis.json と <ccid>/<pack>/<shortcode>.<ext> で置く。
        // アイコンは shortcode に使えない - を含む名前にして絵文字と衝突させない
        const iconURL = (packId: string, icon: number, first?: { shortcode: string; ext: string }) =>
            icon
                ? `${env.PUBLIC_BASE}/${ccid}/${packId}/pack-icon.png?v=${icon}`
                : first
                  ? imageURL(packId, first)
                  : `${url.origin}/pack-icon.svg`
        const imageURL = (packId: string, e: { shortcode: string; ext: string }) => `${env.PUBLIC_BASE}/${ccid}/${packId}/${e.shortcode}.${e.ext}`

        const publish = async (packId: string) => {
            const [pack, emojis] = await db.batch<{ name: string; icon: number } & { shortcode: string; ext: string }>([
                db.prepare('SELECT name, icon FROM pack WHERE owner = ? AND id = ?').bind(ccid, packId),
                db.prepare('SELECT shortcode, ext FROM emoji WHERE owner = ? AND pack_id = ? ORDER BY rowid').bind(ccid, packId)
            ])
            await env.BUCKET.put(
                `${ccid}/${packId}/emojis.json`,
                JSON.stringify({
                    name: pack.results[0].name,
                    iconURL: iconURL(packId, pack.results[0].icon, emojis.results[0]),
                    emojis: emojis.results.map((e) => ({ shortcode: e.shortcode, imageURL: imageURL(packId, e) }))
                }),
                { httpMetadata: { contentType: 'application/json' } }
            )
        }

        if (path === '/api/packs') {
            if (method === 'GET') {
                const [packs, previews] = await db.batch<{ id: string; name: string; icon: number } & { pack_id: string; shortcode: string; ext: string }>([
                    db.prepare('SELECT id, name, icon FROM pack WHERE owner = ? ORDER BY rowid').bind(ccid),
                    db
                        .prepare(
                            `SELECT pack_id, shortcode, ext FROM (
                                SELECT pack_id, shortcode, ext, ROW_NUMBER() OVER (PARTITION BY pack_id ORDER BY rowid) AS n FROM emoji WHERE owner = ?
                            ) WHERE n <= 8`
                        )
                        .bind(ccid)
                ])
                return Response.json(
                    packs.results.map((p) => {
                        const emojis = previews.results.filter((e) => e.pack_id === p.id)
                        return {
                            id: p.id,
                            name: p.name,
                            url: `${env.PUBLIC_BASE}/${ccid}/${p.id}/emojis.json`,
                            iconURL: iconURL(p.id, p.icon, emojis[0]),
                            emojis: emojis.map((e) => ({ shortcode: e.shortcode, imageURL: imageURL(p.id, e) }))
                        }
                    })
                )
            }
            if (method === 'POST') {
                const { id, name } = await request.json<{ id: unknown; name: unknown }>()
                if (typeof id !== 'string' || !PACK_ID.test(id)) return error(400, 'ID は a-z 0-9 _ の 1〜32 文字で指定してください')
                if (typeof name !== 'string' || name.length < 1 || name.length > 64) return error(400, 'パック名は 1〜64 文字で指定してください')
                const { meta } = await db
                    .prepare('INSERT INTO pack (owner, id, name) SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM pack WHERE owner = ?) < ? ON CONFLICT DO NOTHING')
                    .bind(ccid, id, name, ccid, MAX_PACKS)
                    .run()
                if (meta.changes === 0) return error(409, `ID が重複しているか、パックが ${MAX_PACKS} 個に達しています`)
                await publish(id)
                return new Response(null, { status: 204 })
            }
        }

        const packRoute = path.match(/^\/api\/packs\/([^/]+)(?:\/(icon)|\/emojis\/([^/]+))?$/)
        if (!packRoute) return error(404, 'not found')
        const packId = packRoute[1]
        const shortcode = packRoute[3]
        const pack = await db.prepare('SELECT name, icon FROM pack WHERE owner = ? AND id = ?').bind(ccid, packId).first<{ name: string; icon: number }>()
        if (!pack) return error(404, 'not found')

        if (packRoute[2]) {
            if (method !== 'PUT') return error(405, 'method not allowed')
            const body = await request.arrayBuffer()
            if (!isPng128(body)) return error(400, '128x128 の PNG だけアップロードできます')
            await env.BUCKET.put(`${ccid}/${packId}/pack-icon.png`, body, { httpMetadata: { contentType: 'image/png' } })
            await db.prepare('UPDATE pack SET icon = ? WHERE owner = ? AND id = ?').bind(now, ccid, packId).run()
            await publish(packId)
            return new Response(null, { status: 204 })
        }

        if (shortcode === undefined) {
            if (method === 'GET') {
                const { results } = await db
                    .prepare('SELECT shortcode, ext FROM emoji WHERE owner = ? AND pack_id = ? ORDER BY rowid')
                    .bind(ccid, packId)
                    .all<{ shortcode: string; ext: string }>()
                return Response.json({
                    id: packId,
                    name: pack.name,
                    url: `${env.PUBLIC_BASE}/${ccid}/${packId}/emojis.json`,
                    iconURL: iconURL(packId, pack.icon, results[0]),
                    emojis: results.map((e) => ({ shortcode: e.shortcode, imageURL: imageURL(packId, e) }))
                })
            }
            if (method === 'PATCH') {
                const { name } = await request.json<{ name: unknown }>()
                if (typeof name !== 'string' || name.length < 1 || name.length > 64) return error(400, 'パック名は 1〜64 文字で指定してください')
                await db.prepare('UPDATE pack SET name = ? WHERE owner = ? AND id = ?').bind(name, ccid, packId).run()
                await publish(packId)
                return new Response(null, { status: 204 })
            }
            if (method === 'DELETE') {
                const { results } = await db.prepare('SELECT shortcode, ext FROM emoji WHERE owner = ? AND pack_id = ?').bind(ccid, packId).all<{ shortcode: string; ext: string }>()
                const keys = [`${ccid}/${packId}/emojis.json`, `${ccid}/${packId}/pack-icon.png`, ...results.map((e) => `${ccid}/${packId}/${e.shortcode}.${e.ext}`)]
                // R2 の一括削除は 1 回 1000 キーまで
                for (let i = 0; i < keys.length; i += 1000) await env.BUCKET.delete(keys.slice(i, i + 1000))
                await db.batch([
                    db.prepare('DELETE FROM emoji WHERE owner = ? AND pack_id = ?').bind(ccid, packId),
                    db.prepare('DELETE FROM pack WHERE owner = ? AND id = ?').bind(ccid, packId)
                ])
                return new Response(null, { status: 204 })
            }
            return error(405, 'method not allowed')
        }

        if (method === 'PUT') {
            if (!SHORTCODE.test(shortcode)) return error(400, 'shortcode は a-z 0-9 _ の 1〜64 文字で指定してください')
            const type = request.headers.get('Content-Type') ?? ''
            const ext = EXT[type]
            if (!ext) return error(400, 'PNG・GIF・WebP・SVG だけアップロードできます')
            const body = await request.arrayBuffer()
            if (body.byteLength > MAX_IMAGE_BYTES) return error(400, '画像は 256KB 以下にしてください')
            if (ext === 'png' && !isPng128(body)) return error(400, 'PNG は 128x128 にしてください')
            const { meta } = await db
                .prepare(
                    'INSERT INTO emoji (owner, pack_id, shortcode, ext) SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM emoji WHERE owner = ? AND pack_id = ?) < ? ON CONFLICT DO NOTHING'
                )
                .bind(ccid, packId, shortcode, ext, ccid, packId, MAX_EMOJIS)
                .run()
            if (meta.changes === 0) return error(409, `shortcode が重複しているか、絵文字が ${MAX_EMOJIS} 個に達しています`)
            await env.BUCKET.put(`${ccid}/${packId}/${shortcode}.${ext}`, body, { httpMetadata: { contentType: type } })
            await publish(packId)
            return new Response(null, { status: 204 })
        }
        if (method === 'PATCH') {
            const body = await request.json<{ shortcode: unknown }>()
            if (typeof body.shortcode !== 'string' || !SHORTCODE.test(body.shortcode))
                return error(400, 'shortcode は a-z 0-9 _ の 1〜64 文字で指定してください')
            const renamed = await db
                .prepare('UPDATE OR IGNORE emoji SET shortcode = ? WHERE owner = ? AND pack_id = ? AND shortcode = ? RETURNING ext')
                .bind(body.shortcode, ccid, packId, shortcode)
                .first<{ ext: string }>()
            if (!renamed) return error(409, 'shortcode が重複しています')
            // R2 にリネームは無い
            const key = `${ccid}/${packId}/${shortcode}.${renamed.ext}`
            const object = await env.BUCKET.get(key)
            await env.BUCKET.put(`${ccid}/${packId}/${body.shortcode}.${renamed.ext}`, await object!.arrayBuffer(), { httpMetadata: object!.httpMetadata })
            await env.BUCKET.delete(key)
            await publish(packId)
            return new Response(null, { status: 204 })
        }
        if (method === 'DELETE') {
            const deleted = await db
                .prepare('DELETE FROM emoji WHERE owner = ? AND pack_id = ? AND shortcode = ? RETURNING ext')
                .bind(ccid, packId, shortcode)
                .first<{ ext: string }>()
            if (!deleted) return error(404, 'not found')
            await env.BUCKET.delete(`${ccid}/${packId}/${shortcode}.${deleted.ext}`)
            await publish(packId)
            return new Response(null, { status: 204 })
        }
        return error(405, 'method not allowed')
    }
} satisfies ExportedHandler<Env>
