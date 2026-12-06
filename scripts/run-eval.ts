/**
 * Evaluation runner. Scores the deterministic rules (always) and the optional Gemini preference
 * parser (only when GEMINI_API_KEY is set) against the hand-labeled sets in eval/, then writes
 * docs/EVALUATION.md. Free-tier friendly: ~50 parser calls, throttled.
 *
 *   npm run eval                                    # rules only
 *   $env:GEMINI_API_KEY="..."; npm.cmd run eval     # rules + Gemini parser (PowerShell)
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseWithAi } from "../src/lib/ai/parse";
import { VISION_ATTRIBUTES, readImageWithAi } from "../src/lib/ai/vision";
import { ATTRIBUTES, type Attribute } from "../src/lib/types";
import { extractAttributes } from "../src/lib/extract";
import { parseRequest } from "../src/lib/nlsearch";
import {
  pct,
  scoreParserCase,
  scoreTitleCase,
  summarizeParser,
  summarizeTitles,
  type ParserCaseScore,
  type ParserPrediction,
  type TitleCaseScore,
  type TitlePrediction,
} from "../eval/metrics";
import { PARSER_CASES } from "../eval/parser-cases";
import { TITLE_CASES } from "../eval/title-cases";

const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const delayMs = Number(process.env.EVAL_DELAY_MS ?? 4500);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function parserTable(name: string, scores: ParserCaseScore[], errors = 0): string {
  const s = summarizeParser(scores);
  const groups = Object.entries(s.byGroup)
    .map(([g, v]) => `${g} ${v.exact}/${v.cases}`)
    .join(", ");
  return [
    `| ${name} | ${s.cases}${errors ? ` (${errors} AI errors)` : ""} | ${pct(s.precision)} | ${pct(s.recall)} | ${pct(s.f1)} | ${pct(s.exactRate)} | ${s.inventedCount} | ${s.noteRecall === null ? "n/a" : pct(s.noteRecall)} | ${groups} |`,
  ].join("\n");
}

function failures(scores: ParserCaseScore[]): string {
  const bad = scores.filter((s) => !s.exact || s.noteOk === false);
  if (!bad.length) return "_None._";
  return bad
    .map((s) => {
      const bits = [
        s.wrong.length ? `wrong: ${s.wrong.join(", ")}` : "",
        s.invented.length ? `invented: ${s.invented.join(", ")}` : "",
        s.fn - s.wrong.length > 0 ? `missed ${s.fn - s.wrong.length}` : "",
        s.noteOk === false ? "no note for unsupported request" : "",
      ].filter(Boolean);
      return `- \`${s.id}\` (${s.group}) "${s.text}": ${bits.join("; ")}`;
    })
    .join("\n");
}

function titleRow(name: string, scores: TitleCaseScore[]): string {
  const s = summarizeTitles(scores);
  return `| ${name} | ${s.correct}/${s.goldStated} | ${pct(s.recall)} | ${pct(s.precision)} | ${s.wrong} | ${s.invented} |`;
}

function titleFailures(scores: TitleCaseScore[]): string {
  const bad = scores.filter((s) => s.wrong.length || s.invented.length);
  if (!bad.length) return "_None._";
  return bad
    .map((s) => `- \`${s.id}\` "${s.title}"${s.trap ? ` _(trap: ${s.trap})_` : ""}: ${[s.wrong.length ? `wrong ${s.wrong.join(", ")}` : "", s.invented.length ? `invented ${s.invented.join(", ")}` : ""].filter(Boolean).join("; ")}`)
    .join("\n");
}

async function main() {
  const out: string[] = [];
  const now = new Date().toISOString().slice(0, 10);

  // ---- 1. Preference parsing ----
  const rulesScores = PARSER_CASES.map((c) => scoreParserCase(c, parseRequest(c.text)));
  let aiScores: ParserCaseScore[] | null = null;
  let aiErrors = 0;
  if (apiKey) {
    aiScores = [];
    for (const c of PARSER_CASES) {
      const r = await parseWithAi(c.text, { apiKey, model });
      let pred: ParserPrediction;
      if (r.ok) pred = r.result;
      else {
        aiErrors++;
        console.error(`[ai-parse ${c.id}] ${r.reason}`);
        pred = { updates: {}, notes: [] }; // count an AI failure as "no answer", NOT as the rules' answer
      }
      aiScores.push(scoreParserCase(c, pred));
      await sleep(delayMs);
    }
  }

  // ---- 2. Listing-title attribute reading ----
  const titleRules: TitleCaseScore[] = TITLE_CASES.map((c) => scoreTitleCase(c, extractAttributes(c.title) as TitlePrediction));

  // ---- 3. Photo reading (needs your own labeled photos in eval/images/) ----
  const imagesDir = path.join(__dirname, "..", "eval", "images");
  const labelsFile = path.join(imagesDir, "labels.json");
  let photoScores: TitleCaseScore[] | null = null;
  let photoSkipped: string[] = [];
  let photoNote = "";
  if (!existsSync(labelsFile)) {
    photoNote = "No `eval/images/labels.json` yet. Add 15-20 of your own bag photos and labels (see `eval/images/README.md`) to measure the AI photo reader.";
  } else if (!apiKey) {
    photoNote = "Photos are labeled, but this run had no `GEMINI_API_KEY`.";
  } else {
    const labels = JSON.parse(readFileSync(labelsFile, "utf8")) as Record<string, Partial<Record<Attribute, string>>>;
    photoScores = [];
    for (const [file, gold] of Object.entries(labels)) {
      const full = path.join(imagesDir, file);
      const ext = path.extname(file).toLowerCase();
      const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
      if (!existsSync(full)) { photoSkipped.push(`${file} (missing)`); continue; }
      const r = await readImageWithAi(readFileSync(full).toString("base64"), mime, { apiKey, model });
      if (!r.ok) { photoSkipped.push(`${file} (${r.reason})`); await sleep(delayMs); continue; }
      const goldAll = Object.fromEntries(ATTRIBUTES.map((a) => [a, VISION_ATTRIBUTES.includes(a as never) ? (gold[a] ?? null) : null])) as Record<Attribute, string | null>;
      const predAll = Object.fromEntries(ATTRIBUTES.map((a) => [a, (r.attributes as Partial<Record<Attribute, string>>)[a] ?? null])) as TitlePrediction;
      photoScores.push(scoreTitleCase({ id: file, title: file, gold: goldAll }, predAll));
      await sleep(delayMs);
    }
  }

  out.push(`# Evaluation\n\n_Generated by \`npm run eval\` on ${now}. Do not edit by hand; edit \`eval/*.ts\` and re-run._\n`);
  out.push(
    `The gold sets are hand-labeled in \`eval/parser-cases.ts\` and \`eval/title-cases.ts\` using the labeling rules written at the top of each file. ` +
      `${apiKey ? `Gemini results below used model \`${model}\` (Gemini free tier), temperature 0, one run.` : "**The Gemini row is absent: this run had no `GEMINI_API_KEY`.** Re-run with a key to fill it in."}\n`,
  );

  out.push(`## 1. "Describe what you want" → preference settings (${PARSER_CASES.length} cases)\n`);
  out.push(`A setting counts as correct only if attribute, mode (must / prefer / don't care) and value all match. "Invented" = a setting for an attribute the gold set doesn't contain. "Note recall" = for requests the app can't express (exclusions, ranges, price, brand), how often the parser said so instead of silently dropping them.\n`);
  out.push(`| Parser | Cases | Precision | Recall | F1 | Exact-match cases | Invented | Note recall | Exact by group |\n|---|---|---|---|---|---|---|---|---|`);
  out.push(parserTable("Rules (baseline)", rulesScores));
  if (aiScores) out.push(parserTable("Gemini + validation", aiScores, aiErrors));
  out.push(`\n**Rules: cases not fully right**\n\n${failures(rulesScores)}\n`);
  if (aiScores) out.push(`**Gemini: cases not fully right**\n\n${failures(aiScores)}\n`);

  out.push(`## 2. Reading attributes from live listing titles, rules only (${TITLE_CASES.length} titles, ${summarizeTitles(titleRules).goldStated} stated attributes)\n`);
  out.push(`"Recall" = share of attributes the title really states that were read correctly. "Precision" = of the attributes asserted, the share that were right. "Wrong" = a different value than the title states. "Invented" = a value for an attribute the title doesn't state. This is the baseline any future AI reading of listings would have to beat.\n`);
  out.push(`| Method | Correct / stated | Recall | Precision | Wrong | Invented |\n|---|---|---|---|---|---|`);
  out.push(titleRow("Rules only (today)", titleRules));
  out.push(`\n**Wrong or invented**\n\n${titleFailures(titleRules)}\n`);

  out.push(`## 3. AI photo reading (your own labeled photos)\n`);
  if (photoScores) {
    out.push(`Only attributes a photo can show are scored (${VISION_ATTRIBUTES.join(", ")}); unlabeled ones count as "not visible", so any value the AI asserts there is "invented". The reader may abstain ("unsure"), so "missed" is not an error in the same way as a wrong answer.\n`);
    out.push(`| Method | Correct / labeled | Recall | Precision | Wrong | Invented |\n|---|---|---|---|---|---|`);
    out.push(titleRow(`Gemini vision (${photoScores.length} photos)`, photoScores));
    out.push(`\n**Wrong or invented**\n\n${titleFailures(photoScores)}\n`);
    if (photoSkipped.length) out.push(`Skipped: ${photoSkipped.join("; ")}\n`);
  } else {
    out.push(`${photoNote}\n`);
  }

  out.push(`## Caveats\n`);
  out.push(
    `- Small hand-labeled sets (${PARSER_CASES.length} and ${TITLE_CASES.length}); they find failure modes, they don't estimate real-world accuracy.\n` +
      `- The first drafts of the labels were written by Claude and must be reviewed by the team; labels are judgments (e.g. whether "cowhide" states Leather).\n` +
      `- The titles are realistic but written for this test, not sampled from live Google Shopping.\n` +
      `- Gemini output is nondeterministic across model versions; one run at temperature 0 is reported.\n` +
      `- The rules baseline is deterministic and is also enforced as a regression floor in \`tests/eval.test.ts\`.\n`,
  );

  const file = path.join(__dirname, "..", "docs", "EVALUATION.md");
  writeFileSync(file, out.join("\n"), "utf8");
  console.log(out.join("\n"));
  console.log(`\nWrote ${file}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : "eval failed");
  process.exit(1);
});
