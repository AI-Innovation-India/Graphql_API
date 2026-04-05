/**
 * Environment loader
 * Usage: ENV=qa npm test  |  ENV=dev npm test  |  ENV=stage npm test
 * Default: qa
 *
 * Tenants come from testdata/tenants.json — not from .env
 */

const path = require("path");
const fs   = require("fs");

const envName = (process.env.ENV || "qa").toLowerCase();
const envFile = path.resolve(__dirname, `../../.env.${envName}`);

if (!fs.existsSync(envFile)) {
    throw new Error(
        `[env] .env.${envName} not found.\n` +
        `Copy .env.qa → .env.${envName} and fill in API_KEY and GRAPHQL_URL.`
    );
}

require("dotenv").config({ path: envFile });

const config = {
    env:             envName,
    graphqlUrl:      process.env.GRAPHQL_URL,
    apiKey:          process.env.API_KEY,
    invalidTenantId: process.env.INVALID_TENANT_ID || "00000000-0000-0000-0000-000000000000",
};

// Validate only what is required
if (!config.graphqlUrl) {
    throw new Error(`[env] GRAPHQL_URL is missing in .env.${envName}`);
}
if (!config.apiKey || config.apiKey.includes("YOUR_")) {
    throw new Error(
        `[env] API_KEY is not filled in .env.${envName}\n` +
        `Open .env.${envName} and replace YOUR_QA_API_KEY_HERE with your real Bearer token.`
    );
}

console.log(`\n[ENV] ${envName.toUpperCase()} → ${config.graphqlUrl}\n`);

module.exports = config;
