// Costs and names of the Claude models OSMBC calls (First Draft, help bot):
// one price table for the log lines of both features.

// price per million tokens: input, output, cache read, cache write (5 min)
const prices = {
  "claude-opus-5-5": [4.00, 20.00, 0.20, 5.00],
  "claude-sonnet-5-5": [2.00, 10.00, 0.10, 2.50],
  "claude-haiku-5-5": [0.10, 0.50, 0.01, 0.125]
};

const names = {
  "claude-opus-5-5": "Claude Opus 5.5",
  "claude-sonnet-5-5": "Claude Sonnet 5.5",
  "claude-haiku-5-5": "Claude Haiku 5.5"
};

/**
 * Cost of one request in US dollars.
 * @param {string} model model id that answered (response.model)
 * @param {object} usage response.usage of the API answer
 * @returns {number|null} dollars, null for a model without known price
 */
export function cost(model, usage) {
  const p = prices[model];
  if (!p || !usage) return null;
  return ((usage.input_tokens ?? 0) * p[0] + (usage.output_tokens ?? 0) * p[1] +
    (usage.cache_read_input_tokens ?? 0) * p[2] + (usage.cache_creation_input_tokens ?? 0) * p[3]) / 1e6;
}

/**
 * All prompt tokens of a request, cached ones included.
 * @param {object} usage response.usage of the API answer
 * @returns {number} number of tokens
 */
export function promptTokens(usage) {
  return (usage?.input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0);
}

/**
 * The part of a log line that names model, tokens and cost, e.g.
 * "model claude-haiku-5-5, prompt 4210 tokens, answer 180 tokens, 0.0005 $".
 * Names the configured model too when another one answered (fallback).
 * @param {string} model model id that answered (response.model)
 * @param {string} configured model id that was asked for
 * @param {object} usage response.usage of the API answer
 * @returns {string} text for the log line
 */
export function usageText(model, configured, usage) {
  const dollars = cost(model, usage);
  return "model " + model + ((configured && configured !== model) ? " (configured " + configured + ")" : "") +
    ", prompt " + promptTokens(usage) + " tokens, answer " + (usage?.output_tokens ?? 0) + " tokens" +
    ((dollars === null) ? "" : ", " + dollars.toFixed(4) + " $");
}

/**
 * Name of a model for the pages, e.g. "Claude Sonnet 5.5".
 * @param {string} model model id
 * @returns {string} the name, the id itself for an unknown model
 */
export function modelName(model) {
  return names[model] ?? model;
}
