CREATE TABLE tracked_tickers (
    ticker                VARCHAR(32) PRIMARY KEY,
    currency              VARCHAR(10) NOT NULL DEFAULT 'USD',
    active                BOOLEAN NOT NULL DEFAULT TRUE,
    history_backfilled_at TIMESTAMPTZ NULL,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE daily_stock_prices (
    ticker      VARCHAR(32) NOT NULL REFERENCES tracked_tickers(ticker) ON DELETE CASCADE,
    price_date  DATE NOT NULL,
    close_price NUMERIC(19, 6) NOT NULL,
    currency    VARCHAR(10) NOT NULL DEFAULT 'USD',
    provider    VARCHAR(64) NOT NULL,
    fetched_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (ticker, price_date)
);

CREATE INDEX idx_daily_stock_prices_ticker_date_desc
    ON daily_stock_prices (ticker, price_date DESC);
