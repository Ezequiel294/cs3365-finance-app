# Architecture

Personal AWS account, region `us-east-2` (the only Region the project allows). CloudFront is global.
The editable draw.io version with AWS icons is [`architecture.drawio`](./architecture.drawio).

```mermaid
flowchart LR
    %% External actors
    browser["User browser<br/>server-rendered pages, lists, and SVG charts<br/>client components: nav menu, dialogs, forms,<br/>their buttons, toasts, import wizard"]
    gmail["Gmail inbox + Apps Script<br/>(runs every 5 min)"]
    bccr["BCCR exchange-rate API<br/>(external)"]
    prices["Market price APIs (external)<br/>Yahoo Finance chart API, no key"]
    dns["Public DNS (external)<br/>the banks' DKIM keys"]

    subgraph aws["AWS Cloud"]
        subgraph global["Global edge"]
            cf["CloudFront<br/>*.cloudfront.net"]
            cff["CloudFront Functions<br/>(request routing)"]
        end

        subgraph region["Region us-east-2"]
            subgraph web["FinanceAppP3Web stack (cdk-nextjs)"]
                nx["Lambda (Function URL)<br/>Next.js server (front end)<br/>pages (RSC) · Server Actions<br/>app shell + UI kit (Tailwind CSS v4)<br/>SVG chart components"]
                s3static[("S3<br/>static assets")]
                s3cache[("S3<br/>Next.js cache")]
                ddbcache[("DynamoDB<br/>cache tags")]
                cors["Custom resource<br/>sets the raw-ingest CORS rule<br/>(CloudFront origin, localhost:3000)"]
            end

            subgraph api["FinanceAppP3Api stack"]
                apigw["API Gateway (HTTP API)<br/>Cognito JWT authorizer<br/>/api/* · /ingest/gmail"]
                apifn["Lambda: ApiFn<br/>router → services → repositories<br/>+ IngestPipeline (email)"]
                s3raw[("S3: raw-ingest<br/>emails + CSVs<br/>private, SSE-S3 (AES-256)<br/>expire after 30 days<br/>CORS: POST from app origin")]
                worker["Lambda: ImportWorkerFn<br/>CSV statements, 3,008 MB, 60 s<br/>(same code bundle)"]
                ssm["SSM Parameter Store<br/>BCCR token, optional"]
                cognito["Cognito<br/>user pool + app client"]
            end

            subgraph data["FinanceAppP3Data stack (DynamoDB on-demand, PITR, RETAIN)"]
                tTx[("Transactions")]
                tInv[("InvestmentTransactions")]
                tAgg[("Aggregates<br/>rollups · holdings · budgets · FX")]
                tRef[("Reference<br/>categories · tags · budgets<br/>accounts · rules · brokers")]
                tIng[("Ingestion<br/>connections · tokens<br/>messages · imports<br/>TTL on unparsed entries")]
                seed["Deploy-time seed<br/>(custom resource)<br/>GlobalCatalogSeed"]
            end

            cw["CloudWatch<br/>logs · metrics"]
        end
    end

    %% Web request path
    browser -->|HTTPS| cf
    cff -.-|routing| cf
    cf -->|"/_next/static/*"| s3static
    cf -->|"pages, Server Actions<br/>(OAC, SigV4)"| nx
    nx <-->|cache| s3cache
    nx <-->|tags| ddbcache
    nx -.->|"sign-in, session cookie"| cognito
    nx -->|"/api/* + JWT"| apigw

    %% Ingestion paths
    gmail -->|"POST /ingest/gmail<br/>(ingest token, raw MIME)"| apigw
    browser -.->|"CSV statement upload<br/>(presigned POST, max 1 MiB)"| s3raw
    s3raw -->|"S3 event<br/>imports/*.csv"| worker
    cors -.->|"PutBucketCors<br/>(on deploy)"| s3raw

    %% API internals
    apigw --> apifn
    apigw -.->|verifies JWT| cognito
    apifn -->|"raw email, presigned POST,<br/>list and delete raw/ on Disconnect"| s3raw
    apifn -->|"read / write<br/>TransactWriteItems"| data
    seed -.->|"global categories<br/>(on deploy)"| tRef
    worker -->|"write imported<br/>transactions"| data
    apifn -.->|reads token| ssm
    apifn -->|"latest CRC/USD buy rate<br/>(FxService, checked once a day, feature 05)"| bccr
    apifn -->|"quotes + FX pairs<br/>(PriceClient, cached 15 min)"| prices
    apifn -->|"DKIM key lookup<br/>(a failed lookup is a 503,<br/>the script resends)"| dns
    apifn -.-> cw
    worker -.-> cw
    nx -.-> cw
```

