#!/usr/bin/env node
// Evaluation of the help bot field test: reads the protocol files
// (helpbot-YYYY-MM.jsonl from HelpBotConfig.logDirectory, copied from the
// server) and writes a Markdown report: counts, reasons, cost, then every
// answer with its feedback, 👎 first. The latest feedback per answer counts.
// The files hold personal data: keep them and the report outside the
// repository.
//
// Usage: node tools/helpbot-log-report.mjs <file or directory> [...] > report.md

import fs from "node:fs";
import path from "node:path";

function files(args) {
  return args.flatMap((arg) => fs.statSync(arg).isDirectory()
    ? fs.readdirSync(arg).filter((f) => /^helpbot-.*\.jsonl$/.test(f)).sort().map((f) => path.join(arg, f))
    : [arg]);
}

function read(list) {
  const answers = new Map();
  const feedback = new Map();
  for (const file of list) {
    for (const line of fs.readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const entry = JSON.parse(line);
      if (entry.type === "answer") answers.set(entry.id, entry);
      if (entry.type === "feedback") feedback.set(entry.id, entry);
    }
  }
  return { answers: [...answers.values()], feedback };
}

function quote(text) {
  return String(text ?? "").split("\n").map((l) => "> " + l).join("\n");
}

function report({ answers, feedback }) {
  const rated = (rating) => answers.filter((a) => feedback.get(a.id)?.rating === rating);
  const reasons = {};
  for (const f of feedback.values()) for (const r of f.reasons ?? []) reasons[r] = (reasons[r] ?? 0) + 1;
  const cost = answers.reduce((sum, a) => sum + (a.cost ?? 0), 0);
  const users = new Set(answers.map((a) => a.user));
  let out = "# Help bot field test\n\n";
  out += `- Answers: ${answers.length} from ${users.size} users, ${answers[0]?.ts?.substring(0, 10) ?? "-"} to ${answers.at(-1)?.ts?.substring(0, 10) ?? "-"}\n`;
  out += `- 👍 ${rated("up").length}, 👎 ${rated("down").length}, no feedback ${answers.length - rated("up").length - rated("down").length}\n`;
  out += "- Reasons: " + (Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(", ") || "none") + "\n";
  out += `- Cost: ${cost.toFixed(3)} $\n`;
  const order = { down: 0, undefined: 1, up: 2 };
  const sorted = [...answers].sort((a, b) => order[feedback.get(a.id)?.rating] - order[feedback.get(b.id)?.rating] || a.ts.localeCompare(b.ts));
  for (const a of sorted) {
    const f = feedback.get(a.id);
    out += `\n---\n\n## ${f ? (f.rating === "up" ? "👍" : "👎") : "–"} ${a.ts.substring(0, 16).replace("T", " ")} ${a.user} (turn ${a.turn ?? 1})\n\n`;
    out += "**Question:**\n\n" + quote(a.question) + "\n\n**Answer:**\n\n" + quote(a.answer) + "\n\n";
    if (f) out += `**Feedback:** ${(f.reasons ?? []).join(", ") || "-"}${f.comment ? " — " + f.comment : ""}\n\n`;
    out += `<sub>${a.model}, ${(a.usage?.input_tokens ?? 0) + (a.usage?.cache_read_input_tokens ?? 0) + (a.usage?.cache_creation_input_tokens ?? 0)} prompt tokens, wiki: ${(a.wikiPages ?? []).length} pages</sub>\n`;
  }
  return out;
}

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("Usage: node tools/helpbot-log-report.mjs <file or directory> [...] > report.md");
  process.exit(1);
}
process.stdout.write(report(read(files(args))));
