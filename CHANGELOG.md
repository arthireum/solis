# Changelog

## 4.6.0 (December 31, 2026)

### Replay your trades

- **Replay** plays one of your trades again. The candles build up from just before your first buy, your buys and sells land on them, your profit counts along, and it ends in the result card with its rays lighting up.
- **Make a video** saves it as a video file, or opens the share menu on a phone.
- Drag the bar to any moment, play it at half or double speed, or hide the dollar amounts.
- It works for every closed trade and for positions you still hold, with live coins too.

### The market answers you

- In the demo market other traders see your orders. They copy your buy or sell into it, and when you sell they panic or buy the dip. Small bubbles rise from the candle, a line over the chart says who and for how much, and the trade list says why somebody traded.
- The bigger your order is for the pool, the stronger the answer. A big one always gets an answer, small ones go unnoticed, and repeating the same trick wears out.
- It is fair: over many trades the answers neither help nor hurt you.

### Callouts

- **Discover → Callouts** shows what sixteen made-up callers are calling, the price then and now, and the best one since.
- **Top callers** ranks them by how often their coins doubled. Follow one to get a message with every call.
- Calls are marked on the chart, and the megaphone next to a coin's price shows who called it.
- Call out a coin you hold. Good calls bring you followers, and followers buy what you call. If you dump right after your own call, a third of them leave.
- With live coins there are no callers. Your own calls are still scored.

### Admin panel

- It is out of sight. Hold the big price for a moment or press `U` to open it. There is also a button in Preferences.
- While it is closed nothing on the screen gives a pump away: no purple line, no mark, no button.
- It is smaller, and speed, whales and the crowd are behind **More**.

### Also new

- A message when a position is up 2x, 5x, 10x and beyond, with a button to take your initials out, and one when a position has lost half and has no stop loss.
- **Since you sold** shows what the coin did after you got out.
- The guide has a page about other traders.
- A message goes away once you press its button.
- With two tabs open, the one you use always saves. Opening a coin in a background tab could make your next buy in the first tab fail.
- In the demo market the trade list shows the same market cap as the chart while your own order still pushes the price. It used to leave your push out.
- Messages no longer cover the admin panel's buttons, and moving a floating panel quickly no longer gets stuck.

## 4.5.0 (December 31, 2026)

### The demo market is busy now

- The busiest coins trade 300 to 1,000 times a minute instead of under 100, and their charts move faster, up and down. The whole market makes about 21,000 trades a minute. It was 6,000.
- Which coins are hot changes over time. Crowds arrive, pile in, take profit and leave. Whales, launches and panics each look different on the chart.
- The volume shown for a coin adds up to what people really traded, within a few percent.
- Trending mixes coins that have been around with coins that just launched.
- A **flame** in the lists shows how many trades a minute a coin gets when everyone is in it. It works with live coins too.
- Prices in the demo's lists update every second or two instead of every 9 seconds, and new launches show up within 8 seconds instead of 20 to 30. Point at the coin list or the trades and they hold still, so nothing jumps away under your mouse.
- A phone works about as hard as before, because what nobody can see is no longer drawn.

### Admin panel

- Pump the coin on screen by 50%, 2x, 5x or 10x, or dump it by 25, 50, 80 or 95%. Each button shows where the price ends up. You can also type an exact market cap or tap the spot on the chart.
- Choose how fast it goes, and what happens next: the price stays there and the market trades on, it drifts back, or it snaps back like a pump and dump.
- Send in a **whale** that buys or sells at once, or change the **crowd** from quiet to wild.
- A purple line shows where the price is heading. Afterwards the panel says how many people traded, for how much, and what it did to your own profit.
- **Back to normal** undoes everything. Candles that were already on the chart never change.
- It is the **Admin** button above the chart, or `U` on a keyboard. It works in the demo market only. Real coins follow their real price.

### Fixed

- After refreshing the page on a coin, the demo chart often stood still and only caught up every few seconds. It now follows every trade from the start.
- Refreshing the offline demo on a coin squeezed hundreds of hair-thin candles into the chart. It now opens at the normal zoom.
- On a phone, a very large profit was cut off in the position strip. It now gets the most room.
- A take profit, stop loss or limit order far from the price was nowhere on the chart. Its label now waits at the edge, with an arrow.

## 4.4.0

### Coin artwork and display settings

