/**
 * Schema-Driven Auto Validator
 *
 * Uses the saved typemap.json (from introspection) to automatically
 * validate ANY response object's field types — without writing
 * a single field-level assertion manually.
 *
 * How it works:
 *   1. You give it a response object and the GraphQL type name (e.g. "AdminAssetPageResponse")
 *   2. It looks up every field's declared type in typemap.json
 *   3. It validates each field's actual value against the declared type
 *   4. Returns a list of violations
 *
 * Zero config per API — just provide the type name from the schema.
 */

const fs   = require("fs");
const path = require("path");

let typeMap = null;

function loadTypeMap() {
    if (typeMap) return typeMap;
    const mapPath = path.resolve(__dirname, "../../typemap.json");
    if (!fs.existsSync(mapPath)) {
        throw new Error(
            "typemap.json not found. Run: node scripts/introspect.js\n" +
            "This fetches the schema and builds the type map automatically."
        );
    }
    typeMap = JSON.parse(fs.readFileSync(mapPath, "utf-8"));
    return typeMap;
}

/**
 * Auto-validate a response object against its GraphQL type definition.
 *
 * @param {object} responseObj  - The actual API response object
 * @param {string} typeName     - The GraphQL type name (e.g. "AdminAssetPageResponse")
 * @param {string} [path=""]    - Current field path for error messages
 * @returns {{ violations: string[], warnings: string[] }}
 */
function autoValidate(responseObj, typeName, path = "") {
    const map = loadTypeMap();
    const violations = [];
    const warnings   = [];

    if (!map[typeName]) {
        warnings.push(`Type "${typeName}" not found in typemap.json — run introspect.js to refresh`);
        return { violations, warnings };
    }

    const fieldDefs = map[typeName];

    for (const [fieldName, declaredType] of Object.entries(fieldDefs)) {
        const fieldPath = path ? `${path}.${fieldName}` : fieldName;
        const value     = responseObj?.[fieldName];

        const violation = checkType(value, fieldPath, declaredType);
        if (violation) violations.push(violation);
    }

    return { violations, warnings };
}

/**
 * Check a single value against its declared GraphQL type.
 * Returns a violation string if invalid, null if valid.
 */
function checkType(value, fieldPath, gqlType) {
    const isNonNull = gqlType.endsWith("!");
    const isList    = gqlType.includes("[");
    const baseType  = gqlType.replace(/[!\[\]]/g, "").trim();

    // Non-null check
    if (isNonNull && (value === null || value === undefined)) {
        return `[NON-NULL VIOLATION] "${fieldPath}" declared as "${gqlType}" but received: ${JSON.stringify(value)}`;
    }

    // Null on nullable — OK
    if (value === null || value === undefined) return null;

    // List type
    if (isList) {
        if (!Array.isArray(value)) {
            return `[TYPE VIOLATION] "${fieldPath}" declared as "${gqlType}" (list) but got ${typeof value}: ${JSON.stringify(value).slice(0, 80)}`;
        }
        return null; // inner element checking is expensive — flag at top level
    }

    // Scalar checks
    switch (baseType) {
        case "Int":
            if (typeof value !== "number")
                return `[TYPE VIOLATION] "${fieldPath}" must be Int (number) but got ${typeof value}: ${JSON.stringify(value)}\n  → API returned ${JSON.stringify(value)} — is it a string instead of a number?`;
            if (!Number.isInteger(value))
                return `[TYPE VIOLATION] "${fieldPath}" must be Int (whole number) but got float: ${value}`;
            break;

        case "Float":
            if (typeof value !== "number")
                return `[TYPE VIOLATION] "${fieldPath}" must be Float (number) but got ${typeof value}: ${JSON.stringify(value)}`;
            break;

        case "String":
            if (typeof value !== "string")
                return `[TYPE VIOLATION] "${fieldPath}" must be String but got ${typeof value}: ${JSON.stringify(value)}`;
            break;

        case "Boolean":
            if (typeof value !== "boolean")
                return `[TYPE VIOLATION] "${fieldPath}" must be Boolean (true/false) but got ${typeof value}: ${JSON.stringify(value)}\n  → "true", 0, 1 are NOT valid booleans in GraphQL`;
            break;

        case "ID":
            if (typeof value !== "string" && typeof value !== "number")
                return `[TYPE VIOLATION] "${fieldPath}" must be ID (string or number) but got ${typeof value}: ${JSON.stringify(value)}`;
            break;
    }

    return null; // valid
}

/**
 * Run autoValidate and throw if there are violations.
 * Use this directly in Jest tests.
 *
 * @param {object} responseObj
 * @param {string} typeName
 */
function assertSchemaContract(responseObj, typeName) {
    const { violations, warnings } = autoValidate(responseObj, typeName);

    if (warnings.length > 0) {
        console.warn("\n[SCHEMA VALIDATOR WARNINGS]");
        warnings.forEach(w => console.warn("  ⚠", w));
    }

    if (violations.length > 0) {
        const msg = `\n[SCHEMA CONTRACT VIOLATIONS] for type "${typeName}":\n` +
            violations.map((v, i) => `  ${i + 1}. ${v}`).join("\n");
        throw new Error(msg);
    }
}

module.exports = { autoValidate, assertSchemaContract, checkType };
