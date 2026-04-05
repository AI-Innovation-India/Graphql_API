/**
 * Data-Driven Test Runner
 *
 * Reads JSON test case files and executes them generically.
 * Supports:
 *   - Multiple tenants (forEachTenant: true → runs once per tenant in testdata/tenants.json)
 *   - Filter value expansion ({{FILTER_ASSET_TYPE_IDS_ALL}}, etc.)
 *   - Environment variable placeholders ({{TENANT_ID}}, {{INVALID_TENANT_ID}})
 *   - Auto schema contract validation (schemaType field)
 *   - Auth clients: authenticated | unauthenticated | invalidAuth
 */

const fs   = require("fs");
const path = require("path");
const config = require("../config/env");
const { execute, client, unauthenticatedClient, invalidAuthClient } = require("../client/graphqlClient");
const { assertSchemaContract } = require("./schemaValidator");

// ── Load test data ────────────────────────────────────────────────────────────

const TENANTS_PATH = path.resolve(__dirname, "../../testdata/tenants.json");
const FILTERS_PATH = path.resolve(__dirname, "../../testdata/filters.json");

const allTenants = fs.existsSync(TENANTS_PATH)
    ? JSON.parse(fs.readFileSync(TENANTS_PATH, "utf-8"))[config.env] || []
    : [];

const filterData = fs.existsSync(FILTERS_PATH)
    ? JSON.parse(fs.readFileSync(FILTERS_PATH, "utf-8"))
    : {};

const CLIENTS = {
    authenticated:   client,
    unauthenticated: unauthenticatedClient,
    invalidAuth:     invalidAuthClient,
};

// ── Variable resolution ───────────────────────────────────────────────────────

/**
 * Resolve {{PLACEHOLDER}} tokens in a variables object.
 * Supports:
 *   {{TENANT_ID}}                     → first tenant ID from testdata/tenants.json
 *   {{INVALID_TENANT_ID}}             → 00000000-0000-0000-0000-000000000000
 *   {{FILTER_ASSET_TYPE_IDS_VALID}}   → filterData.assetTypeIds.valid
 *   {{FILTER_ASSET_TYPE_IDS_ALL}}     → filterData.assetTypeIds.all
 *   {{FILTER_DEVICE_TYPE_IDS_VALID}}  → filterData.deviceTypeIds.valid
 *   etc.
 */
function resolveVariables(variables, tenantOverride = null) {
    if (!variables) return {};

    const tenantId = tenantOverride || (allTenants[0]?.id) || config.tenantId || "";

    // Deep clone then do token replacement on the serialized JSON
    let str = JSON.stringify(variables);

    const replacements = {
        // Tenant placeholders
        "{{TENANT_ID}}":         tenantId,
        "{{INVALID_TENANT_ID}}": config.invalidTenantId || "00000000-0000-0000-0000-000000000000",

        // Filter placeholders — replaced as JSON-safe values
        "\"{{FILTER_ASSET_TYPE_IDS_VALID}}\"":        JSON.stringify(filterData.assetTypeIds?.valid        || []),
        "\"{{FILTER_ASSET_TYPE_IDS_ALL}}\"":           JSON.stringify(filterData.assetTypeIds?.all          || []),
        "\"{{FILTER_ASSET_TYPE_IDS_EMPTY}}\"":         JSON.stringify([]),
        "\"{{FILTER_DEVICE_TYPE_IDS_VALID}}\"":        JSON.stringify(filterData.deviceTypeIds?.valid       || []),
        "\"{{FILTER_DEVICE_TYPE_IDS_ALL}}\"":          JSON.stringify(filterData.deviceTypeIds?.all         || []),
        "\"{{FILTER_ACTIVATION_STATUS_IDS_VALID}}\"":  JSON.stringify(filterData.activationStatusIds?.valid || []),
        "\"{{FILTER_ACTIVATION_STATUS_IDS_ALL}}\"":    JSON.stringify(filterData.activationStatusIds?.all   || []),
        "\"{{FILTER_SERVICE_LEVEL_IDS_VALID}}\"":      JSON.stringify(filterData.serviceLevelIds?.valid     || []),
        "\"{{FILTER_SERVICE_LEVEL_IDS_ALL}}\"":        JSON.stringify(filterData.serviceLevelIds?.all       || []),
    };

    for (const [token, value] of Object.entries(replacements)) {
        str = str.split(token).join(value);
    }

    // Generic {{KEY}} → config[key.toLowerCase()] fallback
    str = str.replace(/"?\{\{(\w+)\}\}"?/g, (_, key) => {
        const val = config[key.toLowerCase()] || process.env[key];
        return val ? JSON.stringify(val) : `"MISSING_${key}"`;
    });

    return JSON.parse(str);
}

