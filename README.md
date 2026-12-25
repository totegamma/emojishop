# emojishop

concrnt 向けの emojipack を作って公開するサイト。Cloudflare Workers + D1 + R2。

- `worker/index.ts` — API と Concrnt ログイン (CIP-17)。公開物は R2 バケット `concrnt-emojis` (`emojis.worldfile.cc`) の
  `<ccid>/<pack>/emojis.json` と `<ccid>/<pack>/<shortcode>.png` に書き出す
- `src/` — 画面 (ログイン / パック一覧 / 作成 / 編集)。リサイズと組み文字の描画はブラウザで行い、128x128 の PNG だけを送る
- `migrations/` — D1 のスキーマ

```sh
pnpm dev
pnpm build
pnpm deploy
```

D1 のマイグレーションは `cf d1 migrations apply <database-id>` (ローカルは `--local`)。database ID は `cloudflare.config.ts` の `bindings.d1` にある。
