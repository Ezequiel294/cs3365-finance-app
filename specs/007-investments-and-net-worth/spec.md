# Feature Specification: Investments and Net Worth

**Feature Branch**: `feature/007-investments-and-net-worth`

**Created**: 2026-12-03

**Status**: Draft

**Input**: User description: "SPECIFY_FEATURE_DIRECTORY=specs/007-investments-and-net-worth Investments and net worth (1-pager 07) @docs/one-pagers/07-investments-and-net-worth.md @docs/requirements-changes.md @docs/backlog.md @docs/diagrams/sequences/07-investments-and-net-worth.md @docs/personas.md"

## Scope

This feature lets the user record what they hold at their brokers by typing it in, values
those holdings at current market prices that refresh on their own, applies each broker's
fees to every figure, and states what would reach the user's bank if everything were sold
today. Nothing connects to a broker or exchange. Everything is shown on one Portfolio page.

Where 1-pager 07 and `docs/requirements-changes.md` disagree, the latter wins:

- **Four kinds of investment transaction** ("Investment fees (07)"). Holdings and broker cash
  are built from deposits, buys, sells, and withdrawals the user records. A contribution
  (07-S04) is a deposit to the broker followed by a buy.
- **Each broker has a fee schedule** ("Investment fees (07)"). The 1-pager's fee profile
  becomes six fees per broker (deposit, withdrawal, and buy and sell for each of two asset
  classes), each a flat amount plus a percentage. The schedule suggests each commission,
  which the user can override.
- **More views than figures** ("Investment views (07)"). The portfolio also shows how the
  value splits across holdings, each holding's value against what it cost, what part of the
  value fees would take on selling, and deposits and withdrawals by month.
- **Price time is market time** ("Price time (07-S02, 07-S05)"). Every price time shown is
  the time the market last traded at that price, with its date. The retrieval time appears
  only as the age of a stale price.
- **Prices are kept 30 days** ("Market prices (07)"). The last known price of an instrument
  is kept for 30 days so it can still be shown, labelled stale with its age.
- **Prices refresh when a page needs them** ("Price freshness (07-S02)"). There is no
  scheduled refresh; a price older than 15 minutes is refreshed when a page that shows it
  is opened.
- **The deposit fee is not part of a holding's cost** ("Cost of a holding (07-S04)"). It
  lowers the cash that reaches the broker and is counted among the fees paid.
- **Fees and values are rounded to the cent once** ("Rounding (07)"), and totals add those
  figures, so itemised lines add up to the totals shown.

Stories of 1-pager 07 not in this feature: 07-S06 (accounts and holdings in one total),
removed with account balances (01-S06) in `docs/requirements-changes.md`. It stays in
`docs/backlog.md` (rank 4, after 01-S06). The net worth parts of 1-pager 07's
non-functional requirements go with it; "Valuation performance" applies here to revaluing
holdings only.

