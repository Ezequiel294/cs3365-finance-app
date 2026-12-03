# 05 Multi-Currency — Sequence Diagrams

Module 05 of the [context model](../context.md). There is no base currency. Every
transaction keeps the `currency` and `amountMinor` it was recorded with, which are never
changed, and stores no USD amount and no rate. Rollups, totals, and budgets stay per
currency (features 002 to 004). The rate is used for one thing only: the combined estimate
under the Transactions page's per-currency summary, at the latest BCCR buy rate, computed
when the page is shown and never stored.

`FxService` keeps one shared item in `Aggregates`, `PK = FX#USD-CRC`, `SK = LATEST` (it
replaces the design's per-date `FX#USD-CRC#<date>` items), and checks the BCCR at most once a
day, the first time a page needs the rate. `BccrRateProvider` reads the BCCR endpoint and
token from SSM Parameter Store (`/FinanceApp/bccr/*`) once per Lambda container.

---

### 05-S01 — Show the original currency

**Story:** As Ezequiel, I want to see every amount in the currency it actually occurred in
so that I can check any figure against my bank statement.

```mermaid
sequenceDiagram
    autonumber
    actor U as Ezequiel
    participant UI as Browser
    participant Web as Next.js server
    participant API as ApiFn router
    participant TQ as TransactionQueryService
    participant Tx as Transactions

    U->>UI: Open transactions for October
    UI->>Web: Render /transactions?month=2026-10
    Web->>API: GET /api/transactions?from=2026-10-01&to=2026-10-31
    API->>TQ: list(userId, range)
    TQ->>Tx: Query SK between TXN#2026-10-01 and TXN#2026-10-31~
    TQ-->>Web: Each with its own currency and amountMinor, no converted amount
    Web->>Web: summarize(transactions): count, then spent and in per currency
    Web-->>UI: Summary line, then TransactionTable, each row in its own currency
    UI-->>U: "42 transactions · Spent ₡52,300 · $3,314.91 · In $2,018.67",<br/>a "₡14,000" row next to a "$12.00" row, nothing converted under either
    opt Both currencies have a spent or money in figure other than zero
        Note over Web,UI: The combined estimate line follows the summary (05-S02).<br/>It never replaces or hides a per-currency figure.
    end
```

---

### 05-S02 — The rate behind a combined estimate

**Story:** As Ezequiel, I want to choose a currency for my totals and see which rate
produced them so that I can trust a combined figure enough to use it.

The Transactions page asks for the rate only when each currency of its summary has a spent
or money in figure other than zero. It reads the setting and the rate in parallel, waits at
most 2 seconds for the rate, and combines its own per-currency figures with `combine`
(`shared/fx.ts`), rounding once, half to even. Nothing converted is stored.

```mermaid
sequenceDiagram
    autonumber
    participant Web as Next.js server
    participant API as ApiFn router
    participant Set as SettingsService
    participant Fx as FxService
    participant Agg as Aggregates
    participant SSM as SSM Parameter Store
    participant RP as BccrRateProvider
    participant BCCR as BCCR API

    par Settings
        Web->>API: GET /api/settings
        API->>Set: get(userId)
        Set-->>Web: SettingsView with combinedCurrency (CRC by default)
    and Rate, with a 2 s limit
        Web->>API: GET /api/fx/rate
        API->>Fx: latest(today)
        Fx->>Agg: Get FX#USD-CRC / LATEST
        alt checkedOn is today
            Agg-->>Fx: rateText, rateDate, source
        else failedAt less than 10 minutes ago
            Agg-->>Fx: the stored item as it is, or none
        else Check the BCCR
            opt First call in this Lambda container
                RP->>SSM: GetParameters endpoint and token (decrypted)
            end
            Fx->>RP: latest(today)
            RP->>BCCR: GET {endpoint}/{indicator}/series?fechaInicio=today−7&fechaFin=today&idioma=ES<br/>Authorization: Bearer token, 1.5 s limit
            alt 200 with a positive value on or before today
                BCCR-->>RP: datos[0].series[] with fecha and valorDatoPorPeriodo
                RP-->>Fx: rateText as published, rateDate of that entry
                Fx->>Agg: Put LATEST (checkedOn today, source "BCCR buy rate")<br/>unless the stored rateDate is newer
            else Timeout, error, empty series, or a value that is not positive
                RP-->>Fx: no rate
                Fx->>Agg: Update LATEST set failedAt
            end
        end
        Fx-->>Web: 200 {rate} or {rate: null}, never an error from the BCCR
    end
    Web->>Web: combinedEstimate(summary, rate, combinedCurrency, today)
    alt Rate 7 days old or less
        Web->>Web: combine(own, other, rateText, target) for spent and for in
        Note over Web: "In colones, both currencies together: Spent ≈ ₡1,746,053 · In ≈ ₡1,031,439.<br/>Estimate at ₡510.95 per dollar, BCCR buy rate of Dec 2, 2026."<br/>With an older date it adds its age, e.g. "(4 days old)".
    else More than 7 days old
        Note over Web: "No combined estimate: the latest BCCR rate is from {date}, more than 7 days old."
    else No rate, or no answer within 2 s
        Note over Web: "No combined estimate: the BCCR rate couldn't be loaded."
    end
```

---

### 05-S06 — Import a statement in its own currency

**Story:** As Patricia, I want to import a statement in a currency and have it stay in that
currency so that I can reconcile what I imported against the document I downloaded.

This is the currency step of the CSV pipeline in 01-S02. The two supported statements state
their currency differently (see [Bank Formats](../bank-formats.md)): a BAC statement names it
once, in the `Moneda` field of its first section, and a Banco Nacional statement does not
name it at all, so the account's currency is used. Either way every row keeps that currency
and its original amount, and nothing is converted. An alert or a manual entry carries its
own currency, which may differ from its account's: a "Monto: USD 12.00" alert for a card of
"BAC colones" is a $12.00 purchase on that account, and an account can hold transactions in
both currencies.

```mermaid
sequenceDiagram
    autonumber
    participant P as IngestPipeline
    participant T as TemplateRegistry
    participant Ref as Reference
    participant TS as TransactionService
    participant Ing as Ingestion

    P->>Ref: Get ACCOUNT#id (bank, currency)
    P->>T: detect(lines)
    T-->>P: Template and where it takes the currency from
    alt bac-transacciones-mes: currency from the preamble
        P->>P: currency = Moneda (e.g. USD)
        alt Moneda differs from the account's currency
            P->>Ing: Update IMPORT#id (FAILED, "This statement is in USD,<br/>but the account BAC colones is in CRC.")
        end
    else bn-consulta-saldos: currency from the account
        P->>P: currency = account currency
    end
    loop Each row
        alt Currency missing or not CRC or USD
            P->>P: Row error "unknown currency"
        else
            P->>TS: save(currency, amountMinor unchanged)
            Note over TS: Rollups and the CURRENCY#<currency> count move in the same write.
        end
    end
    Note over P,TS: The original amount is stored exactly as it appears in the file.<br/>The account's other transactions, in either currency, neither refuse nor convert the import.
```
