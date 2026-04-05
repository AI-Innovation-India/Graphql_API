/**
 * ONE-CLICK TEST RUNNER
 *
 * Does everything automatically:
 *   1. Validates credentials (.env file)
 *   2. Fetches the live GraphQL schema (introspection)
 *   3. Auto-discovers tenant IDs and valid filter values from the API
 *   4. Runs all test cases across all tenants
 *   5. Generates detailed HTML report → reports/latest.html (opens automatically)
 *   6. Prints color-coded summary to terminal
 *
 * Usage:
 *   node run.js              ← QA environment (default)
 *   ENV=dev   node run.js   ← Dev environment
 *   ENV=stage node run.js   ← Stage environment
 */

"use strict";

const fs            = require("fs");
const path          = require("path");
const { execSync }  = require("child_process");

// ── Load config ───────────────────────────────────────────────────────────────
let config;
try {
    config = require("./src/config/env");
} catch (e) {
    console.error(`\n\x1b[31m[SETUP ERROR]\x1b[0m ${e.message}\n`);
    process.exit(1);
}

const { buildReport, saveReport } = require("./src/core/reporter");
const { runTestFile }             = require("./src/core/testRunner");
const { autoDiscover }            = require("./src/core/discover");

const TESTCASES_DIR  = path.resolve(__dirname, "testcases");
const REPORTS_DIR    = path.resolve(__dirname, "reports");
const TENANTS_PATH   = path.resolve(__dirname, "testdata/tenants.json");
const FILTERS_PATH   = path.resolve(__dirname, "testdata/filters.json");

// ─── Helpers ──────────────────────────────────────────────────────────────────

