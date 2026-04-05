/**
 * Auto-Discovery Module
 *
 * Automatically discovers tenant IDs and valid filter values from the API.
 * Called by run.js before tests — no manual configuration needed.
 *
 * Discovery sources (tried in order, first success wins):
 *
 *   Tenants:
 *     1. Schema operations containing "tenant" → call them, parse response
 *     2. User/account listing operations → extract tenant IDs from user records
 *     3. Asset listing with no filter → extract tenantId fields from assets
 *
 *   Filter values (assetTypeIds, deviceTypeIds, activationStatusIds, serviceLevelIds):
 *     1. GraphQL enum types matching each filter (e.g. AssetType, ActivationStatus)
 *     2. getSecondarySearchCriteria / getSecondarySearchCriteriaV2
 *     3. getEquipmentSummary or similar lookup operations
 *     4. Sample the asset list response and collect distinct IDs seen
 */

"use strict";

const fs   = require("fs");
const path = require("path");

// Known operations that likely return filter criteria or tenant info
// Ordered by confidence. Framework tries each until one works.
const CRITERIA_OPS = [
    "getSecondarySearchCriteria",
    "getSecondarySearchCriteriaV2",
    "getFilterCriteria",
    "getSearchCriteria",
    "getLookupValues",
    "getCriteria",
    "getFilters",
    "getEquipmentSummary",
];

const TENANT_OPS = [
    "getTenants",
    "getTenantList",
    "listTenants",
    "getOrganizations",
    "getAllTenants",
    "getTenantDetails",
];

// Field name patterns to look for in discovery responses
const ASSET_TYPE_PATTERNS      = ["assetType", "assetTypeId", "assetTypes", "typeId", "type"];
const DEVICE_TYPE_PATTERNS     = ["deviceType", "deviceTypeId", "deviceTypes"];
const ACTIVATION_PATTERNS      = ["activationStatus", "activationStatusId", "status", "statusId"];
const SERVICE_LEVEL_PATTERNS   = ["serviceLevel", "serviceLevelId", "serviceLevels", "level"];
const TENANT_ID_PATTERNS       = ["tenantId", "tenant_id", "id", "organizationId"];

// ─────────────────────────────────────────────────────────────────────────────

/**
 * Run full auto-discovery.
 * Returns { tenants, filters } — both auto-populated.
 *
 * @param {object} opts
 * @param {string} opts.graphqlUrl
 * @param {string} opts.apiKey
 * @param {string} opts.env
 * @param {string[]} opts.schemaOperations  - All operation names from introspection
 * @param {object}  opts.schemaTypes        - Raw schema types array from introspection
 * @param {string}  opts.tenantsFilePath
 * @param {string}  opts.filtersFilePath
 */
