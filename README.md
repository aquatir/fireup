# Fireup

![Status: In Development](https://img.shields.io/badge/status-in%20development-yellow)
![Privacy: Local-First](https://img.shields.io/badge/privacy-local--first-brightgreen)
![Backend: Kotlin](https://img.shields.io/badge/backend-Kotlin-blue)
![Frontend: React + TypeScript](https://img.shields.io/badge/frontend-React%20%2B%20TypeScript-61dafb)

**Fireup** is a Financial Independence (FI) tracker and projection tool. It aims to analyze both your current assets and your future financial trajectory in one place — combining a live view of your net worth (assets, liabilities, NAV, performance metrics, and historical changes) with forward-looking FI modeling (contributions, withdrawal rates, life events, market stress tests, Monte Carlo simulations, and multi-scenario comparisons). Calculations run in the browser by default, with optional cloud sync planned.

## Planned Features

### Current Net Worth Calculator

- [x] Load public prices for popular FIRE ETFs (currently supports: SPY, VOO, VTI, VXUS, QQQ, QQQM, SCHD, SPMO)
- [ ] Add assets
- [ ] Add liabilities
- [ ] Calculate NAV from positions and current prices
- [ ] Calculate staged entry drawdowns
- [ ] Show historical changes
- [ ] Calculate TWR, MWR, Cost Basis, NAV, Dividends view, etc., recalculating automatically on asset changes

### Net Worth Projection Calculator

- [ ] Calculate expected return on 10, 30, all-time for popular FIRE tickers and project them
- [ ] Project net worth from FI target, planned withdrawal rate, monthly contributions, and asset split
- [ ] Add custom events to the projection (transfers between assets, paying off liabilities, inheritance, bonuses, ESOP appreciation, etc.)
- [ ] Extrapolate projections with common market scenarios (drawdowns, recessions, historical events such as the dot-com crisis, etc.)
- [ ] Monte Carlo simulations for different market scenarios
- [ ] Side-by-side comparison tool for different strategies on the same screen
- [ ] Parallel scenarios under a single umbrella (e.g., separate accounts for spouse, kids, etc.)

### Privacy & Sync

- [x] Browser-only calculation by default
- [ ] Optional login for cloud saving and multi-device access

## Getting Started

See [`docs/starting-app.md`](docs/starting-app.md) for prerequisites, local startup scripts, and environment variables.
