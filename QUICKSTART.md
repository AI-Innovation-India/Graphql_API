# QUICKSTART — One Command. Full Report.

## How to Run

```bash
node run.js              # QA environment (default)
ENV=dev   node run.js   # Dev environment
ENV=stage node run.js   # Stage environment
```

That's it. The command automatically:
1. Validates your credentials
2. Fetches the live GraphQL schema (introspection)
3. Runs all test cases across all tenants
4. Generates `reports/latest.html` — opens in browser automatically
5. Prints pass/fail summary to terminal

---

## One-Time Setup (Do This Once)

### 1. Fill in your API key
Open `.env.qa` — change only one line:
```
API_KEY=Bearer YOUR_ACTUAL_TOKEN_HERE
```

### 2. Add your tenant IDs
Open `testdata/tenants.json` — add every QA tenant ID:
```json
{
  "qa": [
    { "id": "7F90012C-EBB2-4166-8C97-A58869508997", "label": "QA-Tenant-1" },
    { "id": "SECOND-TENANT-GUID",                   "label": "QA-Tenant-2" },
    { "id": "THIRD-TENANT-GUID",                    "label": "QA-Tenant-3" }
  ]
}
```
Tests with `"forEachTenant": true` run once per tenant. Add 10 tenants → those tests run 10 times automatically.

### 3. Confirm filter values
Open `testdata/filters.json` — confirm valid IDs match your environment:
```json
{
  "assetTypeIds":        { "valid": [6], "all": [1,2,3,4,5,6] },
  "activationStatusIds": { "valid": [3], "all": [1,2,3,4] }
}
```

**After this, you never touch anything again. Just run `node run.js`.**

---

## What the Report Shows

- **Summary**: Total / Passed / Failed with visual progress bar
- **Per operation**: all test cases grouped, with pass/fail badge per group
- **Failures expanded**: exact reason why it failed (e.g. `[page] must be Int but got string: "1"`)
- **Tenant labelled**: each case shows which tenant it ran against
- **Timing**: response time per test case
- **Passed groups collapsed** by default — only failures are open

---

## Folder Reference (What Each Folder Is)

```
d:\graphql_api's\
│
├── run.js               ← THE ONLY COMMAND YOU RUN
│
├── .env.qa              ← Fill in API_KEY once
├── testdata/
│   ├── tenants.json     ← Add all tenant IDs once
│   └── filters.json     ← Confirm filter values once
│
├── testcases/           ← Test scenarios (JSON — no code)
│   └── fleet/
│       └── getAssetsForLaunchpad.json   ← 20 test cases, auto-expanded per tenant
│
├── queries/             ← GraphQL query files (paste from Postman Schema tab)
│   └── fleet/
│       └── getAssetsForLaunchpad.graphql
│
├── reports/
│   └── latest.html      ← Opens automatically after each run
│
└── src/                 ← Engine — DO NOT TOUCH
```

---

## Adding a New API (15 mins, no code)

1. In Postman → Schema tab → find the operation → note the field names and return type
2. Create `queries/<service>/<op>.graphql` — paste the query
3. Copy `testcases/_template.json` → save as `testcases/<service>/<op>.json` → fill in:
   - `operation` — exact name
   - `query` — path to your .graphql file
   - `schemaType` — return type name from schema (enables auto type validation)
   - `defaultVariables` — default inputs
4. Run `node run.js` — new API is automatically included

---

## Test Coverage per API

Every test case JSON covers:

| Category | Examples |
|---|---|
| Happy Path | Valid filters, all fields type-checked, all tenants |
| Filter Combos | Each filter empty, all values, combinations |
| Pagination | size 1/5/10/25/50, page 2, both sort directions, page beyond last |
| Tenant Validation | Non-existent GUID → 0 results, null tenant |
| Auth Negative | No API key, invalid API key |
| Type Violations | String where Int expected → must fail |
| Boundaries | size=9999, page=999, null fields |