async function autoDiscover({ graphqlUrl, apiKey, env, schemaOperations, schemaTypes, tenantsFilePath, filtersFilePath }) {
    const log   = (msg) => console.log(`       ${msg}`);
    const warn  = (msg) => console.log(`  \x1b[33m⚠\x1b[0m  ${msg}`);
    const ok    = (msg) => console.log(`  \x1b[32m✓\x1b[0m  ${msg}`);

    const post = (query, variables = {}) => gqlPost(graphqlUrl, apiKey, query, variables);

    // ── 1. Load existing values as fallback ───────────────────────────────────
    const existingTenants = loadExisting(tenantsFilePath, env, []);
    const existingFilters = loadExisting(filtersFilePath, null, {});

    let discoveredTenants = [...existingTenants];
    let discoveredFilters = { ...existingFilters };

    // ── 2. Discover filter values from enum types ─────────────────────────────
    const enumDiscovery = discoverFromEnums(schemaTypes);
    if (Object.keys(enumDiscovery).length > 0) {
        ok(`Filter values discovered from schema enums:`);
        for (const [k, v] of Object.entries(enumDiscovery)) {
            log(`${k}: ${JSON.stringify(v.all)}`);
        }
        discoveredFilters = mergeFilters(discoveredFilters, enumDiscovery);
    }

    // ── 3. Discover filter values from criteria operations ────────────────────
    const criteriaOpsInSchema = CRITERIA_OPS.filter(op => schemaOperations.includes(op));
    if (criteriaOpsInSchema.length > 0) {
        log(`Trying criteria operations: ${criteriaOpsInSchema.join(", ")}`);
        for (const op of criteriaOpsInSchema) {
            try {
                const result = await tryCriteriaOp(post, op);
                if (result) {
                    ok(`Filter values from ${op}:`);
                    for (const [k, v] of Object.entries(result)) {
                        log(`${k}: ${JSON.stringify(v.all)}`);
                    }
                    discoveredFilters = mergeFilters(discoveredFilters, result);
                    break; // first success is enough
                }
            } catch (_) { /* try next */ }
        }
    }

    // ── 4. Discover tenants from schema ───────────────────────────────────────
    const tenantOpsInSchema = TENANT_OPS.filter(op => schemaOperations.includes(op));
    if (tenantOpsInSchema.length > 0) {
        log(`Trying tenant operations: ${tenantOpsInSchema.join(", ")}`);
        for (const op of tenantOpsInSchema) {
            try {
                const tenants = await tryTenantOp(post, op);
                if (tenants?.length > 0) {
                    ok(`Tenants discovered via ${op}: ${tenants.length} found`);
                    tenants.forEach(t => log(`${t.label}: ${t.id}`));
                    discoveredTenants = mergeTenants(existingTenants, tenants);
                    break;
                }
            } catch (_) { /* try next */ }
        }
    }

    // ── 5. Fallback: probe asset list to extract tenantId + filter values ─────
    if (discoveredTenants.length === 0 || needsMoreFilters(discoveredFilters)) {
        log(`Sampling asset list to extract tenants and filter values...`);
        try {
            const sampled = await sampleAssetList(post, schemaOperations, discoveredTenants);
            if (sampled.tenants?.length > 0) {
                ok(`Tenants from asset sample: ${sampled.tenants.length} found`);
                sampled.tenants.forEach(t => log(`${t.label}: ${t.id}`));
                discoveredTenants = mergeTenants(existingTenants, sampled.tenants);
            }
            if (sampled.filters) {
                discoveredFilters = mergeFilters(discoveredFilters, sampled.filters);
            }
        } catch (e) {
            warn(`Asset sampling failed: ${e.message.split("\n")[0]}`);
        }
    }

    // ── 6. Final status ───────────────────────────────────────────────────────
    if (discoveredTenants.length === 0) {
        warn(`No tenants auto-discovered. Add them manually to testdata/tenants.json`);
        discoveredTenants = existingTenants; // keep whatever was there
    } else {
        ok(`${discoveredTenants.length} tenant(s) ready for ${env.toUpperCase()}`);
    }

    // ── 7. Save results ───────────────────────────────────────────────────────
    saveTenants(tenantsFilePath, env, discoveredTenants);
    saveFilters(filtersFilePath, discoveredFilters);

    return { tenants: discoveredTenants, filters: discoveredFilters };
}

// ─── Enum discovery ────────────────────────────────────────────────────────────

