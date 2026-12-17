
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS portfolio_template varchar(10),
  ADD COLUMN IF NOT EXISTS portfolio_quote varchar(160),
  ADD COLUMN IF NOT EXISTS portfolio_accent smallint,
  ADD COLUMN IF NOT EXISTS contact_email varchar(120),
  ADD COLUMN IF NOT EXISTS link_github varchar(200),
  ADD COLUMN IF NOT EXISTS link_linkedin varchar(200),
  ADD COLUMN IF NOT EXISTS link_instagram varchar(200),
  ADD COLUMN IF NOT EXISTS link_website varchar(200);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_portfolio_template_check'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_portfolio_template_check
      CHECK (
        portfolio_template IS NULL OR
        portfolio_template IN ('glass', 'grunge', 'arctic')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'users_portfolio_accent_check'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_portfolio_accent_check
      CHECK (
        portfolio_accent IS NULL OR
        portfolio_accent BETWEEN 0 AND 5
      );
  END IF;
END $$;
