-- サイドバーに出す表示名とアイコン。Authenticator の自己申告なので表示専用
ALTER TABLE login_session ADD COLUMN name TEXT;
ALTER TABLE login_session ADD COLUMN picture TEXT;