This feature also includes **07-S07, remove an investment transaction**, the backlog
feature change on 07-S01 (`docs/backlog.md`, rank 2), because the 1-pager's criterion
"Holdings can be corrected and removed" is not met without it ("Removing an investment
transaction (07-S07)").

## Clarifications

### Session 2026-12-03

- Q: 1-pager 07 requires at least 8 decimal places for units, but the design stores 6. Which does the spec use? → A: 8 decimal places, as the 1-pager says; the design is changed to match.
- Q: 1-pager 07 assumes a position's cost includes every fee paid to acquire it, but the design keeps the deposit fee out of every holding's cost. How is the deposit fee treated? → A: As the design does: it is not part of any holding's cost or gain; it lowers the cash that reaches the broker (and so the selling estimate) and counts among the fees paid. The change is recorded in `docs/requirements-changes.md`.
- Q: When a sale is recorded or corrected with a date earlier than some buys, is it checked against the units held on that date? → A: Yes. The holding is replayed in date order, and a sale larger than the units held on its date is refused, naming that sale; the same rule applies when recording, correcting, and removing.
- Q: When the user corrects the amount or gross value of a transaction whose fee came from the broker's schedule, what happens to its fee? → A: The correction form suggests the fee again from the broker's current schedule as the amount changes, as when recording, and the user can override it; a correction that leaves the amounts alone keeps the stored fee, and a fee the user typed is kept until the user changes it.
- Q: If a later buy of a ticker the user already holds at the same broker picks a different asset class, what happens? → A: A holding's asset class is set by its first buy; later buys and sells of that ticker at that broker use it, and the form shows it pre-selected and not editable.
- Q: Can an investment transaction be dated in the future? → A: No. The date is today or earlier, by the Costa Rica date; a later date is refused with a message, and the form defaults to today.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - 07-S01 Record what I hold (Priority: P1)

As Ezequiel, I want to record what I hold by entering it myself so that I can track my
positions without connecting the product to my broker.

**Why this priority**: Every other story values, costs, or sells what is recorded here.
Without it the Portfolio page has nothing to show.

**Independent Test**: With no brokers, open Portfolio, add a broker, record a buy of
0.6533 units of VT at that broker, and see the holding listed with its units and broker;
correct the units to 0.6534 and see the holding change; record a sale of part of it and see
the units go down. No connection to any broker is asked for at any step.

**Acceptance Scenarios**:

1. **Given** a user with no brokers, **When** they open Portfolio, **Then** the page says
   "Start with your broker", lists the three steps (add your broker and its fees, record a
   deposit, record what you bought), and offers "Add a broker".
2. **Given** a user who added the broker "Hapi", **When** they record a buy at Hapi of
   ticker VT, 0.6533 units, with a gross value of $101.22, **Then** a holding of VT at Hapi
   exists with 0.6533 units, its instrument name, and its cost, and the transaction appears
   in the list of investment transactions with its date, type, broker, units, amount, and
   fee. *(criterion 1: instrument, units, and broker)*
3. **Given** the buy form, **When** the user leaves the ticker field with a ticker the price
   source knows, **Then** the form shows the instrument's name, type, and current price with
   its market time (and its age when it is over 15 minutes old, FR-017),
   pre-selects its asset class (crypto for a cryptocurrency, stocks and ETFs otherwise), and
   pre-fills the gross value as units × price, all of which the user can change. When the
   user already holds that ticker at that broker, the asset class is the holding's and
   cannot be changed.
4. **Given** a ticker the price source does not know, **When** the user records a buy of it,
   **Then** the ticker is flagged on the form and the buy is still saved; the holding is
   shown without a price and with the reason. *(criterion 3: nothing requires an external
   connection)*
5. **Given** a broker that reports units to 8 decimal places, **When** the user records a
   buy of 0.00271234 units of BTC-USD, **Then** exactly 0.00271234 units are stored and
   shown, and later figures use that exact quantity. *(criterion 2: fractional units)*
6. **Given** a recorded buy, **When** the user corrects its date, units, gross value, or fee,
   **Then** the holding's units and cost are recomputed from all of that holding's trades in
   date order, so the cost removed by every later sale reflects the correction, and the
   portfolio's figures change at once. *(criterion 3: holdings can be corrected)*
   If the corrected gross value changes and the fee was suggested, the fee is suggested
   again from Hapi's current fees and can be overridden; correcting only the date or units
   with the same gross value keeps the stored fee.
7. **Given** a holding of 0.6534 units, **When** the user records a sale of 0.3 units with a
   gross value, **Then** the holding's units go down by 0.3, its cost goes down by the
   average cost of the units sold, and the gain realized on that sale is kept with it.
8. **Given** a holding of 0.6534 units, **When** the user records a sale of 1 unit, **Then**
   the sale is refused with a message that it is larger than the holding, and nothing
   changes.
9. **Given** a buy of 1 unit on March 1 and a buy of 1 unit on May 1, **When** the user
   records a sale of 1.5 units dated April 1, **Then** the sale is refused because only 1
   unit was held on April 1, even though 2 are held today, and nothing changes.
10. **Given** the price source cannot be reached, **When** the user records, corrects, or
    removes an investment transaction, or adds or edits a broker, **Then** the action
    succeeds as it would with the source reachable. *(criterion 3)*
11. **Given** buys recorded at a broker without the deposits that paid for them, **When**
    the user opens Portfolio, **Then** the buys are kept and a warning says "Cash at
    {broker} is {negative amount}. Record the deposits that paid for these buys."

---

### User Story 2 - 07-S02 See my holdings at current prices (Priority: P2)

As Ezequiel, I want to see my holdings valued at current market prices so that I can stop
looking at figures anchored to a stale quote.

**Why this priority**: This is the reason Ezequiel's spreadsheet fails him: he cannot tell a
price from today from one three weeks old. It turns recorded units into money and is
needed before any fee can be deducted from a value.

**Independent Test**: With holdings of VT and BTC-USD, open Portfolio and see each holding's
price with its market time and date, its value, its gain or loss, and the totals; make the
price source unreachable for one ticker whose price is older than 15 minutes and see that
holding's last known price labelled with its age instead of presented as current.

**Acceptance Scenarios**:

1. **Given** holdings with prices, **When** the user opens Portfolio, **Then** each holding
   shows its units, what it cost, its price with the market time and date of that price, its
   value (units × price), and its gain or loss in money and as a percentage of cost.
   *(criterion 1: current value with the price time)*
2. **Given** holdings with prices, **When** the user opens Portfolio, **Then** the page
   header says "Prices as of {time}", the oldest market time among the prices used, and
   tiles show the market value, what was paid including fees, and the gain or loss of all
   priced holdings.
3. **Given** a holding whose price was last retrieved more than 15 minutes ago, **When** the
   user opens Portfolio, **Then** the price is refreshed before it is shown, without the user
   asking for it. *(criterion 3: refresh without asking)*
4. **Given** a price that is more than 15 minutes old and could not be refreshed, **When** the
   user opens Portfolio, **Then** that holding shows its last known price with its market
   time and a warning "from {age} ago", the header shows "Some prices are older", and the
   price is never presented as current. *(criterion 2: stale with its age)*
5. **Given** a holding that has never had a price, or whose last known price is more than 30
   days old, **When** the user opens Portfolio, **Then** the holding shows the reason in place
   of a price ("{ticker} is not a Yahoo Finance ticker", "Price service unavailable,
   retrying", or "Prices in {currency} are not supported"), and a banner says
   "{tickers} could not be priced and are left out of the totals."
6. **Given** an instrument quoted in a currency other than US dollars (for example SHOP.TO
   in Canadian dollars), **When** it is valued, **Then** its price is converted to US dollars
   with the price source's exchange rate for that currency, and its value is in US dollars.
7. **Given** two users who both hold VT, **When** both open Portfolio within 15 minutes,
   **Then** VT's price is retrieved from the price source at most once for both.
8. **Given** two or more priced holdings, **When** the user opens Portfolio, **Then** "What I
   hold" shows how the market value splits across them, each with its share; with one priced
   holding it says "{ticker} is your only holding." instead.
9. **Given** brokers but no investment transactions, **When** the user opens Portfolio,
   **Then** the page says "No investments recorded yet" and offers "Record a transaction".
10. **Given** the user opens Portfolio, **When** its figures are still loading, **Then** a
    placeholder in the shape of the page is shown, with no figure that could be mistaken for
    a real value.
11. **Given** the portfolio's figures cannot be loaded (for example, the service fails),
    **When** the user opens Portfolio, **Then** the page shows its own error message with a
    way to try again, the navigation and the rest of the app stay usable, and the whole
    screen is never replaced by an error.

---

### User Story 3 - 07-S03 Describe my broker's fees (Priority: P3)

As Ezequiel, I want to describe the fees my broker charges so that I can have every figure
account for them instead of correcting each one by hand.

**Why this priority**: The fee schedule is what makes the product's figures differ from the
broker's application. Contributions (07-S04) and the selling estimate (07-S05) both read it.

**Independent Test**: Add the broker Hapi with a 1.55% deposit fee, a $25.00 flat withdrawal
fee, $0.15 flat to buy or sell stocks and ETFs, and 1% to buy or sell crypto; see the six
fees in Hapi's fee table; edit the crypto buy fee and see that a buy recorded earlier keeps
its fee.

**Acceptance Scenarios**:

1. **Given** the "Brokers and fees" view, **When** the user adds a broker with a name and its
   fees, **Then** the broker is saved with six fees: deposit, withdrawal, buy stocks and
   ETFs, buy crypto, sell stocks and ETFs, and sell crypto, each a flat amount plus a
   percentage, and each fee left blank is zero. *(criterion 1: deposit as a percentage, a
   trade fee flat or percentage, withdrawal flat)*
2. **Given** Hapi's schedule with $0.15 flat for stocks and ETFs and 1% for crypto, **When**
   the user records a buy of VT and a buy of BTC-USD at Hapi, **Then** the VT buy's suggested
   fee is $0.15 and the BTC-USD buy's is 1% of its gross value. *(criterion 2: trade fees per
   asset class)*
3. **Given** holdings and transactions at Hapi, **When** the user edits Hapi's fees, **Then**
   new suggestions and the selling estimate use the new fees at once, and every fee already
   stored on a past transaction is unchanged. *(criterion 3: applies to the holdings under
   it and can be edited afterwards)*
4. **Given** a fee with a negative flat amount or a percentage of 100% or more, **When** the
   user saves the schedule, **Then** it is refused with a message naming the fee, and
   nothing is saved.
5. **Given** the user has the fee form open and the same broker was edited elsewhere
   meanwhile, **When** the user saves, **Then** the save is refused with a message to reload
   and try again, and the other edit is kept.
6. **Given** a broker, **When** the user views "Brokers and fees", **Then** each broker shows
   its six fees in a table, with the flat amount and the percentage of each.

---

### User Story 4 - 07-S04 Record a contribution with the fees it incurred (Priority: P4)

As Ezequiel, I want to record a contribution with the fees it actually incurred so that I can
know what a position has really cost me.

**Why this priority**: This is where cost becomes correct or permanently wrong. It depends
on the fee schedule (07-S03) for its suggestions.

**Independent Test**: At Hapi (1.55% deposit fee, 1% crypto buy fee), record a deposit of
$300.00 sent from the bank and see a $4.65 fee and $295.35 arriving at Hapi; record a buy of
BTC-USD with a gross value of $200.00 and see a $2.00 fee and a cost of $202.00; record a
second deposit entering only the $295.35 that arrived and see $300.00 sent.

**Acceptance Scenarios**:

1. **Given** the deposit form at Hapi, **When** the user enters "The amount I sent from my
   bank" as $300.00, **Then** the fee is pre-filled as $4.65 with the explanation "Hapi
   deposit fee: 1.55% of $300.00 = $4.65" and "$295.35 arrives at Hapi" under it.
   *(criterion 2: fees derived from the profile)*
2. **Given** the deposit form at Hapi, **When** the user switches to "The amount that arrived
   at Hapi" and enters $295.35, **Then** the amount sent is worked out by grossing up as
   $300.00 and the fee as $4.65. *(criterion 2: grossing up the deposit fee from the net
   amount)*
3. **Given** a deposit or a buy, **When** the user saves it, **Then** it records its date and
   its amount, and a buy also records the units acquired and the price paid, kept as the
   gross value (units × price, pre-filled from the current price and editable), so the
   price can always be worked out exactly from what is stored. *(criterion 1: date, amount,
   units, and price)*
4. **Given** a buy of BTC-USD at Hapi with a gross value of $200.00, **When** the user saves
   it with the suggested fee, **Then** the fee stored is $2.00, the holding's cost goes up by
   $202.00, Hapi's cash goes down by $202.00, and a message says "BTC-USD: {units} units, cost
   $202.00 including $2.00 in fees".
5. **Given** a suggested fee, **When** the user changes it before saving, **Then** later
   changes to the amounts no longer overwrite it, the fee the user typed is stored exactly,
   and the transaction is marked "edited" in the list of investment transactions.
   *(criterion 3: derived fees can be overridden)*
6. **Given** a deposit of $300.00 sent with a $4.65 fee, **When** it is saved, **Then** Hapi's
   cash goes up by $295.35, the fee counts among the fees paid that month, and a message says
   "Deposit saved: $300.00 sent, $4.65 fee, $295.35 now in cash at Hapi". The deposit fee is
   not added to any holding's cost.
7. **Given** a withdrawal of $500.00 from Hapi with a $25.00 flat withdrawal fee, **When** it
   is saved, **Then** Hapi's cash goes down by $500.00 and the transaction states that $475.00
   reached the bank.
8. **Given** the fee suggested while typing and the fee stored when the fee is left as
   suggested, **When** they are compared, **Then** they are always equal to the cent.
9. **Given** priced holdings, **When** the user opens Portfolio, **Then** "Value against what I
   paid" shows each holding's value against what it cost, fees included, with its gain or
   loss.
10. **Given** deposits and withdrawals in at least three months, **When** the user opens
    Portfolio, **Then** "Deposits and withdrawals by month" shows both per month from the
    first month with activity, with the caption "Fees paid in this period: {amount}"; with
    fewer than three months it says "You deposited {amount} and paid {fees} in fees so far.
    A chart appears after three months."
11. **Given** a holding with two buys and a sale, **When** the user opens how its cost and
    gain are calculated, **Then** it lists each of the holding's buys and sells in date
    order with its units, gross value, and fee, the fee's rule or "edited" when the user
    typed it, the cost each buy added and each sale removed, and the gain each sale
    realized; then the current value, the cost, and the gain as value minus cost. The
    listed amounts add up to the cost and the gain shown. *(1-pager NFR "Derivation
    transparency")*

---

### User Story 5 - 07-S05 See what I would receive if I sold everything today (Priority: P5)

As Ezequiel, I want to see what I would actually receive if I sold everything today so that
I can know what my investments are worth to me rather than on paper.

**Why this priority**: It is the figure the 1-pager is written for, and it is cheap once
prices (07-S02) and fees (07-S03) exist.

**Independent Test**: With priced holdings at Hapi and cash there, open Portfolio and read
"You would receive {amount}"; open "How this is calculated" and check by hand that each
holding's value less its sell fee, plus the cash, less the withdrawal fee, equals the
figure to the cent.

**Acceptance Scenarios**:

1. **Given** priced holdings and cash at a broker, **When** the user opens Portfolio, **Then**
   the selling estimate for that broker is the market value of its holdings, less each
   holding's sell fee for its asset class, plus its cash, less the broker's withdrawal fee
   charged once on that total; the figure shown is the sum over all brokers. *(criterion 1)*
2. **Given** the selling estimate, **When** the user opens "How this is calculated", **Then**
   it lists for each broker every holding's value, its sell fee with the rule that produced
   it (for example "Hapi sell fee, crypto: 1% of $3,104.00 = $31.04"), and its net; then the
   cash, the withdrawal fee with its rule, and what reaches the bank; and the listed amounts
   add up to the figure exactly. *(criterion 2: each deduction itemised)*
3. **Given** the selling estimate, **When** it is shown, **Then** it says "Prices as of
   {time}. Before taxes. An estimate, not a recommendation.", where the time is the oldest
   market time among the prices it used. *(criterion 3: states its price time)*
4. **Given** the selling estimate, **When** it is shown, **Then** each broker has a bar that
   splits what its holdings and cash are worth into "To your bank", "Selling fees", and
   "Withdrawal fee".
5. **Given** a broker whose holdings and cash add up to zero or less, **When** the estimate is
   computed, **Then** no withdrawal fee is charged for that broker.
6. **Given** a broker with negative cash, **When** the estimate is shown, **Then** that
   broker's lines are listed without a bar, with the negative cash warning.
7. **Given** a holding without a price, **When** the estimate is shown, **Then** that holding
   is left out of it and named, as in the totals of 07-S02.

---

### User Story 6 - 07-S07 Remove an investment transaction (Priority: P6)

As Ezequiel, I want to remove an investment transaction I recorded by mistake so that I can
keep it out of my holdings, cost, and broker cash.

**Why this priority**: 1-pager 07-S01 requires that holdings can be removed; without this a
holding entered by mistake stays forever. It reuses the correction path of 07-S01.

**Independent Test**: Record a buy of VT by mistake, remove it after the confirmation, and see
the holding, its cost, Hapi's cash, and the selling estimate return to what they were.
Then try to remove an older buy that a later sale depends on and see the removal refused
with a message naming that sale.

**Acceptance Scenarios**:

1. **Given** a deposit, withdrawal, buy, or sell, **When** the user removes it after a
   confirmation that names its type, date, and amount, **Then** its effect on the holding and
   on the broker's cash is reversed, and it no longer appears in the list of investment
   transactions. *(criterion 1)*
2. **Given** two buys and a later sale of VT, **When** the user removes the first buy and the
   remaining holding still covers the sale, **Then** the average cost removed by the sale and
   its realized gain are recomputed, as a correction does. *(criterion 2)*
3. **Given** a buy of 1 unit and a later sale of 1 unit, **When** the user tries to remove the
   buy, **Then** the removal is refused with a message naming that sale by its date and units,
   and nothing changes. *(criterion 2: refused removal)*
4. **Given** a removal, **When** the user is back on Portfolio, **Then** its market value, what
   was paid, the gain or loss, and the selling estimate already reflect it, without a page
   reload. *(criterion 3)*
5. **Given** the only buy of a holding, **When** the user removes it, **Then** the holding no
   longer appears.

---

### Edge Cases

- **A sale of every unit.** The holding has zero units and zero cost; it is no longer listed
  among the holdings, and its realized gain stays with its sales.
- **A correction that would make a later sale larger than the holding.** Refused, with a
  message naming that sale, as for a removal (07-S07 scenario 3).
- **A date in the future.** Refused when recording or correcting, with a message; the
  latest date allowed is today's Costa Rica date.
- **Two edits of the same investment transaction at once.** The second is refused with a
  message to reload and try again.
- **A buy of a ticker the user does not hold at another broker.** Holdings are kept per
  broker and ticker: VT at Hapi and VT at another broker are two holdings, each valued with
  the same shared price.
- **A ticker typed in lower case or with a slash.** It is stored upper case, with "/" turned
  into "-" (BTC/USD becomes BTC-USD).
- **An unknown ticker asked again.** A ticker the price source said it does not know is asked
  again at most once an hour.
- **The price source answers slowly or not at all.** The page waits a bounded time, then
  shows the last known prices labelled with their age; recording and editing never wait on
  it.
- **A price fetched while the market is closed.** It is fresh by its retrieval time, and it
  shows the market time of the last trade, for example Friday's close on a Saturday, so the
  user can see it is not from today.
- **A percentage fee on a tiny amount.** The fee is computed from the exact amount and rounded
  half to even to the cent once; a fee below half a cent is $0.00.
- **No brokers' fees set.** Every fee defaults to zero, so a broker added with only a name
  values and sells with no deductions until its fees are entered.
- **Wording.** No screen recommends buying, selling, holding, or rebalancing, and none shows a
  projection of future value.

## Requirements *(mandatory)*

### Functional Requirements

**Brokers and recording (07-S01)**

- **FR-001**: Users MUST be able to add a broker with a name. A broker added without fees has
  every fee at zero.
- **FR-002**: Users MUST be able to record four kinds of investment transaction at a broker:
  deposit, buy, sell, and withdrawal. Each records its date, its amount, and its fee; a buy
  or sell also records the ticker, the asset class (stocks and ETFs, or crypto), the units,
  and the gross value (units × price, before fees). The date MUST be today or earlier, by
  the Costa Rica date, and defaults to today; a later date MUST be refused with a message,
  when recording and when correcting.
- **FR-003**: The system MUST keep one holding per broker and ticker, with its units, its
  instrument name, its asset class, its cost, and its realized gain, built from that
  holding's buys and sells. The asset class MUST be set by the holding's first buy, and
  every later buy and sell of that ticker at that broker MUST use it.
- **FR-004**: The system MUST store and compute units to 8 decimal places without loss.
- **FR-005**: A buy MUST add its units and its gross value plus fee to the holding's cost. A
  sell MUST remove the average cost of the units sold (cost × units sold ÷ units held) and
  record the gain realized (gross − fee − cost removed).
- **FR-006**: The system MUST refuse a sale larger than the units of that holding held on
  the sale's date, counting the holding's trades in date order, and the message MUST name
  the sale by its date and units. The same check applies when a sale is recorded, when any
  trade is corrected (FR-009), and when a trade is removed (FR-038).
- **FR-007**: The system MUST keep each broker's cash: deposits add what arrived (amount −
  fee), buys subtract gross + fee, sells add gross − fee, and withdrawals subtract the amount.
  Cash MAY go below zero; the portfolio then shows the negative cash warning.
- **FR-008**: When the user leaves the ticker field of the buy form, the system MUST look the
  ticker up and show the instrument's name, type, and current price with its market time
  (FR-015, FR-017), pre-select its asset
  class, and pre-fill the gross value, all editable. An unknown ticker MUST be flagged and
  MUST NOT block saving.
- **FR-009**: Users MUST be able to correct the date, units, gross value or amount, and fee of
  a recorded investment transaction. A correction MUST rebuild the holding from all of its
  trades in date order and MUST be refused when it would make a sale larger than the units
  held on its date (FR-006). When the amount or gross value of a transaction whose fee was
  suggested changes, the form MUST suggest the fee again from the broker's current schedule,
  which the user can override; a correction that changes neither keeps the stored fee, and
  a fee the user typed stays as typed unless the user changes it.
- **FR-010**: The list of investment transactions MUST show every one, newest first, with its
  date, type, broker, holding, units, amount, and fee, marking a fee the user typed as
  "edited".
- **FR-011**: Recording, correcting, and removing investment transactions, and adding and
  editing brokers, MUST NOT require any connection to a broker or exchange, and MUST work
  while the price source is unreachable.
- **FR-012**: Investment transactions MUST NOT count toward spending, income, or any budget.
- **FR-013**: Two concurrent edits of the same investment transaction or the same broker MUST
  NOT both apply; the later one is refused with a message to reload and try again.

**Prices and valuation (07-S02)**

- **FR-014**: The system MUST value each holding at its units × its latest price, in US
  dollars, and show its cost, its value, and its gain or loss in money and as a percentage of
  cost.
- **FR-015**: Every price shown MUST carry the time the market last traded at that price,
  with its date. The page and the selling estimate MUST state the oldest such time among
  the prices they used.
- **FR-016**: A price retrieved more than 15 minutes ago MUST be refreshed when a view that
  needs it is opened, without the user asking.
- **FR-017**: A price that is more than 15 minutes old and could not be refreshed MUST be
  shown with its age ("from {age} ago") and a warning, and MUST NOT be presented as current.
- **FR-018**: The system MUST keep an instrument's last known price for 30 days. A holding
  with no price, or whose last known price is older than that, MUST show the reason in place
  of a price and MUST be left out of every total, which names it.
- **FR-019**: A price quoted in another currency MUST be converted to US dollars at the price
  source's exchange rate for that currency. A currency that cannot be converted MUST give the
  reason "Prices in {currency} are not supported".
- **FR-020**: Prices MUST be shared by all users: each instrument is retrieved at most once
  per 15 minutes, however many users hold it. A ticker the source does not know MUST be asked
  again at most once an hour.
- **FR-021**: Losing the price source MUST degrade the product to last known prices labelled
  with their age; it MUST NOT block any page, entry, or edit.
- **FR-022**: The portfolio MUST show the market value, what was paid including fees, and
  the gain or loss of all priced holdings; how the value splits across holdings; and each
  holding in a table with its broker, units, cost, price, value, and gain, with a cash row
  per broker.

- **FR-022a**: The Portfolio page MUST show a placeholder in its own shape while it loads,
  and, when its figures cannot be loaded, its own error message with a way to try again,
  without replacing the whole screen (07-S02 scenarios 10 and 11).

**Fees (07-S03)**

- **FR-023**: Each broker MUST have six fees: deposit, withdrawal, buy stocks and ETFs, buy
  crypto, sell stocks and ETFs, and sell crypto. Each fee MUST be a flat amount (zero or
  more) plus a percentage (zero up to, but not including, 100%).
- **FR-024**: A fee MUST be computed as its flat amount plus its percentage of the base,
  from exact amounts and rounded half to even to the cent once, with no intermediate
  rounding.
- **FR-025**: Users MUST be able to edit a broker's fees at any time. An edit MUST apply to
  every new suggestion and to the selling estimate at once, and MUST NOT change a fee already
  stored on a past transaction.

**Contributions (07-S04)**

- **FR-026**: For each deposit, buy, sell, and withdrawal, the form MUST suggest the fee from
  the broker's schedule as the amounts are typed (the deposit fee on the amount sent, the buy
  or sell fee for the asset class on the gross value, and the withdrawal fee on the amount
  withdrawn), with a sentence explaining it.
