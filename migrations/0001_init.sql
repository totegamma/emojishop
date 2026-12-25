-- @concrnt/auth-client の AuthStore。要求ごとの行と別端末フローの結果
CREATE TABLE login_store (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    expires_at INTEGER NOT NULL -- UNIX 秒
);

CREATE TABLE login_session (
    token TEXT PRIMARY KEY,
    ccid TEXT NOT NULL,
    expires_at INTEGER NOT NULL -- UNIX 秒
);

-- 公開先は R2 の <owner>/<id>/emojis.json
CREATE TABLE pack (
    owner TEXT NOT NULL, -- CCID
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (owner, id)
);

-- 並びは rowid (追加順)。画像は R2 の <owner>/<pack_id>/<shortcode>.png
CREATE TABLE emoji (
    owner TEXT NOT NULL,
    pack_id TEXT NOT NULL,
    shortcode TEXT NOT NULL,
    PRIMARY KEY (owner, pack_id, shortcode)
);