- Added 75 original profile pictures, 25 named market fixtures and 200 launch identities. The first 50 consecutive launches use different pictures. Missing live logos use a ticker monogram.
- Updated the navigation icons and made the phone and desktop symbols consistent.
- Added **Hide coin names** and **April Fools** to Preferences and the market picker. These display settings apply to both feeds in the same browser.
- Masked icons, names, tickers, on-screen token addresses, activity entries and result cards while private. Full JSON backups retain the original records.
- Kept the trading engine, account separation, order presets and charts unchanged.


## 4.3.0 (December 31, 2026)

### Your trade on the chart

- **Average entry and average exit lines,** each with your profit or loss on the label. They are bright from your first buy to your last sell and faint before and after. The area between your entry and the price is green while you are up and red while you are down.
- **Take profit, stop loss, trailing stop, limit order and alert lines** have labels too. Drag a label to move it. Press its × to remove it, and **Undo** if that was a mistake. Labels step aside instead of covering each other.
- **All-time high** line, and a **timer** under the price that counts down to the next candle.
- **DEV** marks for trades by the wallet that launched the coin, and marks for wallets you watch.
- A **Display** menu turns every mark, line and indicator on or off.
- Replay shows your average entry and exit for the practice trades you make there.

### Your money

- **Bought, Sold, Holding and PnL** sit right under the instant buttons on a computer and right above them on a phone.
- The position card shows average entry, average exit, the price now, what you hold, what you would get if you sold everything and how long you have been in. Take profit and stop loss are one tap each. After you sell everything it stays as **Your last trade**.
- **Sell initials** sells just enough to get back what you put in. The key is `Z` while instant trade floats over the chart.
- Portfolio tables show average entry, average exit, bought, sold and how long each trade was held.

### Orders work like the real thing

- **P1, P2 and P3** each hold slippage, priority fee and bribe, apart for buys and sells. They start at 20% and 40% slippage, 0.001 SOL priority and 0.01 SOL bribe.
- The trading fee now starts at 1%, which is normal for trading apps. Portfolios that still had the old 0.3% move to 1%. A fee you chose yourself is kept.
- Slippage is how far the price may run away while the order travels. Your own price impact is shown before you trade and never blocks an order.
- Limit orders wait for your target and then trade at the market price. Take profits and stops pay the priority fee and bribe as well.
- The trade list can show only buys, sells, large trades, the creator's trades or your own.

### Easier to follow

- **How to read the trading screen** explains every line, mark and number in plain words. Open it from **Guide** in the bar at the bottom, from **More** on a phone, or in Preferences.
- **About** in Preferences shows the version number, so you can tell which version a site is running.

### Fixed

- Profit follows the price on the screen everywhere. The header, coin list, chart label, position card and portfolio could each show a slightly different number for up to a second. They now change together.
- The amount for selling everything used the fees of the buy side.
- Starting a replay on a phone left the Display sheet open on top of the buttons.
- An alert set from the chart used the coin price even when the chart was showing market cap.
- Closing the order settings on a phone goes back to the order you were typing.
- The floating instant trade panel opens beside your position instead of on top of it.
- The daily average line (VWAP) starts again at the daily reset without drawing a jump.
- The row with the candle sizes was half hidden behind the buttons on small phones.
- Your best trade was shown in green even when it had lost money.
- The crosshair could stay behind on the chart after dragging a line with a finger.
- On a computer, messages about your trades no longer cover the chart.

### How it was tested

- 87 automated checks, 8 of them new.
- Browser runs at ten screen sizes in the three themes and both color sets, dragging and removing every kind of line, replay, keyboard trading, and 400 comparisons of the price and profit numbers shown around the page. Live mode ran against stand-in providers. The real providers were not reachable from the build machine.

## 4.2.0 (December 30, 2026)

### MemeLab is now Solis

- The new logo is redrawn as a vector and sits in the header, on the app icon, in the browser tab, on the page for missing addresses and in link previews. Point at it and the sun turns while the cursor blinks.
- The whole terminal takes its colours from the logo: navy surfaces with a faint dot grid, white text and the orange of the sun in place of lime. Warnings moved to yellow so they never look like a selection. Green and red are still only for prices.
- Its parts show up where they do something. The sun turns while data loads, the prompt marks the demo market and paper trading, page titles end in the cursor, and a faint logo sits behind the candles.
- The share picture is new. Your coin sits in the middle of the sun, and more rays light up the stronger the result. Losses light up in red, the other way round.
- The Paper and Black themes and the blue and orange price colors have matching versions.
- Portfolios, settings and backups made under the old name keep working.

### Fixed

- Background notifications show the app icon when the site runs inside a sub-folder.

## 4.1.0 (December 30, 2026)

### A website of its own