- **FR-027**: A deposit MUST be enterable as the amount sent from the bank or as the amount
  that arrived at the broker; the other MUST be worked out by grossing up:
  sent = (arrived + flat fee) ÷ (1 − percentage), rounded half to even to the cent.
- **FR-028**: Users MUST be able to override a suggested fee. Once overridden, the suggestion
  MUST stop replacing it, the typed fee MUST be stored exactly, and the transaction MUST be
  marked as having an edited fee.
- **FR-029**: A fee left as suggested MUST be stored as the same amount the form showed.
- **FR-030**: After each save, the system MUST say what was saved for that type: for a
  deposit the amount sent, the fee, and what is now in cash at the broker; for a buy the
  units and the cost including the fee.
- **FR-031**: The portfolio MUST show each holding's value against what it cost, fees
  included, and deposits and withdrawals per month from the first month with activity (up
  to the last 12 months), with the fees paid in that period; with fewer than three months of
  activity it shows a sentence instead of the chart.
- **FR-032**: A holding's cost MUST be its buys' gross values plus their buy fees, less the
  cost removed by its sales. The deposit fee MUST NOT be added to any holding's cost or
  gain; it lowers the broker's cash, and so the selling estimate, and counts among the fees
  paid.

**Selling estimate (07-S05)**