function mergeVariables(defaults, caseVars, tenantOverride = null) {
    return {
        ...resolveVariables(defaults || {}, tenantOverride),
        ...resolveVariables(caseVars  || {}, tenantOverride),
    };
}

// ── Single case runner ────────────────────────────────────────────────────────

async function runCase(testCase, queryString, defaultVariables, tenantOverride = null) {
    const {
        name,
        client: clientName = "authenticated",
        variables: caseVariables,
        expect: expectations = {},
    } = testCase;

    const gqlClient = CLIENTS[clientName];
    if (!gqlClient) {
        return { name, passed: false, errors: [`Unknown client: "${clientName}". Use: authenticated | unauthenticated | invalidAuth`] };
    }

    const variables = mergeVariables(defaultVariables, caseVariables, tenantOverride);
    const result    = await execute(gqlClient, queryString, variables);
    const errors    = [];

    // HTTP status
    if (expectations.status && result.status !== expectations.status) {
        errors.push(`Expected HTTP ${expectations.status}, got ${result.status}`);
    }

    // GraphQL errors
    if (expectations.noErrors && result.errors?.length > 0) {
        errors.push(`Expected no GraphQL errors but got: ${JSON.stringify(result.errors[0]?.message)}`);
    }

    if (expectations.hasErrors) {
        const httpErr = result.status === 401 || result.status === 403;
        const bodyErr = result.errors?.length > 0;
        if (!httpErr && !bodyErr) {
            errors.push("Expected auth error (HTTP 401/403 or GraphQL errors) but got none");
        }
    }

    // Data presence
    if (expectations.dataExists && !result.data) {
        errors.push("Expected data to exist but got null/undefined");
    }

    if (expectations.dataNull) {
        const opName = expectations.operationName;
        const actual = opName ? result.data?.[opName] : result.data;
        if (actual !== null && actual !== undefined) {
            errors.push(`Expected data to be null but got: ${JSON.stringify(actual)?.slice(0, 100)}`);
        }
    }

    // Field rules
    if (expectations.fieldRules && result.data) {
        const opName = expectations.operationName;
        const obj    = opName ? result.data[opName] : result.data;

        for (const [fieldPath, rule] of Object.entries(expectations.fieldRules)) {
            const parts  = fieldPath.split(".");
            let   actual = obj;
            for (const p of parts) actual = actual?.[p];

            if (rule.isNonNull && (actual === null || actual === undefined))
                errors.push(`[${fieldPath}] must not be null/undefined — got ${actual}`);

            if (rule.isInt !== undefined && rule.isInt) {
                if (typeof actual !== "number")
                    errors.push(`[${fieldPath}] must be Int (number) — got ${typeof actual}: ${JSON.stringify(actual)}`);
                else if (!Number.isInteger(actual))
                    errors.push(`[${fieldPath}] must be whole Int — got float: ${actual}`);
            }

            if (rule.isFloat !== undefined && rule.isFloat) {
                if (typeof actual !== "number")
                    errors.push(`[${fieldPath}] must be Float (number) — got ${typeof actual}: ${JSON.stringify(actual)}`);
            }

            if (rule.isString !== undefined && rule.isString) {
                if (typeof actual !== "string")
                    errors.push(`[${fieldPath}] must be String — got ${typeof actual}: ${JSON.stringify(actual)}`);
            }

            if (rule.isBool !== undefined && rule.isBool) {
                if (typeof actual !== "boolean")
                    errors.push(`[${fieldPath}] must be Boolean (true/false literal) — got ${typeof actual}: ${JSON.stringify(actual)}`);
            }

            if (rule.isArray !== undefined && rule.isArray) {
                if (!Array.isArray(actual))
                    errors.push(`[${fieldPath}] must be an array — got ${typeof actual}`);
            }

            if (rule.equals !== undefined && actual !== rule.equals)
                errors.push(`[${fieldPath}] expected === ${rule.equals}, got ${actual}`);

            if (rule.gte !== undefined && actual < rule.gte)
                errors.push(`[${fieldPath}] expected ≥ ${rule.gte}, got ${actual}`);

            if (rule.lte !== undefined && actual > rule.lte)
                errors.push(`[${fieldPath}] expected ≤ ${rule.lte}, got ${actual}`);

            if (rule.notEmpty && (!actual || actual.length === 0))
                errors.push(`[${fieldPath}] must not be empty`);
        }
    }

    // Auto schema contract check
    if (expectations.schemaType && result.data) {
        const opName = expectations.operationName;
        const obj    = opName ? result.data[opName] : result.data;
        try {
            assertSchemaContract(obj, expectations.schemaType);
        } catch (e) {
            errors.push(e.message);
        }
    }

    // Response time
    const maxMs = expectations.maxResponseTime || 5000;
    if (result.responseTime > maxMs) {
        errors.push(`Response time ${result.responseTime}ms exceeded ${maxMs}ms limit`);
    }

    const tenantMeta = tenantOverride
        ? allTenants.find(t => t.id === tenantOverride)
        : null;

    return {
        name:         name,
        tenant:       tenantMeta?.label || (tenantOverride ? tenantOverride.slice(0, 8) + "…" : null),
        passed:       errors.length === 0,
        errors,
        responseTime: result.responseTime,
        // attached to result for the reporter
        _raw:         errors.length > 0 ? { data: result.data, gqlErrors: result.errors } : undefined,
    };
}