**Legend:** solid arrow = request or data flow; dashed arrow = auth check, direct upload, config read, logging, or a deploy-time write.

`ApiFn` reads the BCCR endpoint and token under `/FinanceApp/bccr/*` once per Lambda
container (feature 05; the buy-rate series `317` is its own `BCCR_INDICATOR`) and calls the BCCR with a 1.5-second limit, so a page that waits for the rate
never waits more than 2 seconds.
All stack, table, function, and role names start with `FinanceApp`; Part 3 uses the
prefix `FinanceAppP3`. Feature 001 deploys the `Transactions`, `Reference`, and `Ingestion`
tables. Feature 002 adds `Aggregates`, which from then on holds the category and tag
rollups (per month and currency); its holdings, budget, and FX items arrive with the
features that use them. Feature 007 adds the `InvestmentTransactions` table (without an
index: a holding's trades are read with a consistent query of the user's `INV#` items) and
DynamoDB TTL on `Aggregates` (`ttl`, set only on `PRICE#` items).

## Layers

| Layer | Runtime elements | Designed in |
|---|---|---|
| Front end | The Next.js server Lambda renders every page, including its charts, and runs the Server Actions. CloudFront and S3 serve the static assets. The browser runs only the client components | [Class diagram section 2](class-diagram.md#2-nextjs-layer) |
| Back end | API Gateway, `ApiFn`, and `ImportWorkerFn` | Class diagram sections 3 to 10 |
| Data | Five DynamoDB tables and the deploy-time seed of the global categories, the `raw-ingest` bucket, SSM parameters | Class diagram sections 1, 3c, and 6 |
| External services | Gmail with Apps Script, BCCR, the market price APIs, Cognito | [Context model](context.md) |

**Front-end elements**

| Element | Where it runs | What it is |
|---|---|---|
| Pages | Next.js server (React Server Components) | One per route. Each loads its data on the server, in parallel where a page needs several reads, and returns finished HTML |
| Server Actions | Next.js server | The UI controllers: every create, edit, and delete goes through one, which calls `/api/*` with the user's token |
| App shell and UI kit | Next.js server, with a few client components | The navigation and about twenty shared components (`PageHeader`, `StatTile`, `DataTable`, `Dialog`, `EmptyState`, ...), styled with Tailwind CSS v4 from one set of design tokens. No component library |
| Chart components | Next.js server | Hand-written SVG and HTML (`BarList`, `SegmentedBar`, `ColumnChart`, `LineChart`, `Meter`). No chart library and no client JavaScript |
| Client components | Browser | Only what needs the browser: the nav menu, dialogs and their forms, chip pickers, copy buttons, toasts, the import wizard, and the small components that open a dialog or send one decision from a server-rendered list (for example `TransactionRow`, `PairActions`, `AccountButton`) |
| Loading and error states | Next.js server and browser | A `loading.tsx` skeleton and an `error.tsx` per route |

Charts are rendered on the server so that a page's answer is in the first HTML the phone
receives: it is readable without interaction (04-S01), it counts inside the 1.5-second
render budget of one-pager 04, and it adds no JavaScript to download. Naming no component
or chart library keeps the bundle small and makes both code generators build the same
components from the same specification instead of each choosing its own.

**Notes for the runtime elements added or tightened in this iteration**

- **Market price APIs.** `ApiFn` calls the Yahoo Finance chart API
  (`query1.finance.yahoo.com/v8/finance/chart/{symbol}`) with a browser `User-Agent`. It
  needs no key and no SSM parameter. Lambdas run outside a VPC, so it is reached over the
  internet like BCCR. Quotes are cached in `Aggregates` as `PRICE#<ticker>` (`SK = LATEST`).
  The refreshes of one request share a 7-second budget, and after a failed refresh a ticker
  is not asked again for 2 minutes.
- **Statement uploads.** The presigned POST limits the object key to
  `imports/<userId>/<importId>.csv` and the size to 1 byte to 1 MiB, and expires after 5
  minutes. The `raw-ingest` bucket has a CORS rule that allows `POST` from the CloudFront
  domain and from `http://localhost:3000`. The Api stack creates the bucket without a CORS
  configuration, and a custom resource in the Web stack, which knows the CloudFront domain,
  sets the rule with `PutBucketCors` once the distribution exists, so the two stacks do not
  depend on each other. The bucket has an event notification for `ObjectCreated` with
  prefix `imports/` and suffix `.csv` that invokes `ImportWorkerFn`. Raw emails are stored
  under `raw/` and never start the worker. Objects under `raw/` and `imports/` expire after
  30 days. `ImportWorkerFn` reads no exchange rate: statement amounts keep their currency. It
  runs with 3,008 MB and a 60 s timeout; a 5,000-row file takes about 10 s, spent waiting on
  its conditional writes (research R10 of feature 001). When the browser's upload fails, the
  wizard reports it (`POST /api/imports/{id}/upload-failed`) and the file's claim is freed. A
  claim left `UPLOADING` after the upload link expired (5 minutes) or `PROCESSING` past the
  worker's limit (2 minutes) is taken back, so the file can be imported again.
- **Bank alert emails.** `ApiFn` checks each alert's DKIM signature against the bank's key in
  public DNS. When the key cannot be looked up (a DNS failure or a DKIM `temperror`), it
  answers `503` and releases the email's claim, so the Gmail script sends it again on its next
  run instead of the alert being rejected. The `Ingestion` table has DynamoDB TTL on `ttl`,
  which removes "Emails not understood" entries after 30 days.
- **Encryption at rest (feature 06).** Every table in the Data stack uses DynamoDB's default
  encryption at rest (AES-256 under an AWS owned key); no KMS key is created, since the
  account allows none. The `raw-ingest` bucket states SSE-S3 (AES-256) as its default
  encryption, and the synth test fails a change that turns it off or a table that disables
  SSE.
- **Disconnect (feature 06).** `ApiFn` lists `raw/<userId>/` for the Connections page's held
  count and deletes it on Disconnect and "Delete them now" (`grantReadWrite` already gives it
  `s3:List*` and `s3:DeleteObject*` on the bucket).
- **Supported banks.** The ingestion paths read BAC Credomatic and Banco Nacional statements
  and alert emails only; their formats are in [Bank Formats](bank-formats.md).
- **Global catalog seed.** The Data stack contains a CloudFormation custom resource
  (`AwsCustomResource` calling DynamoDB `BatchWriteItem`) that writes the sixteen global
  categories to `Reference` as `PK = GLOBAL`, `SK = CAT#<id>` when the stack is created and
  whenever the list of items changes, not on every deployment: the items are the call's
  parameters, so CloudFormation runs it again only when they change. The writes are plain
  puts of fixed items, so repeating them changes nothing. The list is in
  [class diagram section 6](class-diagram.md#catalog-and-settings).
- **Front end.** The Next.js Lambda gains no new AWS resource in this iteration; the UI kit
  and the charts are code inside the same bundle.