- **FR-033**: The system MUST compute, per broker, what selling everything today would bring
  to the bank: each priced holding's market value less its sell fee for its asset class, plus
  the broker's cash, less the broker's withdrawal fee charged once on that total when it is
  above zero. The estimate shown is the sum over all brokers.
- **FR-034**: The estimate MUST itemise every deduction with the rule that produced it, and
  the itemised amounts MUST add up to the estimate exactly.
- **FR-035**: The estimate MUST state the oldest market time of the prices it used, that it
  is before taxes, and that it is an estimate, not a recommendation.
- **FR-036**: The estimate MUST show, per broker, how its holdings and cash split into what
  reaches the bank, selling fees, and the withdrawal fee.

**Removal (07-S07)**

- **FR-037**: Users MUST be able to remove any investment transaction after a confirmation
  that names its type, date, and amount. Removal MUST reverse its effect on the holding, the
  broker's cash, and the month's deposits, withdrawals, and fees.
- **FR-038**: Removing a trade MUST rebuild the holding from its remaining trades, and MUST be
  refused, with a message naming the sale by its date and units, when a later sale would
  become larger than the holding.

**Across the feature**

- **FR-039**: Every computed figure MUST be expandable to show its inputs and the fee rules
  applied: a holding's cost and gain open to its trades, their fees and rules, and the cost
  each added or removed (07-S04 scenario 11); the selling estimate opens to its itemised
  deductions (07-S05 scenario 2).
