CREATE TABLE daily_stock_returns (
    ticker           VARCHAR(32) NOT NULL REFERENCES tracked_tickers(ticker) ON DELETE CASCADE,
    price_date       DATE NOT NULL,
    return_full_time NUMERIC(12, 6) NULL,
    return_30y       NUMERIC(12, 6) NULL,
    return_10y       NUMERIC(12, 6) NULL,
    calculated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (ticker, price_date)
);

CREATE INDEX idx_daily_stock_returns_ticker_date_desc
    ON daily_stock_returns (ticker, price_date DESC);

-- Existing tickers were backfilled with a limited history window; reset the marker
-- so the next sync run loads all available history.
UPDATE tracked_tickers SET history_backfilled_at = NULL;
