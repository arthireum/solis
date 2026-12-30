# MemeLab 4

**[Open MemeLab](https://arthireum.github.io/solis/)**

MemeLab lets you practice trading Solana memecoins with **$10,000 in paper cash**. There is no wallet connection, key entry, signing, deposit or transaction submission. The optional public address viewer can only read on-chain activity.

## Quick start

Open the hosted terminal for live prices. To run your own copy, extract the whole archive and use **Node.js 18.17 or newer**. The build has no external package dependencies. On Windows, double-click `Start-MemeLab.cmd`. On any platform run the following command from the project folder.

```sh
npm run dev
```

Open [MemeLab on this computer](http://127.0.0.1:8787/) in a browser. The local server only listens on this computer. Keep the terminal open during practice and press Ctrl+C to stop it. It rebuilds on refresh after you edit a worker source file.

For offline use, open **MemeLab-Demo.html** from the portable ZIP in a desktop browser. That file includes the chart library, sample coins, sounds and artwork. The hosted **Demo market** option uses the same simulator. Some browsers restrict saving data for local files. Use the local server if this happens.

## The website

GitHub Pages serves the `docs` folder of the `main` branch at [arthireum.github.io/solis](https://arthireum.github.io/solis/). After changing anything under `worker/`, rebuild that folder, then commit and push. GitHub puts the new version online within a few minutes.

```sh
npm run pages
```

To set this up in a copy of the repository, put your own address into the `pages` script in `package.json`. Then open **Settings → Pages**, choose **Deploy from a branch**, and pick `main` and `/docs`.

For any other web host, run `npm run site -- --url https://your-address.example/` and upload the `dist/site` folder. It is plain files and works at any address or inside a sub-folder. No server has to run behind it.

Three things work differently without a server:

- Each visitor's browser asks the price providers itself, so every visitor has their own request limit and the providers see their IP address.
- Holder lists, exact launch-curve readings and the wallet viewer use public Solana endpoints. Those often refuse websites, so this information comes and goes.
- The AI buttons are off, because an AI key must never be put in a web page. Copying the research prompt still works.

## First trade

1. Choose **Live market** for public Solana data or **Demo market** for simulated prices. The two portfolios are separate.
2. Pick a coin from Markets or Discover. You can also press `/` and paste the full mint address. Check the pool, price, liquidity and quote age.
3. Tap an amount under **Instant trade** and it fills right away: $100, $500, $1K or $2.5K to buy, 25, 50, 75 or 100% to sell. On a phone the same buttons sit under your thumb, below the chart. The pencil opens a keypad for any other amount, and the ticket on a computer has limit orders, SOL sizing and presets. Change the button amounts in **Preferences**.
4. Use **Scenarios** on a market buy to see estimated costs and how a later sale could change the result. **Max** checks paper cash, fees, position size and available depth. The estimate can change before the order fills.
5. Open **Portfolio** for holdings, realized results and paper cash. **Activity** lists paper orders, alerts and fills. Desktop shortcuts are under `?`. Sound, reduced motion, execution delay, presets and backup controls are in **Preferences**.

## Reading the chart

- **Your own trades are part of the chart.** A buy lifts the newest candle by what the pool's formula gives for that amount, and a sale drops it. The bigger the order and the thinner the pool, the bigger the candle. **B** and **S** bubbles mark your fills, a dashed line marks your average cost, and the words "from you" show how much of the price is your own doing. The move fades as other people trade.
- **Market cap or price.** The chart, the header and the lists start on market cap, because $118K is easier to read than $0.000118. The **MC | Price** switch beside the big number changes it.
- **1, 5, 15 and 30 second candles** sit beside the usual ones. In the live market they are built from single trades, so they reach back only as far as the list of recent trades. The grey part before that is an estimate.
- **Small tags with a dollar amount** mark large trades by other people. Tap one, or one of your own bubbles, to read it.
- Drag a stop, target, order or alert line to move it. Right-click, or press and hold on a phone, to act on a price.

MemeLab looks at the device and picks a phone, tablet or computer layout by itself. **Preferences → Appearance** shows which one it chose.

## Prices and fills

| What you see | Source and limits |
| --- | --- |
| Prices, pool depth and search | DEX Screener and GeckoTerminal. The coin on screen is normally requested about every two seconds. |
| Discovery and launches | GeckoTerminal, Jupiter and DEX Screener lists. PumpPortal can stream launches while the launch screen is visible. Boosts are paid listings. |
| Candles and recent trades | GeckoTerminal or configured CoinGecko access. When candles are refused or late, the chart builds them from the trades and quotes this page has seen, so your own trades always show. The grey outline before that is an estimate drawn from the reported 5 minute, 1, 6 and 24 hour changes, is labelled as one, and is replaced as soon as real candles arrive. |
| Token evidence | Jupiter, Solana RPC, GeckoTerminal and RugCheck. Missing information is marked unknown. Launch-curve depth may be estimated. |
| Demo market | Local synthetic trades and liquidity. Every price move comes from a simulated trade, large ones included, so busy coins never stand still. No live trades or price marks cross between portfolios. |

Public endpoints can be delayed, rate-limited or unavailable. The data indicator reports the age of the response, which can differ from the time of the last on-chain trade. By default the browser may contact providers directly. Disable this under Preferences → Data to use the server route.

On a first visit with no saved account or selected token, a failed or slow discovery request can open the labelled demo. Choose **Live market** to retry. Opening `/?market=live` explicitly keeps the live feed selected, even during an outage.

- New portfolios start with no impact limit, so any amount up to your cash fills, however far it moves the price. Set a limit under **Preferences → Order presets**. A limit you chose in an earlier version is kept.
- Market orders normally request a fresh quote before filling. Impact, fees, an optional wait and adverse price movement can change or block the result. A quote over 35 seconds old cannot fill an order. SOL sizing pauses without a recent conversion price. If the conversion price is unavailable, USD estimates exclude the simulated network fee.
- The model uses half of reported pool liquidity or the virtual reserves of a launch curve. **My price impact** adds a temporary local price move to the chart. It fades with volume and never moves the real market. Disable it under Indicators to see the underlying prices only. Alerts, automatic exits and profit marks use the underlying market.
- Scenarios estimate the proceeds of a future sale after your own impact fades. They assume constant-product reserves and fixed fee settings. They cannot predict fills, tax tokens, routing, bots or outages.
- Orders, automatic exits and alerts only run while the page is open and the browser lets it run. A suspended tab can miss moves. Missed orders are never filled retroactively. Replay uses a separate $1,000 practice session.

## Backups and migration

Your browser saves the live paper ledger under `memelab-v1` and demo under `memelab-practice-v3`. A new site address, device or browser starts with its own portfolio. To move an earlier account, export its JSON backup from **Preferences → Data**, select **Live market** in this version and restore the file. Restore replaces the selected local account after confirmation. Save a backup first if you want to keep both. New backups identify the market they belong to.

## Development

| Command | Result |
| --- | --- |
| `npm run dev` | Runs the live worker on loopback. |
| `npm run demo` | Runs the demo locally with live API routes disabled. |
| `npm test` | Runs the 77 build, chart, market data, ledger and standalone site checks with mocked providers. |
| `npm run preview` | Writes the standalone demo to `dist/preview.html`. |
| `npm run pages` | Writes the website to `docs` for GitHub Pages. |
| `npm run site` | Writes the website to `dist/site` for any other host. |
| `npm run build` | Assembles `worker/index.js` and writes the deployable worker to `dist/server/index.js`. |
| `npm run validate` | Checks the hosting manifest and imports the built worker. |

Edit `worker/api.js` for server routes, `worker/market.js` for normalized market data, and `worker/ui/` for browser logic, styles or artwork. The scripts in `worker/ui/js/` share a single scope in filename order. `05-device.js` decides which device this is, `10-ledger.js` contains the fill model, `35-feed.js` merges trades and quotes, and `40-chart.js` draws the chart. `6-terminal.css` and `7-layout.css` contain the terminal and responsive rules, and `8-coin-phone.css` contains the coin page on a phone. Asset notices are in `worker/ui/assets/LICENSES.md`.

The portable archive uses a placeholder in `.openai/hosting.json`. Supply your own project ID if deploying through Sites. On a compatible Worker host, use the generated ESM fetch handler. Keep the loopback development server local.

Public feeds work without an account. A free CoinGecko demo key in `COINGECKO_API_KEY` makes live candles steadier, because the shared public limit is small. The optional environment variables are listed in `.env.example`. Configure private keys only in your host's secret settings. The optional research API requires server keys, model names and an allowed authenticated owner. The copyable research prompt works without these. No keys are included in the portable project.
