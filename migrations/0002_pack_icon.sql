-- アイコンをアップロードした時刻 (UNIX 秒)。0 は未設定で、先頭の絵文字をアイコンにする。URL の ?v= に載せてキャッシュを切り替える
ALTER TABLE pack ADD COLUMN icon INTEGER NOT NULL DEFAULT 0;