- `npm run site` writes MemeLab as plain files that any web host can serve, at any address or inside a sub-folder. No server runs behind it.
- `npm run pages` writes the same site to `docs`, which GitHub Pages serves from the main branch.
- On that site the browser asks the price providers itself. If they cannot be reached on a first visit, the demo market opens instead.
- It can be added to a phone's home screen, opens without a connection in the demo market, and shows a picture when its link is shared.
- Holder lists, launch curves and wallet activity try a second public Solana endpoint when the first one refuses, and remember which one answered.

### Fixed

- On a computer, the coin list follows your own trade at the same moment as the header. It could lag by a few seconds.
- Real candles keep loading while you flip through coins quickly. Trades and lists used to take most of the requests a provider allows per minute.
- One check for the launch lists stopped passing a day after it was written, because it compared a fixed date with the real calendar. The checks now use a fixed clock.

### How it was tested

- 77 automated checks, 7 of them new: every file the standalone site refers to is there, it brings its own content policy, and only that build carries the server routes.
- Browser runs of the standalone site inside a sub-folder: the demo at phone, tablet and computer sizes, two tabs, offline use, and live mode against stand-in providers that answer, refuse Solana data or cannot be reached. The real providers were not reachable from the build machine.

## 4.0.0 (December 30, 2026)

### Chart

- **One chart for everything.** The embedded DEX Screener page is gone. It could never show your paper trades. When the candle provider refuses or is slow, the chart now builds candles from the trades and quotes this page sees, over a grey outline that is labelled as an estimate.
- **Your trades are plain to see.** A buy lifts the newest candle by what the pool's formula gives, a sale drops it, and a label shows the size of the move. Fills are marked with **B** and **S** bubbles that stay attached to their candle.
- **1, 5, 15 and 30 second candles,** and one minute as the starting interval.
- **Large trades by other people** carry a small tag with the amount.
- Market cap is the starting unit, with an **MC | Price** switch beside the big number. Axis labels are short round numbers such as $90K and $1.05M. Charts quoted in SOL no longer carry a dollar sign.
- The newest candle glides to each new price. The volume of the newest candle comes from the trades themselves.

### Demo market

- Rebuilt around trades. Every price move is somebody buying or selling along x*y=k, so candles, trades and volume always agree, busy coins never stand still, and large orders spike or drop the candle.

### Phone, tablet and computer

- The page works out which device it is on, including iPads that introduce themselves as a Mac and laptops with a touch screen, and picks the layout.
- **Phone:** price, chart and one-tap buy and sell buttons fit on one screen, the full-screen chart keeps the buttons, and there is a sideways layout. Lists have a sparkline and a quick-buy button on every row.
- **Computer:** an instant trade panel at the top of the side column. It can still float over the chart.
- **Tablet:** the computer layout with larger targets.

### Trading

- New portfolios start with $100, $500, $1K and $2.5K buttons and no impact limit. Amounts and limits you chose yourself are kept.
- An order stopped by your own impact limit offers a button to allow it.
- Every list shows the same market cap as the coin page after your own trade.

### How it was tested

- 70 automated checks, 10 of them new: device detection, the trade-driven demo, merging of late trades, and candle size against order size.
- Browser runs at phone (upright and sideways), tablet and computer sizes in the demo market, and in live mode against stand-in providers: working, refusing candles, recovering, and a launch coin with one-by-one trades. The real providers were not reachable from the build machine.

## 3.0.0 (December 30, 2026)

- Redesigned the desktop terminal around a coin list, chart and order ticket. Phone layouts use a bottom tab bar and a numeric trade sheet.
- Added custom flask icons, fallback avatars, animated quote changes and order feedback, a volume control, optional interface sounds and reduced motion.
- Added a separate demo balance. The live market uses public providers and falls back to observed price samples when candle history is unavailable.
- Added a Max button that checks liquidity, position limits and available cash. Trade preview shows estimated fees, impact and possible exit results.
- Added optional execution delay and stricter fresh quotes for market orders. Delayed trades stop if the account or position changes during the wait.
- Made the Node build cross-platform and added a standalone practice export. Five additional checks cover the new behavior.

## 2.1.0 (December 29, 2026)

### Added

- **Your trades move the price.** A buy pushes the candle, the market cap and the volume bar up, and a sale drops them, by what the pool's own formula gives. Your fill shows in the trades list as "You". The move is marked as yours, the real price stays on the chart as its own line, and it fades as real trading absorbs it.
- **Moves the price** on the order ticket shows the size of the candle before you buy.
- A switch under Indicators and in Preferences. It is on by default.

