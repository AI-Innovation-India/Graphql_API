/**
 * Schema Introspection Script
 *
 * Fetches the full GraphQL schema from the API and saves it to schema.json.
 * This is the foundation of auto type validation — we know every field's type
 * without writing a single assertion manually.
 *
 * Run: node scripts/introspect.js
 *      ENV=dev node scripts/introspect.js
 */

const fs   = require("fs");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, `../.env.${process.env.ENV || "qa"}`) });

const INTROSPECTION_QUERY = `
  query IntrospectionQuery {
    __schema {
      queryType { name }
      mutationType { name }
      types {
        kind
        name
        description
        fields(includeDeprecated: true) {
          name
          description
          isDeprecated
          deprecationReason
          type { ...TypeRef }
          args {
            name
            type { ...TypeRef }
            defaultValue
          }
        }
        inputFields {
          name
          type { ...TypeRef }
          defaultValue
        }
        enumValues(includeDeprecated: true) {
          name
          isDeprecated
        }
      }
    }
  }

  fragment TypeRef on __Type {
    kind
    name
    ofType {
      kind
      name
      ofType {
        kind
        name
        ofType {
          kind
          name
          ofType { kind name }
        }
      }
    }
  }
`;

async function introspect() {
    const url    = process.env.GRAPHQL_URL;
    const apiKey = process.env.API_KEY;

    if (!url || !apiKey) {
        console.error("Missing GRAPHQL_URL or API_KEY in .env file");
        process.exit(1);
    }

    console.log(`Fetching schema from: ${url}`);

    const response = await fetch(url, {
        method:  "POST",
        headers: {
            "Content-Type":  "application/json",
            "Authorization": apiKey,
        },
        body: JSON.stringify({ query: INTROSPECTION_QUERY }),
    });

    if (!response.ok) {
        console.error(`HTTP ${response.status}: ${await response.text()}`);
        process.exit(1);
    }

    const json = await response.json();

    if (json.errors) {
        console.error("GraphQL errors during introspection:", JSON.stringify(json.errors, null, 2));
        process.exit(1);
    }

    // Save raw schema
    const schemaPath = path.resolve(__dirname, "../schema.json");
    fs.writeFileSync(schemaPath, JSON.stringify(json.data.__schema, null, 2));
    console.log(`\nSchema saved to: ${schemaPath}`);

    // Print a summary of discovered operations
    const schema = json.data.__schema;
    const queryTypeName = schema.queryType?.name || "Query";
    const queryType = schema.types.find(t => t.name === queryTypeName);

    if (queryType?.fields) {
        console.log(`\nDiscovered ${queryType.fields.length} Query operations:`);
        queryType.fields.forEach(f => {
            const returnType = resolveTypeName(f.type);
            console.log(`  ✓ ${f.name} → ${returnType}`);
        });
    }

    // Also save a simplified field-type map for use by the validator
    const typeMap = buildTypeMap(schema.types);
    const typeMapPath = path.resolve(__dirname, "../typemap.json");
    fs.writeFileSync(typeMapPath, JSON.stringify(typeMap, null, 2));
    console.log(`\nType map saved to: ${typeMapPath}`);
    console.log(`\nDone. ${Object.keys(typeMap).length} types catalogued.`);
}

/**
 * Resolve a GraphQL type reference to a human-readable string
 * e.g. { kind: "NON_NULL", ofType: { kind: "SCALAR", name: "Int" } } → "Int!"
 */
function resolveTypeName(typeRef) {
    if (!typeRef) return "Unknown";
    if (typeRef.kind === "NON_NULL") return `${resolveTypeName(typeRef.ofType)}!`;
    if (typeRef.kind === "LIST")     return `[${resolveTypeName(typeRef.ofType)}]`;
    return typeRef.name || "Unknown";
}

/**
 * Build a flat map: TypeName → { fieldName → gqlTypeString }
 * Used by the auto-validator to look up expected types
 */
function buildTypeMap(types) {
    const map = {};
    types
        .filter(t => !t.name.startsWith("__") && t.fields)
        .forEach(t => {
            map[t.name] = {};
            t.fields.forEach(f => {
                map[t.name][f.name] = resolveTypeName(f.type);
            });
        });
    return map;
}

introspect().catch(err => {
    console.error("Introspection failed:", err.message);
    process.exit(1);
});
