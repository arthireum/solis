![Solis: paper trade Solana memecoins](worker/ui/assets/preview.jpg)

# Solis

Solis lets you practice trading Solana memecoins with **$10,000 in paper cash**. There is no wallet connection, key entry, signing, deposit or transaction submission. The optional public address viewer can only read on-chain activity.

## Quick start

To run it with live prices, download the whole project and use **Node.js 18.17 or newer**. The build has no external package dependencies. On Windows, double-click `Start-Solis.cmd`. On any platform run the following command from the project folder.

```sh
npm run dev
```

Open [Solis on this computer](http://127.0.0.1:8787/) in a browser. The local server only listens on this computer. Keep the terminal open during practice and press Ctrl+C to stop it. It rebuilds on refresh after you edit a worker source file.

For offline use, open **Solis-Demo.html** in a desktop browser. That file includes the chart library, sample coins, sounds and artwork. The **Demo market** in the full version uses the same simulator. Some browsers restrict saving data for local files. Use the local server if this happens.

## Privacy and April Fools

Tap the market name at the top of the screen, or open **Preferences → Privacy & display**. On a phone, Preferences is under **More**. Each switch starts off and saves independently in this browser for both markets.

- **Hide coin names** replaces tickers and logos with stable IDs and pixel badges. Search for a visible ID including the `#`. You can still enter a ticker or address. The same ID appears in your portfolio, activity log, alerts, and result cards. The coin menu also has a shortcut.
- **April Fools** uses shorter labels such as **Markets**, **Cash**, and **Total equity**. The price source and order logic stay the same. All funds remain virtual. Result cards identify the joke.
- **Hide dollar amounts** stays separate under Appearance.

Privacy is for screen sharing. Research text and coin social links stay hidden while it is on. The CSV export uses private IDs and omits notes and addresses. Full JSON backups, copied addresses, personal notes you write, browser history, and data requests can still identify coins. Keep those private.

## The website

Run `npm run pages` to build the `docs` folder. It goes online when you switch on GitHub Pages: open **Settings → Pages**, choose **Deploy from a branch**, pick `main` and `/docs`, and press **Save**. The address is then `https://arthireum.github.io/solis/`.

After changing anything under `worker/`, rebuild that folder, then commit and push.

```sh
npm run pages
```

In a copy of the repository, or with a domain of your own, put your address into the `pages` script in `package.json` first.

For any other web host, run `npm run site -- --url https://your-address.example/` and upload the `dist/site` folder. It is plain files and works at any address or inside a sub-folder. No server has to run behind it.

Three things work differently without a server:

- Each visitor's browser asks the price providers itself, so every visitor has their own request limit and the providers see their IP address.
- Holder lists, exact launch-curve readings and the wallet viewer use public Solana endpoints. Those often refuse websites, so this information comes and goes.
- The AI buttons are off, because an AI key must never be put in a web page. Copying the research prompt still works.

## First trade

1. Choose **Live market** for public Solana data or **Demo market** for simulated prices. The two portfolios are separate.
2. Pick a coin from Markets or Discover. You can also press `/` and paste the full mint address. Check the pool, price, liquidity and quote age.
3. Tap an amount under **Instant trade** and it fills right away: $100, $500, $1K or $2.5K to buy, 25, 50, 75 or 100% to sell. On a phone the same buttons sit under your thumb, below the chart. The pencil opens a keypad for any other amount, and the ticket on a computer has limit orders, SOL sizing and automatic exits. Change the button amounts in **Preferences**. **P1, P2 and P3** each hold a slippage limit, priority fee and bribe, apart for buys and sells.
4. Use **Scenarios** on a market buy to see estimated costs and how a later sale could change the result. **Max** checks paper cash, fees, position size and available depth. The estimate can change before the order fills.
5. Open **Portfolio** for holdings, realized results and paper cash. **Activity** lists paper orders, alerts and fills. Desktop shortcuts are under `?`. Sound, reduced motion, execution delay, presets and backup controls are in **Preferences**.

## Reading the chart

- **Your own trades are part of the chart.** A buy lifts the newest candle by what the pool's formula gives for that amount, and a sale drops it. The bigger the order and the thinner the pool, the bigger the candle. **B** and **S** bubbles mark your fills, and "from you" (just "you" on a narrow phone) shows how much of the price is your own doing. The move fades as other people trade.
- **Avg entry** is the orange line: what you paid per coin on average, fees included. **Avg exit** is the light line: what you got per coin for the part you sold. The label on each shows your profit or loss, and the area between your entry and the price is green while you are up and red while you are down.
- **TP, SL, trailing stops, limit orders and alerts** each have a line with a label. Drag the label to move it, or press its × to remove it.
- **DEV** marks a trade by the wallet that launched the coin. **ATH** is the highest price the coin has reached. The small timer under the price shows when the next candle starts. **Display** turns any of these on or off.
- **Market cap or price.** The chart, the header and the lists start on market cap, because $118K is easier to read than $0.000118. The **MC | Price** switch beside the big number changes it.
- **1, 5, 15 and 30 second candles** sit beside the usual ones. In the live market they are built from single trades, so they reach back only as far as the list of recent trades. The grey part before that is an estimate.
- **Small tags with a dollar amount** mark large trades by other people. Tap one, or one of your own bubbles, to read it.
- **Round badges** with initials mark a callout by somebody. Your own have a megaphone.
- Right-click the chart, or press and hold on a phone, to place an order or an alert at that price.

## The market answers you

In the demo market other people see your orders. Some copy your buy, some sell into it. When you sell, some panic and some buy the dip. A line over the chart says who and for how much, small bubbles rise from the candle they moved, and their trades carry a tag such as **Copied you** in the trade list.

The bigger your order is for the pool, the stronger the answer. Under 0.4% of one side of the pool nobody notices. On average an answer neither helps nor hurts, and doing the same thing again and again draws less and less of one, so this is no way to make money. Turn it off with **The market reacts to me** under **Preferences**.

Nobody reacts in the live market. Real coins follow their real price, and other traders cannot see paper trades.

## Callouts

**Discover → Callouts** lists the coins people are calling out, with the price at the call, the price now and the best one since. **Top callers** ranks sixteen made-up callers by how often their coins doubled within an hour. Some are good, some are loud and late. Follow one to get a message with every new call. The megaphone next to a coin's price opens the calls on that coin, and they are marked on its chart.

You can call out a coin you hold, once an hour, from the **⋯** menu or the **Callouts** tab under the chart. Calls that run bring you followers, duds cost some. Followers buy what you call and copy your trades more often. If you call a coin and dump it right away, a third of them leave.

In the live market there are no callers. You can still call out your own coins, and Solis keeps score.

## Replay a trade

**Replay** plays one of your trades again: the candles build up, your buys and sells land on them, your profit counts along, and it ends in the result card. You find it on the message after a sale, next to **Your last trade**, in **Portfolio** and in the share window. Drag the bar to any moment, change the speed, or hide the dollar amounts with the eye.

**Make a video** records it in about 15 seconds and saves it as a video file, or opens the share menu on a phone. If a coin's old candles are no longer available, the replay draws an outline from your own trades and says so.

## Pump or dump a chart

The **admin panel** shows what happens when a coin is pumped or dumped, to the chart and to your own position. It keeps out of sight. **Press and hold the big price** for a moment to open it, or press `U`. There is also a button under **Preferences**. While it is closed nothing on the screen gives a pump away. It works in the demo market only, because real coins follow their real price.

- **Pump** and **Dump** start with one tap. Under each button is the market cap it ends at. Type an exact target instead, or press **On chart** and tap the spot where the price should go.
- **More** opens the rest. **Speed** is how long the move takes. **Then it** decides what happens next: the price stays, drifts back slowly, or snaps back like a pump and dump.
- **Whale buys** and **Whale sells** send one large order. **Crowd** changes how many people trade the coin.
- The move is made of simulated buys and sells, so the candles, the volume and the trade list all show it, like any other move.
- **Undo all** brings the coin back to where it would have been. What you did is kept in this browser, so the chart looks the same after a refresh and in other tabs.

## Your numbers

Under the buttons on a computer, and above them on a phone, are the four numbers trading apps show for every coin. **Bought** is everything you put in, **Sold** is everything you got back, **Holding** is what your coins count for at the price on screen, and **PnL** is sold plus holding, minus bought. **Sell initials** (Init on a phone) sells just enough to get back what you put in.

**Guide**, in the bar at the bottom or under **More** on a phone, explains every line, mark and number in plain words.

Solis looks at the device and picks a phone, tablet or computer layout by itself. **Preferences → Appearance** shows which one it chose.

## Prices and fills

| What you see | Source and limits |
| --- | --- |
| Prices, pool depth and search | DEX Screener and GeckoTerminal. The coin on screen is normally requested about every two seconds. |
| Discovery and launches | GeckoTerminal, Jupiter and DEX Screener lists. PumpPortal can stream launches while the launch screen is visible. Boosts are paid listings. |
| Candles and recent trades | GeckoTerminal or configured CoinGecko access. When candles are refused or late, the chart builds them from the trades and quotes this page has seen, so your own trades always show. The grey outline before that is an estimate drawn from the reported 5 minute, 1, 6 and 24 hour changes, is labelled as one, and is replaced as soon as real candles arrive. |
| Token evidence | Jupiter, Solana RPC, GeckoTerminal and RugCheck. Missing information is marked unknown. Launch-curve depth may be estimated. |
| Demo market | Local synthetic trades and liquidity. Every price move comes from a simulated trade, large ones included. Busy coins trade several times a second, and which ones are busy changes over time. No live trades or price marks cross between portfolios. |

Public endpoints can be delayed, rate-limited or unavailable. The data indicator reports the age of the response, which can differ from the time of the last on-chain trade. By default the browser may contact providers directly. Disable this under Preferences → Data to use the server route.

On a first visit with no saved account or selected token, a failed or slow discovery request can open the labelled demo. Choose **Live market** to retry. Opening `/?market=live` explicitly keeps the live feed selected, even during an outage.

- Any amount up to your cash fills, however far it moves the price. The impact is shown before you trade. Slippage only covers how far the price runs away while the order is on its way, and an order that passes it fails.
- A trade costs a 1% trading fee, plus the priority fee and bribe of the preset that is on. P1 starts with 0.001 and 0.01 SOL. Both are under **Preferences**. Automatic exits pay the same as a sell you make yourself.
- A limit order waits for its target and then trades at the market price, your own impact included.
- Market orders normally request a fresh quote before filling. Impact, fees, an optional wait and adverse price movement can change or block the result. A quote over 35 seconds old cannot fill an order. SOL sizing pauses without a recent conversion price. If the conversion price is unavailable, USD estimates exclude the simulated network fee.
- The model uses half of reported pool liquidity or the virtual reserves of a launch curve. **My price impact** adds a temporary local price move to the chart. It fades with volume and never moves the real market. Turn it off under **Display** to see the underlying prices only. Your profit follows the price on screen. **If you sell all now** shows what you would really get after your own impact and fees. Your own push never sets off your orders, exits or alerts.
- Scenarios estimate the proceeds of a future sale after your own impact fades. They assume constant-product reserves and fixed fee settings. They cannot predict fills, tax tokens, routing, bots or outages.
- Orders, automatic exits and alerts only run while the page is open and the browser lets it run. A suspended tab can miss moves. Missed orders are never filled retroactively. Replay uses a separate $1,000 practice session.

## Backups and migration

Solis was called MemeLab before version 4.2. Portfolios carry over at the same site address, and backups made under the old name still restore. The two storage names below stay as they were for that reason.

Your browser saves the live paper ledger under `memelab-v1` and demo under `memelab-practice-v3`. A new site address, device or browser starts with its own portfolio. To move an earlier account, export its JSON backup from **Preferences → Data**, select **Live market** in this version and restore the file. Restore replaces the selected local account after confirmation. Save a backup first if you want to keep both. New backups identify the market they belong to.

## The logo

The sun stands in for the O, and its middle is a command prompt. The site takes its look from it: navy `#0a0d15`, white letters, and an orange that runs from `#f45b0c` to `#f8ad17`. Orange marks what is selected or can be pressed, yellow asks for care, and green and red are kept for prices.

- `worker/ui/assets/logo.svg` is the logo as a vector, so it stays sharp at any size. The page header carries the same paths, and the chart watermark and the share picture reuse them.
- `icon.svg` is the version for browser tabs, with eight rays and no prompt, because sixteen rays blur at that size.
- The colours are at the top of `worker/ui/styles/1-base.css`.

## Development

| Command | Result |
| --- | --- |
| `npm run dev` | Runs the live worker on loopback. |
| `npm run demo` | Runs the demo locally with live API routes disabled. |
| `npm test` | Runs build, chart, crowd, display, market data, ledger and standalone site checks with mocked providers. |
| `npm run preview` | Writes the standalone demo to `dist/preview.html`. |
| `npm run pages` | Writes the website to `docs` for GitHub Pages. |
| `npm run site` | Writes the website to `dist/site` for any other host. |
| `npm run build` | Assembles `worker/index.js` and writes the deployable worker to `dist/server/index.js`. |
| `npm run validate` | Checks the hosting manifest and imports the built worker. |

Edit `worker/api.js` for server routes, `worker/market.js` for normalized market data, and `worker/ui/` for browser logic, styles or artwork. The scripts in `worker/ui/js/` share a single scope in filename order. `05-device.js` decides which device this is, `10-ledger.js` contains the fill model, `35-feed.js` merges trades and quotes, `40-chart.js` draws the chart, `56-crowd.js` tells you how the market answers, `57-callouts.js` is the callouts, and `72-replay.js` films your trades. The simulated market is in `scripts/demo/`: `mock-market.mjs` for prices and trades, `callouts.mjs` for the callers. `6-terminal.css` and `7-layout.css` contain the terminal and responsive rules, and `8-coin-phone.css` contains the coin page on a phone. Asset notices are in `worker/ui/assets/LICENSES.md`.

The portable archive uses a placeholder in `.openai/hosting.json`. Supply your own project ID if deploying through Sites. On a compatible Worker host, use the generated ESM fetch handler. Keep the loopback development server local.

Public feeds work without an account. A free CoinGecko demo key in `COINGECKO_API_KEY` makes live candles steadier, because the shared public limit is small. The optional environment variables are listed in `.env.example`. Configure private keys only in your host's secret settings. The optional research API requires server keys, model names and an allowed authenticated owner. The copyable research prompt works without these. No keys are included in the portable project.