function discoverTestFiles(dir) {
    if (!fs.existsSync(dir)) return [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files   = [];
    for (const e of entries) {
        const fp = path.join(dir, e.name);
        if (e.isDirectory())                                              files.push(...discoverTestFiles(fp));
        else if (e.name.endsWith(".json") && !e.name.startsWith("_"))    files.push(fp);
    }
    return files;
}

function sep(char = "─", w = 60) {
    process.stdout.write("\x1b[90m" + char.repeat(w) + "\x1b[0m\n");
}

function step(n, label) {
    console.log(`\n\x1b[1m\x1b[34m  [${n}]\x1b[0m \x1b[1m${label}\x1b[0m`);
}

// ─── Introspection (full — includes enum values for auto-discovery) ────────────

async function introspect() {
    const query = `
      query {
        __schema {
          queryType { name }
          types {
            kind name
            enumValues(includeDeprecated: false) { name }
            fields(includeDeprecated: true) {
              name
              type { kind name ofType { kind name
                ofType { kind name ofType { kind name ofType { kind name } } }
              }}
            }
          }
        }
      }
    `;

    const res = await fetch(config.graphqlUrl, {
        method:  "POST",
        headers: { "Content-Type": "application/json", "Authorization": config.apiKey },
        body:    JSON.stringify({ query }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    const json = await res.json();
    if (json.errors) throw new Error(json.errors[0]?.message);

    const schema        = json.data.__schema;
    const queryTypeName = schema.queryType?.name || "Query";
    const queryType     = schema.types.find(t => t.name === queryTypeName);
    const operations    = queryType?.fields?.map(f => f.name) || [];

    // Build typemap for schema contract validation
    const typeMap = {};
    schema.types
        .filter(t => !t.name.startsWith("__") && t.fields)
        .forEach(t => {
            typeMap[t.name] = {};
            t.fields.forEach(f => { typeMap[t.name][f.name] = resolveTypeName(f.type); });
        });

    fs.writeFileSync(path.resolve(__dirname, "typemap.json"), JSON.stringify(typeMap, null, 2));

    return { operations, schemaTypes: schema.types };
}

function resolveTypeName(t) {
    if (!t) return "Unknown";
    if (t.kind === "NON_NULL") return `${resolveTypeName(t.ofType)}!`;
    if (t.kind === "LIST")     return `[${resolveTypeName(t.ofType)}]`;
    return t.name || "Unknown";
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
    const startTime = Date.now();

    console.log("\n\x1b[1m\x1b[34m╔════════════════════════════════════════════════╗\x1b[0m");
    console.log("\x1b[1m\x1b[34m║   TracKing — GraphQL API Test Automation       ║\x1b[0m");
    console.log("\x1b[1m\x1b[34m╚════════════════════════════════════════════════╝\x1b[0m");
    console.log(`  Environment : \x1b[1m${config.env.toUpperCase()}\x1b[0m`);
    console.log(`  Endpoint    : \x1b[90m${config.graphqlUrl}\x1b[0m`);
    sep();

    // ── Step 1: Introspect ────────────────────────────────────────────────────
    step(1, "Fetching GraphQL schema");
    let schemaOperations = [];
    let schemaTypes      = [];

    try {
        const result = await introspect();
        schemaOperations = result.operations;
        schemaTypes      = result.schemaTypes;
        console.log(`  \x1b[32m✓\x1b[0m  ${schemaOperations.length} operations discovered`);
    } catch (e) {
        console.log(`  \x1b[31m✗\x1b[0m  Schema fetch failed: ${e.message.split("\n")[0]}`);
        console.log(`     Type contract validation will be skipped.`);
    }

    // ── Step 2: Auto-discover tenants + filter values ─────────────────────────
    step(2, "Auto-discovering tenants and filter values");

    let discoveryResult = { tenants: [], filters: {} };
    try {
        discoveryResult = await autoDiscover({
            graphqlUrl:       config.graphqlUrl,
            apiKey:           config.apiKey,
            env:              config.env,
            schemaOperations,
            schemaTypes,
            tenantsFilePath:  TENANTS_PATH,
            filtersFilePath:  FILTERS_PATH,
        });
    } catch (e) {
        console.log(`  \x1b[33m⚠\x1b[0m  Discovery error: ${e.message.split("\n")[0]}`);
        console.log(`     Tests will use existing values from testdata/ files.`);
    }

    const tenants = discoveryResult.tenants;

    // ── Step 3: Discover test files ───────────────────────────────────────────
    step(3, "Discovering test cases");

    const testFiles = discoverTestFiles(TESTCASES_DIR);
    if (testFiles.length === 0) {
        console.error(`  \x1b[31m✗\x1b[0m  No test case files found in testcases/`);
        process.exit(1);
    }

    let totalCases = 0;
    testFiles.forEach(f => {
        try {
            const raw    = JSON.parse(fs.readFileSync(f, "utf-8"));
            const active = (raw.cases || []).filter(c => !c._skip && !c.name?.startsWith("_"));
            // Count: cases with forEachTenant multiply by tenant count
            const count  = active.reduce((s, c) => s + (c.forEachTenant ? Math.max(tenants.length, 1) : 1), 0);
            totalCases  += count;
            const rel    = path.relative(TESTCASES_DIR, f);
            console.log(`  \x1b[32m✓\x1b[0m  ${rel} — ${count} test runs (${active.length} cases × ${tenants.length || 1} tenant(s))`);
        } catch (_) {}
    });

    console.log(`\n     Total expected test runs: \x1b[1m${totalCases}\x1b[0m`);

    // ── Step 4: Run all tests ─────────────────────────────────────────────────
    step(4, "Running tests");
    console.log();

    const allResults = [];

    for (const filePath of testFiles) {
        const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        const rel = path.relative(TESTCASES_DIR, filePath);
        console.log(`  \x1b[90m▸ ${rel}\x1b[0m`);
        try {
            const results = await runTestFile(filePath, raw.operation);
            allResults.push(...results);
        } catch (e) {
            console.error(`  \x1b[31m  ERROR: ${e.message}\x1b[0m`);
            allResults.push({
                name:      `[ERROR] ${raw.operation}`,
                operation: raw.operation,
                passed:    false,
                errors:    [e.message],
                responseTime: 0,
            });
        }
    }

    const endTime = Date.now();
    const elapsed = ((endTime - startTime) / 1000).toFixed(1);

    // ── Step 5: Terminal summary ──────────────────────────────────────────────
    const total  = allResults.length;
    const passed = allResults.filter(r => r.passed).length;
    const failed = total - passed;

    console.log();
    sep("═");
    console.log();

    if (failed === 0) {
        console.log(`  \x1b[32m\x1b[1m  ✓  All ${total} tests PASSED\x1b[0m  \x1b[90m(${elapsed}s)\x1b[0m`);
    } else {
        console.log(`  \x1b[31m\x1b[1m  ✗  ${failed} of ${total} tests FAILED\x1b[0m  \x1b[90m(${elapsed}s)\x1b[0m`);
        console.log();
        console.log(`  \x1b[1mFailed tests:\x1b[0m`);
        allResults.filter(r => !r.passed).forEach(r => {
            const tenant = r.tenant ? ` \x1b[90m[${r.tenant}]\x1b[0m` : "";
            console.log(`\n    \x1b[31m✗\x1b[0m \x1b[1m${r.operation || ""}\x1b[0m › ${r.name}${tenant}`);
            r.errors.forEach(e => {
                // Show first line of each error cleanly
                const lines = e.split("\n").filter(l => l.trim());
                console.log(`      \x1b[31m→\x1b[0m ${lines[0]}`);
                if (lines[1]) console.log(`        \x1b[90m${lines[1]}\x1b[0m`);
            });
        });
    }

    console.log();
    console.log(`  \x1b[90mPassed: ${passed}  |  Failed: ${failed}  |  Total: ${total}  |  Time: ${elapsed}s\x1b[0m`);

    // ── Step 6: HTML Report ───────────────────────────────────────────────────
    step(6, "Generating report");

    const html = buildReport({ results: allResults, env: config.env, startTime, endTime, schemaOps: schemaOperations });
    const { latest, dated } = saveReport(html, REPORTS_DIR);

    console.log(`  \x1b[32m✓\x1b[0m  reports/latest.html`);
    console.log(`  \x1b[32m✓\x1b[0m  ${path.relative(__dirname, dated)}`);

    // Open in browser
    try {
        const cmd = process.platform === "win32" ? `start "" "${latest}"` :
                    process.platform === "darwin" ? `open "${latest}"` : `xdg-open "${latest}"`;
        execSync(cmd, { stdio: "ignore" });
        console.log(`  \x1b[32m✓\x1b[0m  Opened in browser automatically`);
    } catch (_) {
        console.log(`  \x1b[33m⚠\x1b[0m  Could not auto-open — open manually: ${latest}`);
    }

    console.log();
    process.exit(failed > 0 ? 1 : 0);
}

main().catch(e => {
    console.error(`\n\x1b[31m[FATAL]\x1b[0m ${e.message}`);
    process.exit(1);
});