- **FR-040**: After any record, correction, or removal, the portfolio's figures MUST reflect
  it the next time they are shown, without a page reload.
- **FR-041**: No screen MAY recommend buying, selling, holding, or rebalancing, or show a
  projection of future value.
- **FR-042**: Every investment amount MUST be held in exact cents, and every price exactly to
  at least the millionth of a dollar, so an asset worth less than a cent is valued exactly.
- **FR-043**: Every investment record, holding, broker, and figure MUST belong to one user
  and MUST NOT be visible to any other.

### Key Entities

- **Broker**: Where the user's investments sit. Has a name and a fee schedule of six fees.
- **Fee**: A flat amount plus a percentage, for one operation (deposit, withdrawal, or buy or
  sell for one asset class).
- **Investment transaction**: A deposit, buy, sell, or withdrawal at a broker, with its date,
  amount or gross value, fee, and whether the fee was suggested or typed; buys and sells also
  have a ticker, asset class, and units.
- **Holding**: What the user holds of one ticker at one broker: units, instrument name, asset
  class, cost including fees, and realized gain. Built from its buys and sells.
- **Broker cash**: Money at a broker not invested, built from all its transactions. May be
  negative.
- **Price**: The latest known price of one instrument, shared by all users: the price in US
  dollars, the price and currency as quoted, the market time, when it was retrieved, and why
  the latest attempt failed, if it did.