### Changed

- A run of small buys now costs the same as one big one. Before, each piece was priced as if the others had not happened.
- Buying and selling straight back now costs only fees while the pool has not moved. Before, impact was charged both ways.
- The coins behind your own spike count for what selling them back would pay. The spike is not counted as profit, and a large buy is not shown as an instant loss.
- On phones, fill receipts are shorter and no longer cover the price. Lines on the chart no longer cover the newest candle.

### How it was tested

- 55 automated checks, including the constant-product math on pools and on the launch curve, that your own spike never sets off your own orders, and that switching the feature off gives the 2.0.0 numbers.
- Browser runs on phone and desktop sizes: buying and selling $2,000 of a thin coin, a $100 buy on a new launch, every candle size, SOL prices, a reload and the off switch.
- A portfolio saved by the original build still opens here, and a save from here still opens there.

## 2.0.0 (December 29, 2026)

Based on source snapshot 7ebf685.

### Problems found in the first release, now fixed

- **Launch-curve coins could not be traded.** DEX Screener reports no liquidity for them and orders required it.
- **Positions got stuck when a coin graduated.** The old pool closes, so there was nothing to sell into. The position, orders, alerts and watchlist entry now move to the new pool.
- **Stops did not run in a background tab.** Price checks stopped whenever the tab was hidden.
- **Two open tabs overwrote each other's portfolio,** and both could fire the same stop. The tab you are using now takes the lead.
- **A device clock running more than 35 seconds fast blocked every order,** because server time and device time were compared directly.
- **Coins whose liquidity was pulled kept their last price forever.** They now count as zero and can be written off.
- **Each open coin cost one request per refresh.** Up to 30 now share one.
- **Any signed-in visitor could have spent your AI credits** once keys were set. Calls now need `AI_OWNER_IDS`.
- **Coin lists could not be used without a mouse.** Every row can now be reached and opened from the keyboard.

### Added

- **Trenches:** New, Final stretch and Migrated columns, live launches, filters, and a pause while you point at a column.
- **Discover:** trending by 5m, 1h, 6h and 24h, top volume, new, boosted, narratives, column sorting and saved filters.
- **Quick buy** on every row, an instant trade panel you can drag, and keyboard shortcuts.
- **Order tools:** three presets, limit orders by market cap, breakout and stop orders, order expiry, take initials out, SOL or USD amounts.
- **Auto exits:** a ladder of stops, targets and trailing stops, applied to every buy or to one position.
- **Chart:** market cap or price, USD or SOL, candles or line, EMA, VWAP, log scale, your fills, order lines you can drag, and a right-click or press-and-hold menu.
- **Replay:** practice on past candles with separate money, compared with just holding.
- **Evidence:** six checks shown as a litmus strip, with the source of each one, plus same-ticker coins and creator history.
- **Tabs under the chart:** trades, top traders, holders, positions, orders, your fills.
- **Alerts** by price or market cap, with sound and optional notifications.
- **Portfolio:** equity line, profit calendar, win rate, profit factor, result breakdown, trade notes and tags, share card.
- **Wallets:** several named wallets, dollar values, Token-2022 support, latest buys and sells.
- **Search** from anywhere with `/`, recent coins, and commands.
- **Look:** three themes, blue and orange color option, compact rows, hidden amounts for streaming.
- **Phone app:** bottom tabs, full-screen coin page, keypad buy and sell sheets, press and hold on any row, pull to refresh, install to the Home Screen. Turned sideways, the chart fills the screen and the keypad sits beside the amount.

### Changed

- The single 120-line page is now separate source files. `worker/ui.html` became the `worker/ui/` folder.
- Trending opens on the last hour instead of the last 24 hours.
- Stop and target moved from the order form into auto exits.
- The slippage setting became three presets. Your old value is carried into preset 1.
- Scripts, styles and the font are cached by browsers, so repeat visits load faster.

### Security

- A content security policy blocks injected scripts. Page templates escape every value by default.
- Coin logos load only from known image hosts, so a creator's own server never sees your visitors.
- Restored backups are checked and cleaned. CSV export cannot run formulas from coin names.

### How it was tested

- 47 automated checks: `npm test`. They include every check from the original ledger test.
- Browser runs at desktop, tablet and phone sizes, upright and sideways, against the simulator: trading, exits, graduation, pulled liquidity, provider outages, two tabs, a hidden tab and a wrong device clock.
- A portfolio saved by the original build was opened in this one and taken back.
- Accessibility scan of eight screens in two themes and on a phone size, with no failures left.