function discoverFromEnums(schemaTypes) {
    if (!schemaTypes) return {};
    const result = {};

    for (const type of schemaTypes) {
        if (type.kind !== "ENUM" || type.name.startsWith("__")) continue;
        const name   = type.name.toLowerCase();
        const values = (type.enumValues || []).map(e => e.name);
        if (values.length === 0) continue;

        // Try to extract numeric IDs if enum values like "ID_1", "STATUS_3" etc.
        const numericIds = values
            .map(v => parseInt(v.replace(/\D+/g, ""), 10))
            .filter(n => !isNaN(n) && n > 0);

        const idList = numericIds.length > 0 ? numericIds : values;

        if (ASSET_TYPE_PATTERNS.some(p => name.includes(p.toLowerCase()))) {
            result.assetTypeIds = { valid: [idList[0]], all: idList, empty: [], invalid: ["INVALID"] };
        } else if (DEVICE_TYPE_PATTERNS.some(p => name.includes(p.toLowerCase()))) {
            result.deviceTypeIds = { valid: [idList[0]], all: idList, empty: [], invalid: ["INVALID"] };
        } else if (ACTIVATION_PATTERNS.some(p => name.includes(p.toLowerCase()))) {
            result.activationStatusIds = { valid: [idList[0]], all: idList, empty: [], invalid: ["INVALID"] };
        } else if (SERVICE_LEVEL_PATTERNS.some(p => name.includes(p.toLowerCase()))) {
            result.serviceLevelIds = { valid: [idList[0]], all: idList, empty: [], invalid: ["INVALID"] };
        }
    }

    return result;
}

// ─── Criteria operation ────────────────────────────────────────────────────────

async function tryCriteriaOp(post, opName) {
    // Build a broad query — ask for all fields we might care about
    const query = `
        query AutoDiscover_${opName} {
            ${opName} {
                assetTypes    { id name }
                deviceTypes   { id name }
                assetStatuses { id name }
                statusTypes   { id name }
                serviceLevels { id name }
                filterOptions { id name type }
                criteria      { id name type values }
                items         { id name }
            }
        }
    `;

    const res = await post(query);
    if (res.errors || !res.data?.[opName]) return null;

    const obj    = res.data[opName];
    const result = {};

    const extract = (arr) => (arr || []).map(x => x.id ?? x.value ?? x.name).filter(x => x != null);

    const assetTypeArr   = obj.assetTypes    || obj.filterOptions?.filter(f => f.type?.toLowerCase().includes("asset")) || [];
    const deviceTypeArr  = obj.deviceTypes   || obj.filterOptions?.filter(f => f.type?.toLowerCase().includes("device")) || [];
    const statusArr      = obj.assetStatuses || obj.statusTypes || obj.filterOptions?.filter(f => f.type?.toLowerCase().includes("status")) || [];
    const svcLevelArr    = obj.serviceLevels || [];

    if (assetTypeArr.length)  result.assetTypeIds        = { valid: [extract(assetTypeArr)[0]], all: extract(assetTypeArr),  empty: [], invalid: ["INVALID"] };
    if (deviceTypeArr.length) result.deviceTypeIds       = { valid: [extract(deviceTypeArr)[0]], all: extract(deviceTypeArr), empty: [], invalid: ["INVALID"] };
    if (statusArr.length)     result.activationStatusIds = { valid: [extract(statusArr)[0]], all: extract(statusArr),        empty: [], invalid: ["INVALID"] };
    if (svcLevelArr.length)   result.serviceLevelIds     = { valid: [extract(svcLevelArr)[0]], all: extract(svcLevelArr),    empty: [], invalid: ["INVALID"] };

    return Object.keys(result).length > 0 ? result : null;
}

// ─── Tenant operation ──────────────────────────────────────────────────────────

async function tryTenantOp(post, opName) {
    const query = `
        query AutoDiscover_${opName} {
            ${opName} {
                id
                tenantId
                name
                label
                description
                items { id name }
                tenants { id name }
            }
        }
    `;

    const res = await post(query);
    if (res.errors || !res.data?.[opName]) return null;

    const obj  = res.data[opName];
    const list = Array.isArray(obj) ? obj : (obj?.items || obj?.tenants || [obj]);

    return list
        .filter(t => t && (t.id || t.tenantId))
        .map((t, i) => ({
            id:    t.tenantId || t.id,
            label: t.name || t.label || `Tenant-${i + 1}`,
        }));
}

// ─── Asset list sampling ───────────────────────────────────────────────────────