// ── File-level runner ─────────────────────────────────────────────────────────

async function runTestFile(jsonFilePath, operationOverride) {
    const raw = JSON.parse(fs.readFileSync(jsonFilePath, "utf-8"));
    const { operation, query, defaultVariables, cases } = raw;
    const opLabel = operationOverride || operation;

    const queryPath = path.resolve(__dirname, "../../", query);
    if (!fs.existsSync(queryPath)) {
        throw new Error(`Query file not found: ${queryPath}\nCheck the "query" field in ${jsonFilePath}`);
    }
    const queryString = fs.readFileSync(queryPath, "utf-8");

    const activeCases = (cases || []).filter(c => !c._skip && !c.name?.startsWith("_"));
    console.log(`\n  📋 ${opLabel} — ${activeCases.length} cases × ${allTenants.length} tenant(s)`);

    const results = [];

    for (const testCase of activeCases) {
        const tenantList = (testCase.forEachTenant && allTenants.length > 0) ? allTenants : [null];

        for (const tenant of tenantList) {
            const result = await runCase(testCase, queryString, defaultVariables, tenant?.id || null);
            result.operation = opLabel;
            result.group     = deriveGroup(testCase.name);
            results.push(result);

            const icon = result.passed ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m";
            const tenantTag = result.tenant ? ` [${result.tenant}]` : "";
            console.log(`    ${icon} ${result.name}${tenantTag} (${result.responseTime}ms)`);
            if (!result.passed) {
                result.errors.forEach(e => console.log(`      \x1b[31m→\x1b[0m ${e.split("\n")[0]}`));
            }
        }
    }

    return results;
}

/** Extract group label from case name prefix like "Happy Path —", "Auth —", etc. */
function deriveGroup(name) {
    const prefixes = ["Happy Path", "Auth", "Filter", "Pagination", "Tenant", "Type", "Edge", "Negative"];
    for (const p of prefixes) {
        if (name.startsWith(p)) return p;
    }
    return null;
}

module.exports = { runTestFile };
