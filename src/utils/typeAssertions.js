/**
 * Type Assertion Utility — GraphQL Schema Contract Enforcement
 *
 * Core rule: if the GraphQL schema says a field is Int!, the response value
 * MUST be a JavaScript number AND a whole integer.
 * Returning "5" (string), 5.7 (float), or null all violate the contract.
 *
 * Usage:
 *   const { assertInt, assertBool, assertString } = require("../utils/typeAssertions");
 *   assertInt(response.assetCount, "assetCount");        // nullable Int
 *   assertInt(response.totalElements, "totalElements", false); // Int! (non-null)
 */

/**
 * Assert a value matches its declared GraphQL scalar type.
 *
 * @param {*}      value      - Actual value from API response
 * @param {string} fieldPath  - Human-readable name for error messages (e.g. "assets[0].count")
 * @param {string} gqlType    - GraphQL type: "Int", "Int!", "Float", "String!", "Boolean", "ID", etc.
 */
function assertType(value, fieldPath, gqlType) {
    const isNonNull = gqlType.endsWith("!");
    const isList    = gqlType.includes("[");
    const baseType  = gqlType.replace(/[!\[\]]/g, "").trim();

    // Non-null check: field declared as Type! must never be null/undefined
    if (isNonNull) {
        if (value === null || value === undefined) {
            throw new TypeError(
                `[TYPE CONTRACT VIOLATION] "${fieldPath}" is declared as "${gqlType}" (non-nullable) ` +
                `but received: ${JSON.stringify(value)}`
            );
        }
    }

    // If null and nullable — no further type check needed
    if (value === null || value === undefined) return;

    // List type: must be an array
    if (isList) {
        if (!Array.isArray(value)) {
            throw new TypeError(
                `[TYPE CONTRACT VIOLATION] "${fieldPath}" is declared as "${gqlType}" (list) ` +
                `but received non-array: ${typeof value} = ${JSON.stringify(value)}`
            );
        }
        // Recursively check each element's inner type
        if (value.length > 0) {
            const innerType = gqlType.replace(/^\[/, "").replace(/\]!?$/, "");
            value.forEach((item, i) => assertType(item, `${fieldPath}[${i}]`, innerType));
        }
        return;
    }

    // Scalar checks
    switch (baseType) {
        case "Int":
            if (typeof value !== "number") {
                throw new TypeError(
                    `[TYPE CONTRACT VIOLATION] "${fieldPath}" is declared as "${gqlType}" (Int) ` +
                    `but received ${typeof value}: ${JSON.stringify(value)}\n` +
                    `  → Did the API return a string like "5" instead of the number 5?`
                );
            }
            if (!Number.isInteger(value)) {
                throw new TypeError(
                    `[TYPE CONTRACT VIOLATION] "${fieldPath}" is declared as "${gqlType}" (Int) ` +
                    `but received a float: ${value}\n` +
                    `  → Int must be a whole number, not a decimal.`
                );
            }
            break;

        case "Float":
            if (typeof value !== "number") {
                throw new TypeError(
                    `[TYPE CONTRACT VIOLATION] "${fieldPath}" is declared as "${gqlType}" (Float) ` +
                    `but received ${typeof value}: ${JSON.stringify(value)}\n` +
                    `  → Did the API return a string like "9.99" instead of the number 9.99?`
                );
            }
            break;

        case "String":
            if (typeof value !== "string") {
                throw new TypeError(
                    `[TYPE CONTRACT VIOLATION] "${fieldPath}" is declared as "${gqlType}" (String) ` +
                    `but received ${typeof value}: ${JSON.stringify(value)}`
                );
            }
            break;

        case "Boolean":
            if (typeof value !== "boolean") {
                throw new TypeError(
                    `[TYPE CONTRACT VIOLATION] "${fieldPath}" is declared as "${gqlType}" (Boolean) ` +
                    `but received ${typeof value}: ${JSON.stringify(value)}\n` +
                    `  → Boolean must be literal true or false. Not "true", not 1, not 0.`
                );
            }
            break;

        case "ID":
            if (typeof value !== "string" && typeof value !== "number") {
                throw new TypeError(
                    `[TYPE CONTRACT VIOLATION] "${fieldPath}" is declared as "${gqlType}" (ID) ` +
                    `but received ${typeof value}: ${JSON.stringify(value)}`
                );
            }
            break;

        default:
            // Custom object type — just ensure it's a non-null object (not primitive)
            if (typeof value !== "object") {
                throw new TypeError(
                    `[TYPE CONTRACT VIOLATION] "${fieldPath}" is declared as "${gqlType}" (object type) ` +
                    `but received primitive ${typeof value}: ${JSON.stringify(value)}`
                );
            }
    }
}

