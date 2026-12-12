#!/usr/bin/env node
// Offline evaluation for the planned help bot: asks Claude real editor
// questions with different knowledge sources (wiki only, guide only, both)
// and writes the answers side by side for a human to grade.
// Changes nothing in OSMBC; reads the wiki directory and the guide only.
//
// Usage:
//   ANTHROPIC_API_KEY=... node tools/helpbot-eval.mjs \
//     --questions <questions-draft.md> --wiki <wiki dir> --out <dir> \
//     [--limit N] [--runs a,b] [--dry-run]
//
// Wiki pages: all pages marked with front matter "helpbot: true", by the
// same rule as the bot (wiki/wikiStore.js helpBotState).
//
// The questions file holds personal data (Mattermost posts) and stays
// outside the repository. Format: "## <id> (<date>, needs: …)" headings,
// the question text below, reference replies as "> **reply …:**" lines.

import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { helpBotState, splitFrontMatter } from "../wiki/wikiStore.js";
import { cleanAnswer, systemPrompt } from "../model/helpBotPrompt.js";

const siteUrl = "https://osmbc.openstreetmap.de";

// price per million tokens: input, output, cache read, cache write (5 min)
const prices = {
  "claude-haiku-5-5": [0.10, 0.50, 0.01, 0.125],
  "claude-sonnet-5-5": [2.00, 10.00, 0.10, 2.50]
};

const runs = [
  { name: "haiku-wiki", model: "claude-haiku-5-5", sources: ["wiki"] },
  { name: "haiku-guide", model: "claude-haiku-5-5", sources: ["guide"] },
  { name: "haiku-both", model: "claude-haiku-5-5", sources: ["guide", "wiki"] },
  { name: "sonnet-both", model: "claude-sonnet-5-5", sources: ["guide", "wiki"] }
];

function parseArgs(argv) {
  const args = { limit: Infinity, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--questions") args.questions = argv[++i];
    else if (a === "--wiki") args.wiki = argv[++i];
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--limit") args.limit = Number(argv[++i]);
    else if (a === "--runs") args.runs = argv[++i].split(",");
    else throw new Error("Unknown argument " + a);
  }
  if (!args.questions || !args.wiki || !args.out) throw new Error("--questions, --wiki and --out are required");
  return args;
}

function parseQuestions(text) {
  const sections = text.split(/^## /m).slice(1);
  return sections.map((s) => {
    const [head, ...rest] = s.split("\n");
    const id = head.split(" ")[0];
    const body = rest.join("\n");
    const lines = body.split("\n");
    const question = lines.filter((l) => !l.startsWith(">") && !l.startsWith("# ")).join("\n").trim();
    const replies = lines.filter((l) => l.startsWith(">")).join("\n").trim();
    return { id, head: head.trim(), question, replies };
  }).filter((q) => q.question);
}

function markdownFiles(dir, prefix = "") {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
    if (entry.name.startsWith(".") || entry.name === "media") continue;
    if (entry.isDirectory()) files.push(...markdownFiles(path.join(dir, entry.name), prefix + entry.name + "/"));
    else if (entry.name.endsWith(".md")) files.push({ id: prefix + entry.name.replace(/\.md$/, ""), file: path.join(dir, entry.name) });
  }
  return files;
}

function wikiPages(dir) {
  const pages = [];
  for (const { id, file } of markdownFiles(dir)) {
    const { frontMatter, body } = splitFrontMatter(fs.readFileSync(file, "utf8"));
    if (helpBotState(frontMatter) === "used") pages.push({ url: siteUrl + "/wiki/" + id, text: body });
  }
  return pages;
}

function system(sources, pages) {
  return systemPrompt({ guide: sources.includes("guide"), pages: sources.includes("wiki") ? pages : [] });
}

function cost(model, usage) {
  const [inp, out, read, write] = prices[model];
  return ((usage.input_tokens ?? 0) * inp + (usage.output_tokens ?? 0) * out +
    (usage.cache_read_input_tokens ?? 0) * read + (usage.cache_creation_input_tokens ?? 0) * write) / 1e6;
}

function foreignLinks(answer, pages) {
  const allowed = new Set(pages.map((p) => p.url));
  const links = answer.match(/https?:\/\/[^\s)\]>"]+/g) ?? [];
  return links.filter((l) => l.startsWith(siteUrl) && !allowed.has(l.replace(/[.,;]+$/, "")));
}

async function ask(client, run, sys, q) {
  const response = await client.messages.create({
    model: run.model,
    max_tokens: 4000,
    output_config: { effort: "medium" },
    system: sys,
    messages: [{ role: "user", content: q.question }]
  });
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
  return { text: (response.stop_reason === "refusal") ? "[refusal]" : cleanAnswer(text), usage: response.usage };
}

async function runOne(client, run, pages, questions) {
  const sys = system(run.sources, pages);
  const count = await client.messages.countTokens({ model: run.model, system: sys, messages: [{ role: "user", content: "x" }] });
  console.log(`${run.name}: prompt ${count.input_tokens} tokens`);
  const results = {};
  let total = 0;
  for (const q of questions) {
    const r = await ask(client, run, sys, q);
    r.cost = cost(run.model, r.usage);
    total += r.cost;
    results[q.id] = r;
    process.stdout.write(".");
  }
  console.log(` ${total.toFixed(3)} $`);
  return { promptTokens: count.input_tokens, total, results };
}

function report(questions, done, pages) {
  let out = "# Help bot eval\n\n";
  for (const [name, d] of Object.entries(done)) out += `- ${name}: prompt ${d.promptTokens} tokens, ${d.total.toFixed(3)} $\n`;
  for (const q of questions) {
    out += `\n---\n\n## ${q.head}\n\n**Question:**\n\n${q.question}\n\n`;
    if (q.replies) out += `**Reference (human replies):**\n\n${q.replies}\n\n`;
    for (const [name, d] of Object.entries(done)) {
      const r = d.results[q.id];
      const bad = foreignLinks(r.text, pages);
      out += `### ${name}${bad.length ? " ⚠ links not in list: " + bad.join(" ") : ""}\n\n${r.text}\n\n`;
    }
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const questions = parseQuestions(fs.readFileSync(args.questions, "utf8")).slice(0, args.limit);
  const pages = wikiPages(args.wiki);
  const selected = runs.filter((r) => !args.runs || args.runs.includes(r.name));
  const wikiChars = pages.reduce((n, p) => n + p.text.length, 0);
  console.log(`${questions.length} questions, ${pages.length} wiki pages (~${Math.round(wikiChars / 4000)}k tokens), runs: ${selected.map((r) => r.name).join(", ")}`);
  if (args.dryRun) return;
  const client = new Anthropic();
  const done = {};
  for (const run of selected) done[run.name] = await runOne(client, run, pages, questions);
  fs.mkdirSync(args.out, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  fs.writeFileSync(path.join(args.out, `results-${stamp}.md`), report(questions, done, pages));
  fs.writeFileSync(path.join(args.out, `results-${stamp}.json`), JSON.stringify(done, null, 1));
  console.log("written to " + args.out);
}

main().catch((err) => { console.error(err); process.exit(1); });
