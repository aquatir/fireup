-- Annualized returns (CAGR) are stored as decimals and may legitimately exceed 1.0
-- (e.g. 1.5 = 150%). Only returns below -100% are impossible for positive prices.
ALTER TABLE daily_stock_returns
    ADD CONSTRAINT chk_daily_stock_returns_full_time_min
        CHECK (return_full_time IS NULL OR return_full_time >= -1),
    ADD CONSTRAINT chk_daily_stock_returns_30y_min
        CHECK (return_30y IS NULL OR return_30y >= -1),
    ADD CONSTRAINT chk_daily_stock_returns_10y_min
        CHECK (return_10y IS NULL OR return_10y >= -1);

COMMENT ON COLUMN daily_stock_returns.return_full_time
    IS 'Annualized return (CAGR) decimal; may exceed 1.0 (e.g. 1.5 = 150%).';
COMMENT ON COLUMN daily_stock_returns.return_30y
    IS 'Annualized return (CAGR) decimal; may exceed 1.0 (e.g. 1.5 = 150%).';
COMMENT ON COLUMN daily_stock_returns.return_10y
    IS 'Annualized return (CAGR) decimal; may exceed 1.0 (e.g. 1.5 = 150%).';