// ─── Convenience wrappers ────────────────────────────────────────────────────

/** Int  — nullable whole integer */
const assertInt          = (v, p) => assertType(v, p, "Int");

/** Int! — non-null whole integer */
const assertIntRequired  = (v, p) => assertType(v, p, "Int!");

/** Float  — nullable number */
const assertFloat        = (v, p) => assertType(v, p, "Float");

/** Float! — non-null number */
const assertFloatRequired= (v, p) => assertType(v, p, "Float!");

/** String  — nullable string */
const assertString       = (v, p) => assertType(v, p, "String");

/** String! — non-null string */
const assertStringRequired=(v, p) => assertType(v, p, "String!");

/** Boolean  — nullable boolean */
const assertBoolean      = (v, p) => assertType(v, p, "Boolean");

/** Boolean! — non-null literal true/false */
const assertBoolRequired = (v, p) => assertType(v, p, "Boolean!");

/** ID  — nullable string or number */
const assertId           = (v, p) => assertType(v, p, "ID");

/** ID! — non-null string or number */
const assertIdRequired   = (v, p) => assertType(v, p, "ID!");

/** Array of any type */
const assertArray        = (v, p) => {
    if (!Array.isArray(v)) {
        throw new TypeError(
            `[TYPE CONTRACT VIOLATION] "${p}" must be an array but received ${typeof v}: ${JSON.stringify(v)}`
        );
    }
};

/** Non-null, non-empty array */
const assertNonEmptyArray = (v, p) => {
    assertArray(v, p);
    if (v.length === 0) {
        throw new TypeError(`[TYPE CONTRACT VIOLATION] "${p}" array must not be empty`);
    }
};

// ─── Business rule helpers ────────────────────────────────────────────────────

/** Assert value is a non-negative integer */
function assertNonNegativeInt(value, fieldPath) {
    assertIntRequired(value, fieldPath);
    if (value < 0) {
        throw new RangeError(
            `[BUSINESS RULE VIOLATION] "${fieldPath}" must be ≥ 0 but received: ${value}`
        );
    }
}

/** Assert value is a positive integer (≥ 1) */
function assertPositiveInt(value, fieldPath) {
    assertIntRequired(value, fieldPath);
    if (value < 1) {
        throw new RangeError(
            `[BUSINESS RULE VIOLATION] "${fieldPath}" must be ≥ 1 but received: ${value}`
        );
    }
}

/** Assert a string matches GUID format */
function assertGuid(value, fieldPath) {
    assertStringRequired(value, fieldPath);
    const guidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!guidPattern.test(value)) {
        throw new TypeError(
            `[FORMAT VIOLATION] "${fieldPath}" must be a valid GUID but received: "${value}"`
        );
    }
}

/** Assert pagination object (page, size, totalElements, totalPages, last) */
function assertPagination(result, requestedPage, requestedSize) {
    assertNonNegativeInt(result.page,          "page");
    assertNonNegativeInt(result.size,          "size");
    assertNonNegativeInt(result.totalElements, "totalElements");
    assertNonNegativeInt(result.totalPages,    "totalPages");
    assertBoolRequired  (result.last,          "last");

    if (result.page !== requestedPage) {
        throw new Error(
            `[PAGINATION MISMATCH] page: expected ${requestedPage}, got ${result.page}`
        );
    }
    if (result.size > requestedSize) {
        throw new Error(
            `[PAGINATION MISMATCH] size: expected ≤ ${requestedSize}, got ${result.size}`
        );
    }
    // last=true should align with reaching the final page
    if (result.totalPages > 0 && result.page === result.totalPages) {
        if (result.last !== true) {
            throw new Error(
                `[BUSINESS RULE VIOLATION] "last" should be true when page (${result.page}) === totalPages (${result.totalPages})`
            );
        }
    }
}

module.exports = {
    assertType,
    assertInt,
    assertIntRequired,
    assertFloat,
    assertFloatRequired,
    assertString,
    assertStringRequired,
    assertBoolean,
    assertBoolRequired,
    assertId,
    assertIdRequired,
    assertArray,
    assertNonEmptyArray,
    assertNonNegativeInt,
    assertPositiveInt,
    assertGuid,
    assertPagination,
};
