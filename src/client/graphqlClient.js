/**
 * GraphQL Client
 * Single place to configure all HTTP settings for GraphQL requests.
 * Completely independent of Postman — uses graphql-request library.
 */

const { GraphQLClient } = require("graphql-request");
const config = require("../config/env");

/**
 * Authenticated client — used for all happy path and normal tests
 */
const client = new GraphQLClient(config.graphqlUrl, {
    headers: {
        Authorization: config.apiKey,
        "Content-Type": "application/json",
    },
    // Capture full response including errors (don't throw on GraphQL errors)
    errorPolicy: "all",
});

/**
 * Unauthenticated client — used for auth negative tests
 * Simulates "No Api Key" requests
 */
const unauthenticatedClient = new GraphQLClient(config.graphqlUrl, {
    headers: {
        "Content-Type": "application/json",
        // Deliberately no Authorization header
    },
    errorPolicy: "all",
});

/**
 * Client with invalid/wrong API key — for auth negative tests
 */
const invalidAuthClient = new GraphQLClient(config.graphqlUrl, {
    headers: {
        Authorization: "Bearer INVALID_TOKEN_FOR_TESTING",
        "Content-Type": "application/json",
    },
    errorPolicy: "all",
});

/**
 * Execute a GraphQL query and return { data, errors, status, responseTime }
 * Never throws — always returns the result or error info for assertions.
 *
 * @param {GraphQLClient} gqlClient
 * @param {string} query  - GraphQL query string
 * @param {object} variables
 * @returns {{ data, errors, responseTime }}
 */
async function execute(gqlClient, query, variables = {}) {
    const start = Date.now();
    try {
        const result = await gqlClient.rawRequest(query, variables);
        const responseTime = Date.now() - start;
        return {
            data:         result.data,
            errors:       result.errors || null,
            status:       result.status,
            responseTime,
        };
    } catch (err) {
        const responseTime = Date.now() - start;
        // graphql-request throws on HTTP errors (401, 403, 500)
        return {
            data:         err.response?.data   || null,
            errors:       err.response?.errors || [{ message: err.message }],
            status:       err.response?.status || 0,
            responseTime,
        };
    }
}

module.exports = {
    execute,
    client,
    unauthenticatedClient,
    invalidAuthClient,
};
