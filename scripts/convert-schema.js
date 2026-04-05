/**
 * Convert Schema (Postman alternative to introspect.js)
 *
 * Use this if you exported the schema from Postman's "Save Response" instead
 * of running introspect.js directly.
 *
 * 1. Run the introspection query in Postman → Save Response → schema-raw.json
 * 2. Run: node scripts/convert-schema.js
 * 3. typemap.json is created — the auto-validator is now ready
 */

const fs   = require("fs");
const path = require("path");

const inputPath  = path.resolve(__dirname, "../schema-raw.json");
const outputPath = path.resolve(__dirname, "../typemap.json");
const schemaPath = path.resolve(__dirname, "../schema.json");

if (!fs.existsSync(inputPath)) {
    console.error(
        "schema-raw.json not found.\n" +
        "Steps:\n" +
        "  1. In Postman, run the introspection query (see introspect-postman.md)\n" +
        "  2. Click Save Response → Save to file → name it schema-raw.json\n" +
        "  3. Put schema-raw.json in d:\\graphql_api's\\\n" +
        "  4. Run this script again"
    );
    process.exit(1);
}

const raw    = JSON.parse(fs.readFileSync(inputPath, "utf-8"));
// Handle both { data: { __schema: ... } } and { __schema: ... } shapes
const schema = raw?.data?.__schema || raw?.__schema || raw;

if (!schema?.types) {
    console.error("Could not find schema types in schema-raw.json. Check the file structure.");
    process.exit(1);
}

// Save clean schema
fs.writeFileSync(schemaPath, JSON.stringify(schema, null, 2));

// Build typemap
const typeMap = {};
schema.types
    .filter(t => !t.name.startsWith("__") && t.fields)
    .forEach(t => {
        typeMap[t.name] = {};
        t.fields.forEach(f => {
            typeMap[t.name][f.name] = resolveTypeName(f.type);
        });
    });

fs.writeFileSync(outputPath, JSON.stringify(typeMap, null, 2));

// Print summary
const queryType = schema.types.find(t => t.name === schema.queryType?.name);
if (queryType?.fields) {
    console.log(`\nDiscovered ${queryType.fields.length} Query operations:`);
    queryType.fields.forEach(f => console.log(`  ✓ ${f.name}`));
}

console.log(`\nschema.json  → ${schemaPath}`);
console.log(`typemap.json → ${outputPath}`);
console.log(`\nDone — ${Object.keys(typeMap).length} types catalogued.`);
console.log("You can now run: npm run test:qa");

function resolveTypeName(typeRef) {
    if (!typeRef) return "Unknown";
    if (typeRef.kind === "NON_NULL") return `${resolveTypeName(typeRef.ofType)}!`;
    if (typeRef.kind === "LIST")     return `[${resolveTypeName(typeRef.ofType)}]`;
    return typeRef.name || "Unknown";
}
