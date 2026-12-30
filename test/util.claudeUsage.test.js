import should from "should";
import { cost, modelName, promptTokens, usageText } from "../util/claudeUsage.js";

describe("util/claudeUsage", function() {
  const usage = { input_tokens: 1000, output_tokens: 100, cache_read_input_tokens: 2000, cache_creation_input_tokens: 500 };

  it("[tech] should compute the cost of a request from the price table", function() {
    // haiku: 1000 * 0.10 + 100 * 0.50 + 2000 * 0.01 + 500 * 0.125 per million
    should(cost("claude-haiku-5-5", usage)).be.approximately(0.0002325, 1e-10);
    should(cost("claude-opus-5-5", { input_tokens: 1000, output_tokens: 100 })).be.approximately(0.006, 1e-10);
  });
  it("[tech] should give no cost for an unknown model or no usage", function() {
    should(cost("claude-unknown", usage)).be.null();
    should(cost("claude-haiku-5-5", undefined)).be.null();
  });
  it("[tech] should count cached prompt tokens too", function() {
    should(promptTokens(usage)).eql(3500);
    should(promptTokens(undefined)).eql(0);
  });
  it("[tech] should name the configured model only when another one answered", function() {
    should(usageText("claude-sonnet-5-5", "claude-sonnet-5-5", { input_tokens: 1000, output_tokens: 100 }))
      .eql("model claude-sonnet-5-5, prompt 1000 tokens, answer 100 tokens, 0.0030 $");
    should(usageText("claude-opus-5", "claude-opus-5-5", { input_tokens: 10, output_tokens: 1 }))
      .eql("model claude-opus-5 (configured claude-opus-5-5), prompt 10 tokens, answer 1 tokens");
  });
  it("[tech] should give the display name of a model, the id for an unknown one", function() {
    should(modelName("claude-haiku-5-5")).eql("Claude Haiku 5.5");
    should(modelName("claude-opus-5")).eql("claude-opus-5");
  });
});