- **Valuation**: Each holding's value, gain, and share at current prices, the totals over
  priced holdings, the oldest market time used, and the holdings that could not be priced.
- **Selling estimate**: Per broker, each holding's value, sell fee, and net, the cash, the
  withdrawal fee, and what reaches the bank; and the total.
- **Monthly flows**: Per month, what was deposited, withdrawn, bought, and sold, and the fees
  paid.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can record a buy of a known ticker, from opening the form to the
  confirmation, in under one minute, and the save is confirmed within 1 second.
- **SC-002**: For Hapi's fees, the product's figures match a hand calculation to the cent in
  every case: 1.55% of $300.00 is $4.65; $295.35 arriving grosses up to $300.00 sent; a VT buy
  costs $0.15; 1% of $200.00 is $2.00.
- **SC-003**: No price more than 15 minutes old is ever shown without its age, and every price
  shown carries its market time and date.
- **SC-004**: The number of price retrievals for an instrument in any 15 minutes is at most
  one, whether one user or many hold it.
- **SC-005**: With the price source unreachable, Portfolio appears within 10 seconds with the
  last known prices labelled with their age, and recording, correcting, and removing work
  as usual.
- **SC-006**: Revaluing 100 holdings, and recomputing the totals and the selling estimate,
  completes within 1 second of their prices being available.
