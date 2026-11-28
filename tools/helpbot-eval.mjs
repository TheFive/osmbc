#!/usr/bin/env node
// Offline evaluation for the planned help bot: asks Claude real editor
// questions with different knowledge sources (wiki only, guide only, both)
// and writes the answers side by side for a human to grade.
// Changes nothing in OSMBC; reads the wiki directory and the guide only.
//
// Usage:
//   ANTHROPIC_API_KEY=... node tools/helpbot-eval.mjs \
//     --questions <questions-draft.md> --wiki <wiki dir> --pages <list> \
//     --out <dir> [--limit N] [--runs a,b] [--dry-run]
//
// --pages: YAML file in the format of the admin config `helpbot`
// (`wikiPages:` list of page ids), so the tested list can be pasted there.
// Which pages fit is instance data, so the file stays outside the repo.
//
// The questions file holds personal data (Mattermost posts) and stays
// outside the repository. Format: "## <id> (<date>, needs: …)" headings,
// the question text below, reference replies as "> **reply …:**" lines.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { load as yamlLoad } from "js-yaml";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.join(here, "..");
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

const instructions = `You are the OSMBC help bot in the Mattermost team of weeklyOSM.
OSMBC (OpenStreetMap Blog Collector) is the tool the weeklyOSM editors use
to collect, write, translate, review and publish the weekly issue.
People asking are mostly new editors with full access.

How to answer:
- Answer in the language of the question.
- Short: a direct answer first, then at most a few numbered steps with the
  exact button and menu names from the documents below.
- Use only the documents below. If they do not answer the question, say so
  plainly and suggest asking in the language channel or a contact person
  from the wiki. Never invent buttons, menus, settings or rules.
- Questions about editorial decisions (what to publish, wording, conflicts)
  belong to the editors: give what the wiki says, if anything, and leave
  the decision to them.
- If the question reports a bug or something only an admin can change,
  say so and recommend telling an admin.
- Links: only link wiki pages from the page list below, with exactly the
  URL given there. No other OSMBC or wiki links.
- Answer the question only: no greeting, no reply to small talk, no
  section IDs from the guide (like G-…, W-…) in the answer.
- If a wiki page contradicts the guide about where to click, follow the
  guide (it describes the current version) and mention that the wiki page
  may be outdated.`;

function parseArgs(argv) {
  const args = { limit: Infinity, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--questions") args.questions = argv[++i];
    else if (a === "--wiki") args.wiki = argv[++i];
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--pages") args.pages = argv[++i];
    else if (a === "--limit") args.limit = Number(argv[++i]);
    else if (a === "--runs") args.runs = argv[++i].split(",");
    else throw new Error("Unknown argument " + a);
  }
  if (!args.questions || !args.wiki || !args.pages || !args.out) throw new Error("--questions, --wiki, --pages and --out are required");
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

function stripFrontMatter(text) {
  return text.replace(/^---\n[\s\S]*?\n---\n/, "");
}

function pageIds(file) {
  const pages = yamlLoad(fs.readFileSync(file, "utf8"))?.wikiPages;
  if (!Array.isArray(pages)) throw new Error(file + ": wikiPages must be a list");
  return pages;
}

function wikiPages(dir, ids) {
  return ids.map((id) => {
    const file = path.join(dir, id + ".md");
    if (!fs.existsSync(file)) throw new Error("Wiki page not found: " + id);
    const raw = fs.readFileSync(file, "utf8");
    if (/^---\n[\s\S]*?^access:/m.test(raw.split(/\n---\n/)[0])) throw new Error("Page with access restriction in the list: " + id);
    return { url: siteUrl + "/wiki/" + id, text: stripFrontMatter(raw) };
  });
}

function knowledge(sources, pages) {
  const parts = [];
  if (sources.includes("guide")) {
    parts.push("<guide>\n" + fs.readFileSync(path.join(repo, "docs/helpbot/osmbc-guide.md"), "utf8") + "\n</guide>");
    parts.push("<automatic_transitions>\n" + fs.readFileSync(path.join(repo, "docs/automatic-transitions.md"), "utf8") + "\n</automatic_transitions>");
  }
  if (sources.includes("wiki")) {
    parts.push("<wiki_page_list>\n" + pages.map((p) => p.url).join("\n") + "\n</wiki_page_list>");
    parts.push("<wiki>\n" + pages.map((p) => `<page url="${p.url}">\n${p.text}\n</page>`).join("\n") + "\n</wiki>");
  }
  return parts.join("\n\n");
}

function system(sources, pages) {
  return [
    { type: "text", text: instructions },
    { type: "text", text: knowledge(sources, pages), cache_control: { type: "ephemeral" } }
  ];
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
  return { text: (response.stop_reason === "refusal") ? "[refusal]" : text, usage: response.usage };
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
  const pages = wikiPages(args.wiki, pageIds(args.pages));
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
