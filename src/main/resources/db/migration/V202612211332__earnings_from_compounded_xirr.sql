UPDATE portfolio_daily_summary
SET earnings_per_day = total_value * (POWER(GREATEST(1 + xirr_annual_return, 0), 1 / 365.25) - 1);

ALTER TABLE portfolio_intraday_summary DROP COLUMN earnings_per_day;