async function sampleAssetList(post, schemaOperations, existingTenants) {
    // Try asset list operations to collect tenantIds and filter IDs from real data
    const listOps = ["getAssetsForLaunchpad", "assetSearch", "assetSearchV2", "getAssets"];
    const op      = listOps.find(o => schemaOperations.includes(o));
    if (!op) return {};

    // First: try with no tenant filter to see all tenants
    const query = `
        query AutoDiscover_Sample {
            ${op}(
                filter: {}
                pagination: { page: 1, size: 50, sortDirection: "asc" }
            ) {
                page size totalElements
                assets {
                    id tenantId
                    assetTypeId deviceTypeId
                    activationStatusId serviceLevelId
                }
            }
        }
    `;

    const res = await post(query);
    if (res.errors || !res.data?.[op]) return {};

    const assets  = res.data[op]?.assets || [];
    const tenants = {};
    const filters = { assetTypeIds: new Set(), deviceTypeIds: new Set(), activationStatusIds: new Set(), serviceLevelIds: new Set() };

    for (const asset of assets) {
        if (asset.tenantId) {
            tenants[asset.tenantId] = tenants[asset.tenantId] || `Tenant-${Object.keys(tenants).length + 1}`;
        }
        if (asset.assetTypeId)        filters.assetTypeIds.add(asset.assetTypeId);
        if (asset.deviceTypeId)       filters.deviceTypeIds.add(asset.deviceTypeId);
        if (asset.activationStatusId) filters.activationStatusIds.add(asset.activationStatusId);
        if (asset.serviceLevelId)     filters.serviceLevelIds.add(asset.serviceLevelId);
    }

    const tenantList = Object.entries(tenants).map(([id, label]) => ({ id, label }));

    const filterResult = {};
    for (const [key, set] of Object.entries(filters)) {
        if (set.size > 0) {
            const all   = [...set].sort((a, b) => a - b);
            filterResult[key] = { valid: [all[0]], all, empty: [], invalid: ["INVALID"] };
        }
    }

    return { tenants: tenantList, filters: filterResult };
}

// ─── Merge helpers ─────────────────────────────────────────────────────────────

function mergeTenants(existing, discovered) {
    const map = {};
    for (const t of existing)   map[t.id] = t;
    for (const t of discovered) map[t.id] = t; // discovered overwrites if same id
    return Object.values(map);
}

function mergeFilters(existing, discovered) {
    return { ...existing, ...discovered };
}

function needsMoreFilters(filters) {
    const keys = ["assetTypeIds", "deviceTypeIds", "activationStatusIds"];
    return keys.some(k => !filters[k] || !filters[k].all?.length);
}

// ─── File I/O ──────────────────────────────────────────────────────────────────

function loadExisting(filePath, env, fallback) {
    try {
        if (!fs.existsSync(filePath)) return fallback;
        const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        return env ? (data[env] || fallback) : data;
    } catch (_) { return fallback; }
}

function saveTenants(filePath, env, tenants) {
    let existing = {};
    try { if (fs.existsSync(filePath)) existing = JSON.parse(fs.readFileSync(filePath, "utf-8")); } catch (_) {}
    delete existing._comment;
    existing[env] = tenants;
    existing._lastUpdated = new Date().toISOString();
    fs.writeFileSync(filePath, JSON.stringify(existing, null, 2));
}

function saveFilters(filePath, filters) {
    let existing = {};
    try { if (fs.existsSync(filePath)) existing = JSON.parse(fs.readFileSync(filePath, "utf-8")); } catch (_) {}
    const merged = { ...existing, ...filters, _lastUpdated: new Date().toISOString() };
    delete merged._comment;
    fs.writeFileSync(filePath, JSON.stringify(merged, null, 2));
}

// ─── HTTP helper ───────────────────────────────────────────────────────────────

async function gqlPost(url, apiKey, query, variables = {}) {
    const res = await fetch(url, {
        method:  "POST",
        headers: { "Content-Type": "application/json", "Authorization": apiKey },
        body:    JSON.stringify({ query, variables }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
}

module.exports = { autoDiscover };