- **SC-007**: The selling estimate equals, to the cent, the sum of its itemised lines, and
  each line can be checked by hand from the price, the units, and the broker's fees.
- **SC-008**: Units entered to 8 decimal places are shown and used exactly, with no rounding
  in any figure computed from them.
- **SC-009**: Removing or correcting a transaction changes every figure it counted in, and
  the portfolio shows the change on the next view without a reload.
- **SC-010**: No screen of the feature contains a recommendation or a projection of future
  value.

## Assumptions

- **US dollars only.** Every investment amount, fee, and value is in US dollars, as at the
  brokers the personas use. Instruments quoted in other currencies are converted to US
  dollars for valuation only; nothing converted is stored as a transaction amount.
- **One owner.** All holdings belong to the signed-in user; joint positions and splitting
  units or fees between people are out of scope (1-pager 07).
- **Tickers as the price source shows them.** The user enters the symbol as shown on Yahoo
  Finance (VT, BTC-USD, VWRA.L), as the ticker field's hint says.
- **Refresh on demand.** Prices are refreshed when a view that needs them is opened, not on a
  schedule; on a day nobody opens the portfolio there is nothing to keep fresh. Freshness is
  judged by retrieval time; the market time shows whether the market has traded since.
- **What can be corrected.** A correction changes the date, units, amounts, and fee. Changing
  the type, broker, or ticker of a transaction is done by removing it (07-S07) and recording
  it again.
- **No taxes.** The selling estimate is before taxes and says so.
- **No broker deletion.** Removing a broker is not part of any story and is left out.
- **Rounding.** Each fee and each holding's value is rounded half to even to the cent once,
  from exact inputs; totals are sums of those figures, so the parts shown always add up to
  the total shown.
- **Diagrams to update.** The design differs from this spec in the four places below, and
  the plan updates them in the same pull request; the plan's own structural decisions add
  more, all listed in plan.md, "Diagram updates required": units to 8 decimal places rather than 6 (FR-004) in the
  investment transaction and holding of section 1b of the class diagram, the value formula of
  section 10b, and the 07 sequence diagrams (their introduction, the quantities in 07-S01 and
  07-S04, and the valuation step of 07-S02); removing an investment transaction (07-S07), with
  a new 07-S07 sequence diagram that shows the refused removal, the removal and the refused
  correction in section 10a, and 07-S07 in the story table of the sequences README; and, on
  the Portfolio page in section 2d, the Remove action and its confirmation on the
  Transactions tab, the disclosure of a holding's cost and gain (FR-039), and the page's
  error state (FR-022a).
- **Depends on.** Sign-in and per-user data from feature 001. No other feature's data is
  read: investments do not touch transactions, budgets, or the dashboard.
