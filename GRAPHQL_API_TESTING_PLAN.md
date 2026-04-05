# GraphQL API Testing Plan — TracKing_Next_APIs

> **Project**: TracKing_Next_APIs (Postman)
> **Tool**: Postman **Enterprise** (shared collection — group-synced)
> **Environments**: Cloud Dev | Cloud QA | Cloud Stage | Cloud Production | Local Dev
> **Base Endpoint (QA)**: `https://fleet-service-tk2-qa.bravepebble-ac9b6ecc.eastus.azurecontainerapps.io/admin/graphql`
> **Last Updated**: 2026-04-05
>
> ⚠️ **IMPORTANT — Enterprise Constraint**: The `TracKing_Next_APIs` collection is shared across onshore groups via Postman Enterprise. **Do NOT modify requests directly in the shared collection** — all changes sync to the entire group. All test work must happen in a **forked personal copy** (see Section 0 below).

---

## Table of Contents

1. [Overview & Goals](#1-overview--goals)
2. [API Inventory](#2-api-inventory)
3. [Test Strategy](#3-test-strategy)
4. [GraphQL Type System & Type Contract Assertions](#4-graphql-type-system--type-contract-assertions)
5. [Reusable Type Assertion Library (Postman)](#5-reusable-type-assertion-library-postman)
6. [Test Cases — Fleet Service](#6-test-cases--fleet-service)
7. [Test Cases — Account Service](#7-test-cases--account-service)
8. [New API Onboarding Template](#8-new-api-onboarding-template)
9. [Negative & Edge Cases — Universal Patterns](#9-negative--edge-cases--universal-patterns)
10. [Assertion Patterns (Postman Scripts)](#10-assertion-patterns-postman-scripts)
11. [Environment Variable Strategy](#11-environment-variable-strategy)
12. [Postman Collection Structure & Scripts](#12-postman-collection-structure--scripts)
13. [Progress Tracker](#13-progress-tracker)

---

## 0. Enterprise Constraint & Automation Strategy

### The Problem
`TracKing_Next_APIs` is a **Postman Enterprise shared collection** synced across groups. Two compounding issues:
1. **You edit → onshore group gets it**: Any test script, pre-request script, or query change you make syncs to all group members immediately
2. **They edit → you lose it**: If the onshore team updates a request you've added tests to, their version can overwrite yours

**Conclusion: Postman is not a safe place to write and own test scripts for this collection.**

### The Vision — Standalone Automation Framework

```
BEFORE (Fragile)                          AFTER (Owned, Automated)
────────────────────────────────          ──────────────────────────────────────────
Postman shared collection         →       Standalone Node.js test framework
  └── Test scripts live in Postman        d:\graphql_api's\src\tests\
  └── Syncs to whole group                  └── Lives only on your machine / git repo
  └── Manual "Send" button                  └── npm run test:qa  (one command)
  └── No version control                    └── ENV=stage npm test  (switch env)
  └── Overwritten by team changes           └── Git versioned, fully owned by you
```

### What the Framework Does
- Reads GraphQL endpoints **directly** — zero Postman dependency
- Runs all test suites with `npm run test:qa` (or dev/stage/prod)
- Enforces **type contracts** in code — `assetCount` returned as string fails the test
- Generates an **HTML report** in `reports/test-report.html`
- Is completely invisible to the onshore group — no Postman, no shared workspace

### Postman's New Role (Read-Only Reference)
Postman is now only used to:
- **Look up** query structures from the Schema tab (green dot = schema already loaded)
- **Check** what new APIs the team has added
- **Verify** endpoint URLs and auth patterns
- **Optionally export schema** (alternative to running introspect.js)

You write zero test scripts in Postman. All assertions and test logic live in `d:\graphql_api's\`.

---

### How to Get the Schema (3 Options — Pick One)

#### Option A: VS Code Terminal (Recommended — fully automatic)
```bash
# Fill in API_KEY in .env.qa first, then:
node scripts/introspect.js
# → saves schema.json and typemap.json automatically
```

#### Option B: From Postman Schema Tab (No terminal needed)
1. In Postman → **Internal Graphql** collection → click **Schema** tab
2. The schema is already loaded (green dot = live)
3. Click the **download/export icon** on the Schema tab
4. Save as `schema-raw.json` in `d:\graphql_api's\`
5. Run in VS Code terminal:
   ```bash
   node scripts/convert-schema.js
   ```
   → produces `typemap.json` from your exported file

#### Option C: Postman Introspection Request (Manual query in Postman)
1. Create a new POST request in Postman to the GraphQL endpoint
2. In the Query tab, paste the introspection query from `scripts/introspect-postman.md`
3. Hit Send → **Save Response** → save as `schema-raw.json` in `d:\graphql_api's\`
4. Run `node scripts/convert-schema.js`

> **Note**: `introspect.js` can NOT run inside Postman's script environment (Postman sandbox has no file system or Node.js modules). It runs in the VS Code terminal only. Options B and C let you avoid the terminal entirely if preferred.

### The Safe Approach — Fork (If Still Needed for Reference)

```
Shared Collection (DO NOT TOUCH)          Personal Workspace (Work Here)
────────────────────────────────          ──────────────────────────────
TracKing_Next_APIs [Enterprise]    ──→    TracKing_Next_APIs [FORK - My Tests]
  ├── Fleet Service                           ├── Fleet Service
  │   ├── Get Asset List          ←reads      │   ├── Get Asset List (+ Test Scripts)
  │   └── Get Asset Detail        ←reads      │   └── Get Asset Detail (+ Test Scripts)
  └── Account Service                         └── Account Service
                                                  ├── Get User List (+ Test Scripts)
                                                  └── Get User Detail (+ Test Scripts)
```

### Step-by-Step: Fork the Collection (Do This First)

1. In Postman, find `TracKing_Next_APIs` in Collections sidebar
2. Click the `...` (three dots) next to the collection name
3. Select **"Create a Fork"**
4. Name it: `TracKing_Next_APIs — MY TESTS [Dinesh]`
5. Choose **your personal workspace** (not the shared team workspace)
6. Uncheck **"Watch original collection"** (so upstream changes don't silently overwrite your test scripts)
7. Click **"Fork Collection"**

> **Result**: You now have a private copy. Adding test scripts, assertions, or pre-request scripts to the fork has **zero impact** on the shared collection.

### What You Can Safely Edit vs Not

| Action | Safe? | Why |
|---|---|---|
| Add test scripts to **forked** requests | ✅ Yes | Fork is private to your workspace |
| Add pre-request scripts to **forked** collection | ✅ Yes | Private |
| Create new environment variables | ✅ Yes | Environments are workspace-scoped |
| Run **forked** collection via Newman (CLI) | ✅ Yes | Local run, nothing shared |
| Edit requests in the **original shared** collection | ❌ No | Syncs to all group members |
| Add test scripts to **original shared** collection | ❌ No | Syncs to all group members |
| Merge fork back to parent without review | ❌ No | Would push your test scripts to everyone |

### Syncing New APIs from Shared → Fork

When the onshore team adds new requests to the shared collection:
1. Go to your fork → click **"Pull Changes"**
2. Review what's new (query, headers, variables)
3. Pull to update your fork's request structure
4. Then add your test scripts to the newly pulled requests **in the fork**

### Environment Strategy (Shared vs Personal)

- **Shared environments** (Cloud QA, Cloud Dev, etc.) already exist — use them read-only for base URL and API keys
- Create a **personal environment** called `MY TESTS — QA` that inherits shared values but lets you add test-specific variables (`capturedAssetId`, `capturedUserId`, etc.) without polluting shared envs

---

### Automation Framework — Architecture

```
THE CORE IDEA: 1 JSON file = 1 API fully tested. No scripting per API.

┌─────────────────────────────────────────────────────────────────┐
│  YOU ADD                    │  FRAMEWORK HANDLES AUTOMATICALLY  │
│  ─────────                  │  ──────────────────────────────    │
│  testcases/fleet/api.json   │  → Runs all cases in the file     │
│  src/queries/fleet/api.gql  │  → Validates ALL field types       │
│                             │  → Auth negative (built-in)        │
│                             │  → HTML report generation          │
│                             │  → Multi-environment switching     │
└─────────────────────────────────────────────────────────────────┘

d:\graphql_api's\
│
├── scripts/
│   └── introspect.js             ← Fetches full schema → saves typemap.json
│
├── schema.json                   ← Full GraphQL schema (auto-generated)
├── typemap.json                  ← FieldName → Type map (auto-generated)
│
├── testcases/                    ← ADD NEW APIs HERE (JSON only, no code)
│   ├── _template.json            ← Copy this for each new API
│   └── fleet/
│       └── getAssetsForLaunchpad.json  ← 10 test cases, no code
│
├── src/
│   ├── config/env.js             ← ENV=qa/dev/stage switcher
│   ├── client/graphqlClient.js   ← 3 clients: auth / unauth / invalidAuth
│   ├── core/
│   │   ├── schemaValidator.js    ← Auto type-checks ANY response vs schema
│   │   └── testRunner.js         ← Reads JSON → executes → collects results
│   ├── queries/                  ← .graphql files (copy from Postman Schema tab)
│   │   └── fleet/
│   │       └── getAssetsForLaunchpad.graphql
│   ├── utils/
│   │   └── typeAssertions.js     ← Manual assertInt(), assertBool() helpers
│   └── tests/
│       └── driven.test.js        ← ONE file that auto-discovers all JSON cases
│
└── reports/test-report.html      ← Auto-generated HTML report
```

### Run Commands

```bash
# Step 0: Fetch schema (run once, then re-run when API changes)
npm run introspect

# Run all tests against QA
npm run test:qa

# Run against different environments
ENV=dev npm test
ENV=stage npm test

# Run only fleet tests
npm run test:fleet

# Generate HTML report
npm run test:report
```

---

## 1. Overview & Goals

### Problem Statement
Working with multiple GraphQL APIs across several environments while simultaneously handling other tasks makes it hard to:
- Consistently test all cases (happy path, negative, edge cases)
- Enforce **strict data type contracts** (e.g., `assetCount` must be `Int`, not string `"5"`)
- Write proper assertions per response field
- Maintain environment-specific configurations
- Scale testing as new APIs are added

### Goals
- [ ] Cover **happy path** scenarios for all endpoints
- [ ] Cover **negative test** scenarios (invalid input, missing auth, wrong types)
- [ ] Cover **edge cases** (empty arrays, boundary values, null fields)
- [ ] **Enforce type contracts** — every response field asserted against its declared GraphQL type
- [ ] Write **Postman test scripts** with clear assertions for every response field
- [ ] Make tests **environment-agnostic** using Postman variables
- [ ] Provide a **reusable template** so any new API can be onboarded quickly
- [ ] Document **expected vs actual** behavior for each case

---

## 2. API Inventory

> This is a living inventory. Add new APIs as they are discovered in Postman Schema tab.

### Internal GraphQL → SARAH Graphql

#### Fleet Service
| Request Name | Operation | Auth Required | Types Documented | Status |
|---|---|---|---|---|
| Get Asset List | `getAssetsForLaunchpad` | Yes (API Key) | Partial | 🟡 In Progress |
| Get Asset List - No Api Key | `getAssetsForLaunchpad` | No | Partial | 🟡 In Progress |
| Get Asset Detail | TBD | Yes (API Key) | No | ⬜ Todo |
| Get Asset Detail - No Api Key | TBD | No | No | ⬜ Todo |

#### Account Service
| Request Name | Operation | Auth Required | Types Documented | Status |
|---|---|---|---|---|
| Get User List | TBD | Yes (API Key) | No | ⬜ Todo |
| Get User List - No Api Key | TBD | No | No | ⬜ Todo |
| Get User Detail | TBD | Yes (API Key) | No | ⬜ Todo |
| Get User Detail - No Api Key | TBD | No | No | ⬜ Todo |

### Additional Schema Operations (Discovered — To Be Added)
> Expand each row as you explore them in the Postman Schema tab

| Operation | Return Type | Auth | Status |
|---|---|---|---|
| `assetViewDetails` | `AssetViewDetailsResponseDto` | TBD | ⬜ Unexplored |
| `getCustomerFuelSavings` | `CustomerFuelSavingsResponse` | TBD | ⬜ Unexplored |
| `getBulkAssetActivationStatus` | `[AssetBulkActivationResponse]` | TBD | ⬜ Unexplored |
| `getBulkDevicePropertiesForRegistration` | `FleetService...` | TBD | ⬜ Unexplored |
| `getEquipmentSummary` | `EquipmentSummary` | TBD | ⬜ Unexplored |
| `getAssetsWithAssetGroupIds` | `[AssetIdNameDto]` | TBD | ⬜ Unexplored |
| `assetCount` | `Int!` | TBD | ⬜ Unexplored |
| `assetCountV2` | `Int!` | TBD | ⬜ Unexplored |
| `getSecondarySearchCriteria` | `SecondarySearchCriteriaList` | TBD | ⬜ Unexplored |
| `getSecondarySearchCriteriaV2` | `SecondarySearchCriteria` | TBD | ⬜ Unexplored |
| `assetSearch` | `response` | TBD | ⬜ Unexplored |
| `assetSearchV2` | `response` | TBD | ⬜ Unexplored |
| *(Add more as discovered)* | | | |

---

## 3. Test Strategy

### Test Categories (Applied to Every Endpoint)

```
Each API Endpoint
├── 1. Happy Path
│   ├── Valid inputs → assert response shape
│   ├── Assert every field's DATA TYPE matches schema declaration
│   └── Assert business rules (totals match, pagination math)
│
├── 2. Negative Tests
│   ├── 2a. Auth failures (no API key, invalid key, expired token)
│   ├── 2b. Wrong input types (String where Int expected, etc.)
│   ├── 2c. Non-existent IDs (valid format, unknown record)
│   └── 2d. Missing required fields (omit non-nullable inputs)
│
├── 3. Edge Cases
│   ├── 3a. Empty arrays/lists for filter fields
│   ├── 3b. Pagination boundaries (page 0, size 0, size 1, max size)
│   ├── 3c. Null values for nullable fields
│   ├── 3d. Very long strings, special characters in string fields
│   └── 3e. All optional filters omitted (fetch all)
│
└── 4. Type Contract Assertions (NEW — applies to every test)
    ├── 4a. Int fields must be number, must be integer (not 5.5)
    ├── 4b. Float fields must be number (5.5 allowed, "5.5" not)
    ├── 4c. String fields must be string (not number 5)
    ├── 4d. Boolean fields must be true/false (not "true"/"false"/0/1)
    ├── 4e. ID fields must be string or number (never null if ID!)
    ├── 4f. Non-null (!) fields must never be null/undefined
    └── 4g. List fields must be arrays (never a single object)
```

### GraphQL-Specific Notes
- GraphQL always returns HTTP 200 — **errors appear in the response body** under `errors[]`
- Always assert **absence of `errors` key** for happy path
- Always assert **presence of `errors` key** for negative tests
- Schema errors (`Cannot query field`) vs resolver errors (`Not found`) are different error types
- A field declared `Int!` (non-nullable Int) returning `null` is a **resolver bug** — must assert this
- GraphQL coerces types at the query level — passing `"6"` where `Int` is expected may be auto-coerced or rejected depending on implementation

---

## 4. GraphQL Type System & Type Contract Assertions

### Why Type Contracts Matter
GraphQL schemas are typed contracts. If the schema says `assetCount: Int!` it means:
- The value **must** be a JavaScript `number`
- The value **must** be a whole integer (no decimals)
- The value **must NOT** be `null`
- The value **must NOT** be a string like `"5"` or `"five"`

If you get `"5"` (string) back instead of `5` (number), the API has broken its contract — even if the data looks correct to a human eye.

### GraphQL Scalar Types Reference

| GraphQL Type | JS Type | Nullable? | Example Valid | Example Invalid |
|---|---|---|---|---|
| `Int` | `number` (integer) | Yes (can be null) | `5`, `0`, `-3` | `"5"`, `5.5`, `null` (if `Int!`) |
| `Int!` | `number` (integer) | **No — never null** | `5`, `0` | `null`, `"5"`, `5.5` |
| `Float` | `number` | Yes | `5.5`, `0.0`, `5` | `"5.5"`, `null` (if `Float!`) |
| `Float!` | `number` | **No** | `5.5`, `3` | `null`, `"5.5"` |
| `String` | `string` | Yes | `"hello"`, `""` | `5`, `true`, `null` (if `String!`) |
| `String!` | `string` | **No** | `"hello"` | `null`, `5`, `true` |
| `Boolean` | `boolean` | Yes | `true`, `false` | `"true"`, `1`, `0`, `null` (if `Boolean!`) |
| `Boolean!` | `boolean` | **No** | `true`, `false` | `null`, `"true"`, `1` |
| `ID` | `string` or `number` | Yes | `"abc-123"`, `42` | `null` (if `ID!`), `{}` |
| `ID!` | `string` or `number` | **No** | `"abc-123"` | `null`, `{}` |
| `[Int]` | `array` of numbers | Array can be null | `[1, 2, 3]`, `[]`, `null` | `5`, `["5"]` |
| `[Int!]!` | `array` of numbers | Neither null | `[1, 2]`, `[]` | `null`, `[null, 2]`, `["1"]` |

### Common Type Contract Violations to Watch For

```
Schema says          Response sends       Verdict
-----------          --------------       -------
assetCount: Int!     "5" (string)         FAIL — wrong type
assetCount: Int!     null                 FAIL — non-nullable returned null
assetCount: Int!     5.7                  FAIL — not an integer
last: Boolean!       "true" (string)      FAIL — wrong type
last: Boolean!       1 (number)           FAIL — wrong type
totalPages: Int!     0                    PASS — zero is valid Int
assets: [Asset!]!    null                 FAIL — non-nullable list is null
assets: [Asset!]!    {}  (object)         FAIL — should be array
tenantId: String!    null                 FAIL — non-nullable returned null
price: Float!        "9.99"              FAIL — string not float
```

---

## 5. Reusable Type Assertion Library (Postman)

> Copy this block into your Postman **Collection Pre-request Script** or paste at top of each test script.
> This library lets you assert any field's type in one line.

```javascript
// ============================================================
// TYPE ASSERTION LIBRARY — TracKing GraphQL Tests
// Paste in Collection Pre-request Script so all tests can use it
// ============================================================

/**
 * Assert a single field matches its declared GraphQL type.
 *
 * @param {*}       value        - The actual value from the response
 * @param {string}  fieldPath    - Human-readable field path for error messages (e.g. "assets[0].count")
 * @param {string}  gqlType      - GraphQL type string: "Int", "Int!", "Float", "String!", "Boolean", "ID", etc.
 * @param {boolean} allowEmpty   - For arrays: allow empty array (default true)
 */
function assertType(value, fieldPath, gqlType, allowEmpty = true) {
    const isNonNull = gqlType.endsWith("!");
    const baseType  = gqlType.replace(/[!\[\]]/g, "").trim();
    const isList    = gqlType.includes("[");

    // Non-null check
    if (isNonNull) {
        pm.test(`${fieldPath} must not be null (declared ${gqlType})`, () => {
            pm.expect(value, `${fieldPath} is null but type is ${gqlType}`).to.not.be.null;
            pm.expect(value, `${fieldPath} is undefined but type is ${gqlType}`).to.not.be.undefined;
        });
    }

    // If value is null and field is nullable — no further checks needed
    if (value === null || value === undefined) return;

    // List type check
    if (isList) {
        pm.test(`${fieldPath} must be an array (declared ${gqlType})`, () => {
            pm.expect(value, `${fieldPath} should be array, got ${typeof value}`).to.be.an("array");
        });
        if (value && value.length > 0) {
            // Check inner type for each element
            const innerType = gqlType.replace(/^\[/, "").replace(/\]!?$/, "");
            value.forEach((item, i) => assertType(item, `${fieldPath}[${i}]`, innerType));
        }
        return;
    }

    // Scalar type checks
    switch (baseType) {
        case "Int":
            pm.test(`${fieldPath} must be an integer (declared ${gqlType})`, () => {
                pm.expect(value, `${fieldPath} = ${JSON.stringify(value)} — expected integer number, got ${typeof value}`)
                  .to.be.a("number");
                pm.expect(Number.isInteger(value), `${fieldPath} = ${value} — expected whole integer, not float`)
                  .to.be.true;
            });
            break;

        case "Float":
            pm.test(`${fieldPath} must be a number (declared ${gqlType})`, () => {
                pm.expect(value, `${fieldPath} = ${JSON.stringify(value)} — expected float/number, got ${typeof value}`)
                  .to.be.a("number");
            });
            break;

        case "String":
            pm.test(`${fieldPath} must be a string (declared ${gqlType})`, () => {
                pm.expect(value, `${fieldPath} = ${JSON.stringify(value)} — expected string, got ${typeof value}`)
                  .to.be.a("string");
            });
            break;

        case "Boolean":
            pm.test(`${fieldPath} must be a boolean (declared ${gqlType})`, () => {
                pm.expect(value, `${fieldPath} = ${JSON.stringify(value)} — expected boolean true/false, got ${typeof value}`)
                  .to.be.a("boolean");
                // Extra guard: reject 0, 1, "true", "false"
                pm.expect(value === true || value === false,
                  `${fieldPath} must be literal true or false, not ${JSON.stringify(value)}`)
                  .to.be.true;
            });
            break;

        case "ID":
            pm.test(`${fieldPath} must be a string or number (declared ${gqlType})`, () => {
                const validId = typeof value === "string" || typeof value === "number";
                pm.expect(validId, `${fieldPath} = ${JSON.stringify(value)} — ID must be string or number`)
                  .to.be.true;
            });
            break;

        default:
            // Custom object types — just ensure it's not a primitive
            pm.test(`${fieldPath} must be an object (declared ${gqlType})`, () => {
                pm.expect(value, `${fieldPath} should be object for type ${baseType}`)
                  .to.be.an("object");
            });
    }
}

// ============================================================
// CONVENIENCE WRAPPERS
// ============================================================

/** Assert field is Int (whole number, not string, not float) */
function assertInt(value, fieldPath)          { assertType(value, fieldPath, "Int"); }

/** Assert field is Int! (whole number, never null) */
function assertIntRequired(value, fieldPath)  { assertType(value, fieldPath, "Int!"); }

/** Assert field is Float */
function assertFloat(value, fieldPath)        { assertType(value, fieldPath, "Float"); }

/** Assert field is Float! */
function assertFloatRequired(value, fieldPath){ assertType(value, fieldPath, "Float!"); }

/** Assert field is String */
function assertString(value, fieldPath)       { assertType(value, fieldPath, "String"); }

/** Assert field is String! (non-null) */
function assertStringRequired(value, fieldPath){ assertType(value, fieldPath, "String!"); }

/** Assert field is Boolean */
function assertBoolean(value, fieldPath)      { assertType(value, fieldPath, "Boolean"); }

/** Assert field is Boolean! (non-null, must be literal true/false) */
function assertBoolRequired(value, fieldPath) { assertType(value, fieldPath, "Boolean!"); }

/** Assert field is ID */
function assertId(value, fieldPath)           { assertType(value, fieldPath, "ID"); }

/** Assert field is ID! (non-null) */
function assertIdRequired(value, fieldPath)   { assertType(value, fieldPath, "ID!"); }

/** Assert field is an array */
function assertArray(value, fieldPath)        { assertType(value, fieldPath, "[Any]"); }

/** Assert field is a non-null, non-empty array */
function assertNonEmptyArray(value, fieldPath) {
    assertType(value, fieldPath, "[Any]!");
    pm.test(`${fieldPath} must not be empty`, () => {
        pm.expect(value.length).to.be.greaterThan(0);
    });
}

// ============================================================
// USAGE EXAMPLES (see Section 6 for real test cases)
// ============================================================
/*
const r = pm.response.json().data.getAssetsForLaunchpad;

assertIntRequired(r.page,           "page");
assertIntRequired(r.size,           "size");
assertIntRequired(r.totalElements,  "totalElements");
assertIntRequired(r.totalPages,     "totalPages");
assertBoolRequired(r.last,          "last");
assertInt(r.totalTenants,           "totalTenants");
assertInt(r.activatedAssets,        "activatedAssets");
assertArray(r.assets,               "assets");

// For each asset in the list:
r.assets.forEach((asset, i) => {
    assertIdRequired(asset.id,       `assets[${i}].id`);
    assertStringRequired(asset.name, `assets[${i}].name`);
    assertInt(asset.assetCount,      `assets[${i}].assetCount`);
    // etc.
});
*/
```

### Quick-Reference: One-Liner Type Assertions

```javascript
// Instead of writing multiple lines, use these anywhere:
pm.expect(val).to.be.a("number");                          // any number
pm.expect(Number.isInteger(val)).to.be.true;               // whole integer
pm.expect(val).to.be.a("string");                         // string
pm.expect(val).to.be.a("boolean");                        // boolean
pm.expect(val === true || val === false).to.be.true;      // strict boolean (not 0/1)
pm.expect(val).to.be.an("array");                         // list field
pm.expect(val).to.not.be.null.and.not.be.undefined;       // non-null check
pm.expect(val).to.be.at.least(0);                         // non-negative number
pm.expect(val).to.be.within(1, 100);                      // range check
pm.expect(val).to.match(/^[0-9a-f-]{36}$/i);             // GUID format
```

---

## 6. Test Cases — Fleet Service

### 6.1 `getAssetsForLaunchpad` — Get Asset List

#### Known Input Schema
```graphql
filter: AdminAssetFilterInput {
  tenantId: String           # nullable
  assetTypeIds: [Int]        # list of integers
  deviceTypeIds: [Int]       # list of integers
  activationStatusIds: [Int] # list of integers
  serviceLevelIds: [Int]     # list of integers
}
pagination: {
  sortDirection: String      # "asc" | "desc"
  page: Int                  # 1-based
  size: Int                  # items per page
  sortBy: String             # field name or asset identifier
}
```

#### Known Response Schema (`AdminAssetPageResponse`)
| Field | GraphQL Type | JS Type | Nullable | Notes |
|---|---|---|---|---|
| `page` | `Int!` | number (int) | No | Should equal requested page |
| `size` | `Int!` | number (int) | No | ≤ requested size |
| `totalElements` | `Int!` | number (int) | No | ≥ 0 |
| `totalPages` | `Int!` | number (int) | No | ≥ 0 |
| `last` | `Boolean!` | boolean | No | true/false ONLY |
| `totalTenants` | `Int` | number (int) | Yes | ≥ 0 |
| `activatedAssets` | `Int` | number (int) | Yes | ≥ 0 |
| `assets` | `[Asset]` | array | Yes | Each element is an object |

> **Note**: Expand `assets` field types once captured from Postman Schema tab.

---

#### TC-001: Happy Path — Valid filters, strict type assertions

```javascript
pm.test("HTTP 200", () => pm.response.to.have.status(200));

const json = pm.response.json();
pm.test("No GraphQL errors", () => pm.expect(json).to.not.have.property("errors"));
pm.test("data.getAssetsForLaunchpad exists", () => pm.expect(json.data?.getAssetsForLaunchpad).to.exist);

const r = json.data.getAssetsForLaunchpad;

// ---- TYPE CONTRACT ASSERTIONS ----
// Every field checked against its declared GraphQL type
pm.test("page — must be Int! (non-null integer)", () => {
    pm.expect(r.page).to.not.be.null;
    pm.expect(r.page).to.be.a("number");
    pm.expect(Number.isInteger(r.page)).to.be.true;
});

pm.test("size — must be Int! (non-null integer)", () => {
    pm.expect(r.size).to.not.be.null;
    pm.expect(r.size).to.be.a("number");
    pm.expect(Number.isInteger(r.size)).to.be.true;
});

pm.test("totalElements — must be Int! (non-null integer ≥ 0)", () => {
    pm.expect(r.totalElements).to.not.be.null;
    pm.expect(r.totalElements).to.be.a("number");
    pm.expect(Number.isInteger(r.totalElements)).to.be.true;
    pm.expect(r.totalElements).to.be.at.least(0);
});

pm.test("totalPages — must be Int! (non-null integer ≥ 0)", () => {
    pm.expect(r.totalPages).to.not.be.null;
    pm.expect(r.totalPages).to.be.a("number");
    pm.expect(Number.isInteger(r.totalPages)).to.be.true;
    pm.expect(r.totalPages).to.be.at.least(0);
});

pm.test("last — must be Boolean! (literal true or false, not '0' or '1')", () => {
    pm.expect(r.last).to.not.be.null;
    pm.expect(r.last).to.be.a("boolean");
    pm.expect(r.last === true || r.last === false).to.be.true;
});

pm.test("totalTenants — must be Int if present (not string)", () => {
    if (r.totalTenants !== null && r.totalTenants !== undefined) {
        pm.expect(r.totalTenants).to.be.a("number");
        pm.expect(Number.isInteger(r.totalTenants)).to.be.true;
    }
});

pm.test("activatedAssets — must be Int if present (not string)", () => {
    if (r.activatedAssets !== null && r.activatedAssets !== undefined) {
        pm.expect(r.activatedAssets).to.be.a("number");
        pm.expect(Number.isInteger(r.activatedAssets)).to.be.true;
    }
});

pm.test("assets — must be an array", () => {
    pm.expect(r.assets).to.be.an("array");
});

// ---- BUSINESS RULE ASSERTIONS ----
pm.test("page matches requested value (1)", () => pm.expect(r.page).to.equal(1));
pm.test("size does not exceed requested value (10)", () => pm.expect(r.size).to.be.at.most(10));
pm.test("assets count does not exceed size", () => pm.expect(r.assets.length).to.be.at.most(r.size));
pm.test("last is true when totalPages reached", () => {
    if (r.page === r.totalPages) pm.expect(r.last).to.be.true;
});

// ---- CAPTURE FOR CHAINED REQUESTS ----
if (r.assets.length > 0) {
    pm.environment.set("capturedAssetId", r.assets[0].id);
}
```

---

#### TC-002: Negative — No API Key

```javascript
pm.test("HTTP 200 or 401/403", () => {
    pm.expect([200, 401, 403]).to.include(pm.response.code);
});

const json = pm.response.json();
pm.test("Auth failure produces error", () => {
    const hasBodyError = json.errors && json.errors.length > 0;
    const hasHttpError = pm.response.code === 401 || pm.response.code === 403;
    pm.expect(hasBodyError || hasHttpError).to.be.true;
});

pm.test("data is null on auth failure", () => {
    if (json.data) pm.expect(json.data.getAssetsForLaunchpad).to.be.null;
});

pm.test("Error message is a non-empty string", () => {
    if (json.errors) {
        pm.expect(json.errors[0].message).to.be.a("string").and.not.be.empty;
    }
});
```

---

#### TC-003: Edge Case — All filter arrays empty `[]`

**Variables**: `assetTypeIds: [], deviceTypeIds: [], activationStatusIds: [], serviceLevelIds: []`

```javascript
pm.test("HTTP 200", () => pm.response.to.have.status(200));
const json = pm.response.json();
pm.test("No errors — empty arrays are valid input", () => {
    pm.expect(json).to.not.have.property("errors");
});
pm.test("assets is still an array (may be empty)", () => {
    pm.expect(json.data.getAssetsForLaunchpad.assets).to.be.an("array");
});
pm.test("totalElements is Int ≥ 0", () => {
    const total = json.data.getAssetsForLaunchpad.totalElements;
    pm.expect(total).to.be.a("number");
    pm.expect(Number.isInteger(total)).to.be.true;
    pm.expect(total).to.be.at.least(0);
});
```

---

#### TC-004: Edge Case — Non-existent tenantId (valid GUID, unknown tenant)

**Variable**: `tenantId: "00000000-0000-0000-0000-000000000000"`

```javascript
pm.test("HTTP 200", () => pm.response.to.have.status(200));
const r = pm.response.json().data?.getAssetsForLaunchpad;
pm.test("No errors for unknown tenant", () => pm.expect(pm.response.json()).to.not.have.property("errors"));
pm.test("totalElements is 0 for unknown tenant", () => {
    pm.expect(r.totalElements).to.equal(0);
});
pm.test("assets is empty array", () => {
    pm.expect(r.assets).to.be.an("array").with.lengthOf(0);
});
```

---

#### TC-005: Negative — Invalid type: assetTypeIds as strings `["SIX"]`

```javascript
pm.test("HTTP 200", () => pm.response.to.have.status(200));
const json = pm.response.json();
pm.test("GraphQL type error returned", () => {
    pm.expect(json).to.have.property("errors");
    pm.expect(json.errors).to.be.an("array").with.length.greaterThan(0);
});
pm.test("Error mentions type mismatch", () => {
    const msg = json.errors[0].message.toLowerCase();
    const hasTypeKeyword = msg.includes("int") || msg.includes("string") || msg.includes("coercion") || msg.includes("expected");
    pm.expect(hasTypeKeyword).to.be.true;
});
pm.test("data is null on type error", () => pm.expect(json.data).to.be.null);
```

---

#### TC-006: Negative — page as string `"one"` (Int expected)

```javascript
const json = pm.response.json();
pm.test("Type error: page must be Int, not string", () => {
    pm.expect(json).to.have.property("errors");
    pm.expect(json.data).to.be.null;
});
```

---

#### TC-007: Edge Case — Pagination: size = 1

```javascript
const r = pm.response.json().data.getAssetsForLaunchpad;
pm.test("assets has at most 1 item when size=1", () => {
    pm.expect(r.assets).to.be.an("array");
    pm.expect(r.assets.length).to.be.at.most(1);
});
pm.test("size returned is Int = 1", () => {
    pm.expect(r.size).to.be.a("number");
    pm.expect(r.size).to.equal(1);
});
```

---

#### TC-008: Edge Case — Pagination: very large size (9999)

```javascript
const json = pm.response.json();
pm.test("Either success with capped size, or error about max size", () => {
    const hasError = !!json.errors;
    const capped = json.data?.getAssetsForLaunchpad?.size < 9999;
    pm.expect(hasError || capped).to.be.true;
});
```

---

#### TC-009: Edge Case — Missing filter argument entirely

```javascript
const json = pm.response.json();
pm.test("Error when required filter omitted", () => {
    pm.expect(json).to.have.property("errors");
});
```

---

### 6.2 Get Asset Detail

> Capture exact query and field types from Postman Schema tab, then fill this section using the template in Section 8.

#### Known Inputs: TBD
#### Known Response Fields: TBD

| Field | GraphQL Type | JS Type | Nullable | Notes |
|---|---|---|---|---|
| *(to be filled)* | | | | |

#### TC-010: Happy Path — Valid asset ID + type assertions
> **Prerequisite**: Run TC-001 first to capture `{{capturedAssetId}}`

```javascript
pm.test("HTTP 200", () => pm.response.to.have.status(200));
const json = pm.response.json();
pm.test("No errors", () => pm.expect(json).to.not.have.property("errors"));
pm.test("Asset detail data exists", () => pm.expect(json.data).to.exist);
// TODO: Add field-level type assertions once schema is captured
```

#### TC-011: Negative — Non-existent asset ID
```javascript
const json = pm.response.json();
pm.test("Not found: data null or errors present", () => {
    const noData = json.data?.getAssetDetail === null;
    const hasError = !!json.errors;
    pm.expect(noData || hasError).to.be.true;
});
```

#### TC-012: Negative — No API Key
> Same pattern as TC-002, substitute operation name.

---

## 7. Test Cases — Account Service

### 7.1 Get User List

> Capture exact query and field types from Postman Schema tab.

| Field | GraphQL Type | JS Type | Nullable | Notes |
|---|---|---|---|---|
| *(to be filled)* | | | | |

#### TC-013: Happy Path — Valid tenant, returns user list + type assertions

```javascript
pm.test("HTTP 200", () => pm.response.to.have.status(200));
const json = pm.response.json();
pm.test("No errors", () => pm.expect(json).to.not.have.property("errors"));
pm.test("data exists", () => pm.expect(json.data).to.exist);
// TODO: Add field-level type assertions once schema is captured
// Example pattern:
// const r = json.data.getUserList;
// pm.expect(r.total).to.be.a("number"); // NOT "5"
// pm.expect(Number.isInteger(r.total)).to.be.true;
// pm.expect(r.users).to.be.an("array"); // NOT a single object
// pm.expect(r.users[0].active).to.be.a("boolean"); // NOT "true" or 1
```

#### TC-014: Negative — No API Key
> Same pattern as TC-002.

#### TC-015: Edge Case — Non-existent tenant
```javascript
const r = pm.response.json().data;
pm.test("Empty result for unknown tenant", () => {
    // Adjust field name once schema is known
    pm.expect(r).to.exist;
});
```

### 7.2 Get User Detail

> Capture exact query and field types from Postman Schema tab.

#### TC-016: Happy Path — Valid user ID + type assertions
> **Prerequisite**: Run TC-013 first to capture `{{capturedUserId}}`

```javascript
pm.test("HTTP 200", () => pm.response.to.have.status(200));
// TODO: Fill in once schema is captured
```

#### TC-017: Negative — Invalid user ID format
```javascript
const json = pm.response.json();
pm.test("Error or null for invalid user ID", () => {
    const noData = json.data?.getUserDetail === null;
    const hasError = !!json.errors;
    pm.expect(noData || hasError).to.be.true;
});
```

#### TC-018: Negative — No API Key
> Same pattern as TC-002.

---

## 8. New API Onboarding Template

> **Use this template every time a new GraphQL operation needs to be tested.**
> Copy → paste → fill in the blanks.

### Step 1: Document the Schema

```
Operation Name: _________________________
Return Type: ____________________________
Endpoint: ________________________________

INPUT FIELDS:
| Field Name | GraphQL Type | Required? | Notes |
|---|---|---|---|
|  |  |  |  |

RESPONSE FIELDS:
| Field Name | GraphQL Type | JS Type | Nullable | Notes |
|---|---|---|---|---|
|  |  |  |  |  |
```

### Step 2: Happy Path Test Script Template

```javascript
// ============ TEMPLATE: Happy Path Test ============
// Replace: OPERATION_NAME, FIELD_1, TYPE_1, etc.

pm.test("HTTP 200", () => pm.response.to.have.status(200));

const json = pm.response.json();
pm.test("No GraphQL errors", () => pm.expect(json).to.not.have.property("errors"));
pm.test("data.OPERATION_NAME exists", () => pm.expect(json.data?.OPERATION_NAME).to.exist);

const r = json.data.OPERATION_NAME;

// -- TYPE CONTRACT ASSERTIONS (fill one block per field) --

pm.test("FIELD_1 — Int! (non-null integer)", () => {
    pm.expect(r.FIELD_1).to.not.be.null;
    pm.expect(r.FIELD_1).to.be.a("number");
    pm.expect(Number.isInteger(r.FIELD_1)).to.be.true;
});

pm.test("FIELD_2 — String! (non-null string)", () => {
    pm.expect(r.FIELD_2).to.not.be.null;
    pm.expect(r.FIELD_2).to.be.a("string");
});

pm.test("FIELD_3 — Boolean! (literal true/false)", () => {
    pm.expect(r.FIELD_3).to.not.be.null;
    pm.expect(r.FIELD_3).to.be.a("boolean");
    pm.expect(r.FIELD_3 === true || r.FIELD_3 === false).to.be.true;
});

pm.test("FIELD_4 — Float (nullable number)", () => {
    if (r.FIELD_4 !== null && r.FIELD_4 !== undefined) {
        pm.expect(r.FIELD_4).to.be.a("number");
    }
});

pm.test("LIST_FIELD — must be array", () => {
    pm.expect(r.LIST_FIELD).to.be.an("array");
    r.LIST_FIELD.forEach((item, i) => {
        pm.expect(item.id, `LIST_FIELD[${i}].id`).to.be.a("string");
        // add more inner field assertions here
    });
});

// -- BUSINESS RULES --
// pm.test("total >= 0", () => pm.expect(r.total).to.be.at.least(0));
// pm.test("count matches list length", () => pm.expect(r.items.length).to.equal(r.count));

// -- CAPTURE FOR CHAINING --
// if (r.items?.length > 0) pm.environment.set("capturedItemId", r.items[0].id);
```

### Step 3: Negative Test Script Template

```javascript
// ============ TEMPLATE: Negative / Auth Test ============

pm.test("HTTP 200 or 4xx", () => {
    pm.expect([200, 400, 401, 403, 422]).to.include(pm.response.code);
});

const json = pm.response.json();
pm.test("Error present in response", () => {
    const bodyErr = json.errors && json.errors.length > 0;
    const httpErr = pm.response.code >= 400;
    pm.expect(bodyErr || httpErr).to.be.true;
});

pm.test("data is null on error", () => {
    if (json.data) pm.expect(json.data.OPERATION_NAME).to.be.null;
});

pm.test("Error message is non-empty string", () => {
    if (json.errors) {
        pm.expect(json.errors[0].message).to.be.a("string").and.not.be.empty;
    }
});
```

### Step 4: Type Validation Negative Template

```javascript
// ============ TEMPLATE: Wrong Type Input Test ============
// Use when sending Int as String, String as Int, etc.

const json = pm.response.json();
pm.test("GraphQL rejects wrong input type", () => {
    pm.expect(json).to.have.property("errors");
    pm.expect(json.errors).to.be.an("array").with.length.greaterThan(0);
    pm.expect(json.data).to.be.null;
});
pm.test("Error is a string describing the issue", () => {
    pm.expect(json.errors[0].message).to.be.a("string").and.not.be.empty;
});
```

---

## 9. Negative & Edge Cases — Universal Patterns

> These apply to **every** GraphQL endpoint. Run these for each new API you add.

### Auth Negative Cases
| TC | Case | Input | Expected |
|---|---|---|---|
| AUTH-01 | No API key | Remove Authorization header | 401/403 OR GraphQL `errors` |
| AUTH-02 | Invalid API key | `Bearer INVALID_TOKEN` | 401/403 OR GraphQL `errors` |
| AUTH-03 | Malformed token | `Bearer ` (empty) | 401/403 OR GraphQL `errors` |
| AUTH-04 | Token for wrong env | QA token against Prod | Auth error |

### Type Validation Negatives (Per Field Type)
| TC | Field Type | Invalid Input Sent | Expected Behavior |
|---|---|---|---|
| TYPE-01 | `Int` | `"5"` (string) | GraphQL error OR auto-coerced (note result) |
| TYPE-02 | `Int` | `5.7` (float) | GraphQL error — not a whole integer |
| TYPE-03 | `Int` | `"five"` | GraphQL type error |
| TYPE-04 | `[Int]` | `"5"` (single, not array) | GraphQL type error |
| TYPE-05 | `[Int]` | `["5"]` (string inside array) | GraphQL type error |
| TYPE-06 | `String` | `5` (number) | GraphQL type error OR auto-coerced |
| TYPE-07 | `Boolean` | `"true"` (string) | GraphQL type error |
| TYPE-08 | `Boolean` | `1` (number) | GraphQL type error |
| TYPE-09 | Required `!` field | `null` | GraphQL validation error |
| TYPE-10 | Required `!` field | Omit entirely | GraphQL validation error |

### Edge Cases (Universal)
| TC | Category | Input | Expected |
|---|---|---|---|
| EDGE-01 | Empty list | `ids: []` | No error, possibly empty result |
| EDGE-02 | Null on nullable | `field: null` | Accepted, no error |
| EDGE-03 | Empty string | `name: ""` | Accepted OR validation error (document which) |
| EDGE-04 | Very long string | 10,000 char string | Server handles gracefully, no 500 |
| EDGE-05 | Negative int | `page: -1` | Validation error or 0 results |
| EDGE-06 | Zero int | `size: 0` | Validation error or empty result |
| EDGE-07 | Max int | `size: 2147483647` | Capped or error |
| EDGE-08 | Unknown enum | `sort: "INVALID_SORT"` | GraphQL error |
| EDGE-09 | Special chars | `name: "'; DROP TABLE--"` | Sanitized, no injection |
| EDGE-10 | Unicode | `name: "资产名称"` | Accepted without error |

---

## 10. Assertion Patterns (Postman Scripts)

### Core Patterns

```javascript
// 1. HTTP 200 check (always first)
pm.test("HTTP 200", () => pm.response.to.have.status(200));

// 2. Happy path — no errors in body
pm.test("No GraphQL errors", () => {
    pm.expect(pm.response.json()).to.not.have.property("errors");
});

// 3. Negative — errors must exist
pm.test("GraphQL errors present", () => {
    const json = pm.response.json();
    pm.expect(json).to.have.property("errors");
    pm.expect(json.errors).to.be.an("array").with.length.greaterThan(0);
});

// 4. Response time
pm.test("Response < 3000ms", () => pm.expect(pm.response.responseTime).to.be.below(3000));

// 5. Specific error message check
pm.test("Error message mentions expected keyword", () => {
    const msg = pm.response.json().errors[0].message.toLowerCase();
    pm.expect(msg).to.include("unauthorized"); // or "not found", "invalid", etc.
});
```

### Type-Specific Patterns (copy-paste ready)

```javascript
// Int! — the strictest: non-null, whole number, not string
pm.expect(val).to.not.be.null;
pm.expect(val).to.be.a("number");
pm.expect(Number.isInteger(val)).to.be.true;

// Int (nullable) — same but skip null check
if (val !== null && val !== undefined) {
    pm.expect(val).to.be.a("number");
    pm.expect(Number.isInteger(val)).to.be.true;
}

// Float! — non-null number (decimals ok)
pm.expect(val).to.not.be.null;
pm.expect(val).to.be.a("number");

// String! — non-null string
pm.expect(val).to.not.be.null;
pm.expect(val).to.be.a("string");

// Boolean! — strict: must be literal true or false
pm.expect(val).to.not.be.null;
pm.expect(val).to.be.a("boolean");
pm.expect(val === true || val === false).to.be.true;

// [Type]! — non-null array
pm.expect(val).to.not.be.null;
pm.expect(val).to.be.an("array");

// ID — string or number
pm.expect(typeof val === "string" || typeof val === "number").to.be.true;

// GUID format validation
pm.expect(val).to.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
```

### Chaining Requests (Extract → Inject)

```javascript
// After Get List — extract first item's ID:
const items = pm.response.json().data?.OPERATION?.items;
if (items?.length > 0) {
    pm.environment.set("capturedId", items[0].id);
    console.log("Captured ID:", items[0].id);
}

// In Get Detail — use the captured ID:
// Set in pre-request script:
pm.variables.set("itemId", pm.environment.get("capturedId"));
```

---

## 11. Environment Variable Strategy

### Variables Table

| Variable | Cloud Dev | Cloud QA | Cloud Stage | Cloud Prod | Notes |
|---|---|---|---|---|---|
| `baseUrl` | Dev endpoint | QA endpoint | Stage endpoint | Prod endpoint | Per-env GraphQL URL |
| `apiKey` | Dev key | QA key | Stage key | Prod key | Bearer token |
| `tenantId` | Dev tenant | QA tenant | Stage tenant | Prod tenant | Valid test tenant GUID |
| `invalidTenantId` | `00000000-...` | `00000000-...` | `00000000-...` | `00000000-...` | Non-existent GUID |
| `capturedAssetId` | (dynamic) | (dynamic) | (dynamic) | (dynamic) | Set by List tests |
| `capturedUserId` | (dynamic) | (dynamic) | (dynamic) | (dynamic) | Set by User List tests |
| `defaultPageSize` | `10` | `10` | `10` | `10` | Standard page size |
| `defaultPage` | `1` | `1` | `1` | `1` | Starting page |

### Collection-Level Pre-request Script

```javascript
// Log which environment is active
console.log("[PRE-REQUEST] Environment:", pm.environment.name);
console.log("[PRE-REQUEST] Base URL:", pm.environment.get("baseUrl"));
console.log("[PRE-REQUEST] Request:", pm.info.requestName);

// Auto-inject Authorization if missing
if (!pm.request.headers.get("Authorization")) {
    const key = pm.environment.get("apiKey");
    if (key) {
        pm.request.headers.add({ key: "Authorization", value: key });
    }
}
```

### Collection-Level Test Script (runs after EVERY request)

```javascript
// Log response for debugging
console.log("[RESPONSE]", pm.info.requestName, "→", pm.response.code, pm.response.responseTime + "ms");
if (pm.response.code !== 200) {
    console.log("[BODY]", pm.response.text());
}

// Universal response time guard
pm.test("Response within 5s", () => pm.expect(pm.response.responseTime).to.be.below(5000));

// Universal: response body is valid JSON
pm.test("Response is valid JSON", () => pm.response.json()); // throws if not valid
```

---

## 12. Postman Collection Structure & Scripts

### Recommended Folder Layout

```
TracKing_Next_APIs/
├── [Collection] Pre-request: auth inject + logging
├── [Collection] Tests: response time + JSON validity
│
├── Internal GraphQL/
│   └── SARAH Graphql/
│       │
│       ├── Fleet Service/
│       │   ├── Happy Path/
│       │   │   ├── Get Asset List              [TC-001]
│       │   │   └── Get Asset Detail            [TC-010]
│       │   ├── Negative — Auth/
│       │   │   ├── Get Asset List - No Api Key [TC-002]
│       │   │   └── Get Asset Detail - No Api Key [TC-012]
│       │   ├── Negative — Type Errors/
│       │   │   ├── Asset List - assetTypeIds as string [TC-005]
│       │   │   └── Asset List - page as string [TC-006]
│       │   └── Edge Cases/
│       │       ├── Asset List - Empty Filters  [TC-003]
│       │       ├── Asset List - Unknown Tenant [TC-004]
│       │       ├── Asset List - Size=1         [TC-007]
│       │       ├── Asset List - Size=9999      [TC-008]
│       │       └── Asset List - No Filter Arg  [TC-009]
│       │
│       ├── Account Service/
│       │   ├── Happy Path/
│       │   │   ├── Get User List               [TC-013]
│       │   │   └── Get User Detail             [TC-016]
│       │   ├── Negative — Auth/
│       │   │   ├── Get User List - No Api Key  [TC-014]
│       │   │   └── Get User Detail - No Api Key [TC-018]
│       │   └── Edge Cases/
│       │       ├── User List - Unknown Tenant  [TC-015]
│       │       └── User Detail - Invalid ID    [TC-017]
│       │
│       └── [ADD NEW SERVICES HERE using template in Section 8]
│
├── Device Management Service v2/
│   └── [TBD — use Section 8 template]
│
└── External APIs/
    └── [TBD — use Section 8 template]
```

---

## 13. Progress Tracker

### API Coverage Status

| Endpoint | Schema Docs | Happy Path | Auth Neg | Type Neg | Edge Cases | Type Assertions |
|---|---|---|---|---|---|---|
| `getAssetsForLaunchpad` | 🟡 Partial | 🟡 In Progress | ⬜ Todo | ⬜ Todo | ⬜ Todo | 🟡 Partial |
| Get Asset Detail | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| Get User List | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| Get User Detail | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `assetCount` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `assetCountV2` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `assetViewDetails` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `getEquipmentSummary` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `getCustomerFuelSavings` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `getBulkAssetActivationStatus` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `getAssetsWithAssetGroupIds` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `assetSearch` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `assetSearchV2` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| `getSecondarySearchCriteria` | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo | ⬜ Todo |
| *(Add more as discovered)* | | | | | | |

### Legend
- ✅ Done
- 🟡 In Progress
- ⬜ Todo
- ❌ Blocked

### Task Checklist

#### Phase 1 — Foundation (Do First)
- [ ] Open Postman Schema tab → capture full field list + types for **Get Asset List**
- [ ] Open Postman Schema tab → capture full field list + types for **Get Asset Detail**
- [ ] Open Postman Schema tab → capture full field list + types for **Get User List**
- [ ] Open Postman Schema tab → capture full field list + types for **Get User Detail**
- [ ] Fill in the Response Fields tables in Sections 6 and 7
- [ ] Set up environment variables for Cloud QA (baseUrl, apiKey, tenantId)
- [ ] Paste Type Assertion Library (Section 5) into Collection Pre-request Script

#### Phase 2 — Happy Path + Type Assertions
- [ ] TC-001: Asset List happy path + full type assertions per field
- [ ] TC-010: Asset Detail happy path + full type assertions per field
- [ ] TC-013: User List happy path + full type assertions per field
- [ ] TC-016: User Detail happy path + full type assertions per field
- [ ] Chain: Asset List → capture ID → Asset Detail

#### Phase 3 — Auth Negative Tests
- [ ] TC-002: Asset List - No API Key
- [ ] TC-012: Asset Detail - No API Key
- [ ] TC-014: User List - No API Key
- [ ] TC-018: User Detail - No API Key

#### Phase 4 — Type Validation Negative Tests
- [ ] TC-005: assetTypeIds as string array (TYPE-05)
- [ ] TC-006: page as string (TYPE-01)
- [ ] Apply TYPE-01 through TYPE-10 patterns to each endpoint

#### Phase 5 — Edge Cases
- [ ] TC-003: Empty filter arrays
- [ ] TC-004: Unknown tenantId (valid GUID)
- [ ] TC-007: size = 1 boundary
- [ ] TC-008: size = 9999 (max boundary)
- [ ] TC-009: Missing required filter
- [ ] Apply EDGE-01 through EDGE-10 to each endpoint

#### Phase 6 — Expand to More APIs
- [ ] Onboard `assetCount` (use Section 8 template)
- [ ] Onboard `assetCountV2` (use Section 8 template)
- [ ] Onboard `assetViewDetails` (use Section 8 template)
- [ ] Onboard `getEquipmentSummary` (use Section 8 template)
- [ ] Onboard `getCustomerFuelSavings` (use Section 8 template)
- [ ] Onboard `getBulkAssetActivationStatus` (use Section 8 template)
- [ ] Onboard `assetSearch` and `assetSearchV2` (use Section 8 template)
- [ ] Continue for all remaining discovered operations

#### Phase 7 — Cross-Environment
- [ ] Run full suite against Cloud Dev
- [ ] Run full suite against Cloud QA
- [ ] Run full suite against Cloud Stage
- [ ] Document any environment-specific differences

---

## Notes & Findings

### Observations from Screenshots
- `sortBy: "000000003498"` — likely a device serial number used as sort key, or a field identifier. **Needs clarification.**
- `serviceLevelIds: []` accepted as empty array — confirms empty list is valid input
- "No Api Key" request variants already created in collection — ready for TC-002 style tests
- Postman Schema tab shows introspection is enabled — use it to get exact types for all operations
- `totalTenants` field suggests multi-tenant isolation should be tested explicitly

### Key Type Contract Findings
- `assetCount: Int!` seen in schema — must assert it returns `number`, never `"5"` or `5.7`
- `last: Boolean` on pagination — must be literal `true`/`false`, not `"true"` or `1`
- All `Id` suffix fields (assetTypeIds, deviceTypeIds) are `[Int]` — must assert array of numbers

### Open Questions
1. What does `sortBy: "000000003498"` refer to — a field name or an asset serial number?
2. What is the maximum allowed `size` value before the API caps or errors?
3. Are `tenantId` filters mandatory or optional across all fleet operations?
4. Do Device Management Service v2 and External APIs also expose GraphQL, or only REST?
5. Are there mutation operations (create/update/delete) in the schema to test as well?

---

*Plan created: 2026-04-05 | Updated: 2026-04-05 | Owner: Dinesh | Tool: Postman + Claude Code*
