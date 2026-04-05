/**
 * Data-Driven Test Entry Point
 *
 * This ONE file runs ALL JSON test case files automatically.
 * It discovers every .json file under testcases/ and runs them.
 *
 * To add a new API:
 *   1. Create testcases/<service>/<operation>.json
 *   2. Create src/queries/<service>/<operation>.graphql
 *   3. Run: npm run test:qa
 *
 * Zero code changes required to this file.
 *
 * Run: npm run test:qa
 */

const fs   = require("fs");
const path = require("path");
const { runTestFile } = require("../core/testRunner");

const TESTCASES_DIR = path.resolve(__dirname, "../../testcases");

/**
 * Recursively find all .json files under testcases/ (skip _template.json)
 */
function discoverTestFiles(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files   = [];
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            files.push(...discoverTestFiles(fullPath));
        } else if (entry.isFile() && entry.name.endsWith(".json") && !entry.name.startsWith("_")) {
            files.push(fullPath);
        }
    }
    return files;
}

const testFiles = discoverTestFiles(TESTCASES_DIR);

if (testFiles.length === 0) {
    test("No test case files found", () => {
        throw new Error(`No JSON test files found in ${TESTCASES_DIR}`);
    });
} else {
    // Dynamically generate a describe block per JSON file
    for (const filePath of testFiles) {
        const relativePath = path.relative(TESTCASES_DIR, filePath);
        const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        const { operation, cases } = raw;

        describe(`[${relativePath}] ${operation}`, () => {
            let results;

            beforeAll(async () => {
                results = await runTestFile(filePath);
            }, 60000); // 60s timeout for all cases in one file

            // Generate one Jest test per case (skip group labels and _skip cases)
            const activeCases = cases.filter(c => !c._skip && !c.name?.startsWith("_"));
            activeCases.forEach((testCase, index) => {
                    test(testCase.name, () => {
                        const result = results[index];
                        if (!result) throw new Error(`Result missing for case index ${index}`);
                        if (!result.passed) {
                            throw new Error(
                                `Test case "${result.name}" failed:\n` +
                                result.errors.map(e => `  → ${e}`).join("\n")
                            );
                        }
                    });
                });
        });
    }
}
