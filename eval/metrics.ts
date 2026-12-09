import { ATTRIBUTES, type Attribute, type PreferenceMode } from "../src/lib/types";
import type { CaseGroup, ParserCase } from "./parser-cases";
import type { TitleCase } from "./title-cases";

/* ---------------- Preference parsing ---------------- */

export interface ParserPrediction {
  updates: Partial<Record<Attribute, { mode: PreferenceMode; value: string | null }>>;
  /** Budget (max price) the parser read, if any. Scored like one more attribute. */
  budget?: { mode: PreferenceMode; max: number | null };
  notes: string[];
}

export interface ParserCaseScore {
  id: string;
  group: CaseGroup;
  text: string;
  tp: number;
  fp: number;
  fn: number;
  /** Predicted attributes the gold set doesn't have at all (the parser made something up). */
  invented: Attribute[];
  /** Predicted attributes that exist in gold but with a different mode or value. */
  wrong: Attribute[];
  /** null when the case doesn't expect a note. */
  noteOk: boolean | null;
  exact: boolean;
}

const triple = (a: Attribute, p: { mode: PreferenceMode; value: string | null }) => `${a}|${p.mode}|${p.value ?? ""}`;

export function scoreParserCase(c: ParserCase, pred: ParserPrediction): ParserCaseScore {
  const gold = new Map(Object.entries(c.expected).map(([a, p]) => [a as Attribute, triple(a as Attribute, p)]));
  const got = new Map(Object.entries(pred.updates).map(([a, p]) => [a as Attribute, triple(a as Attribute, p!)]));
  // The budget is scored as one more "attribute" so a missed or invented price limit counts like any other error.
  const BUDGET = "budget" as Attribute;
  if (c.budget) gold.set(BUDGET, `budget|${c.budget.mode}|${c.budget.max}`);
  if (pred.budget && pred.budget.max) got.set(BUDGET, `budget|${pred.budget.mode}|${pred.budget.max}`);
  let tp = 0;
  const invented: Attribute[] = [];
  const wrong: Attribute[] = [];
  for (const [a, t] of got) {
    if (gold.get(a) === t) tp++;
    else if (gold.has(a)) wrong.push(a);
    else invented.push(a);
  }
  const fp = got.size - tp;
  const fn = gold.size - tp;
  return {
    id: c.id,
    group: c.group,
    text: c.text,
    tp,
    fp,
    fn,
    invented,
    wrong,
    noteOk: c.expectNote ? pred.notes.length > 0 : null,
    exact: fp === 0 && fn === 0,
  };
}

export interface ParserSummary {
  cases: number;
  precision: number;
  recall: number;
  f1: number;
  exactRate: number;
  inventedCount: number;
  noteRecall: number | null;
  byGroup: Record<string, { cases: number; exact: number }>;
}

const ratio = (a: number, b: number) => (b === 0 ? 1 : a / b);

export function summarizeParser(scores: ParserCaseScore[]): ParserSummary {
  const tp = scores.reduce((s, x) => s + x.tp, 0);
  const fp = scores.reduce((s, x) => s + x.fp, 0);
  const fn = scores.reduce((s, x) => s + x.fn, 0);
  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  const noted = scores.filter((s) => s.noteOk !== null);
  const byGroup: ParserSummary["byGroup"] = {};
  for (const s of scores) {
    const g = (byGroup[s.group] ??= { cases: 0, exact: 0 });
    g.cases++;
    if (s.exact) g.exact++;
  }
  return {
    cases: scores.length,
    precision,
    recall,
    f1: precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall),
    exactRate: ratio(scores.filter((s) => s.exact).length, scores.length),
    inventedCount: scores.reduce((s, x) => s + x.invented.length, 0),
    noteRecall: noted.length ? ratio(noted.filter((s) => s.noteOk).length, noted.length) : null,
    byGroup,
  };
}

/* ---------------- Listing-title attribute reading ---------------- */

export type TitlePrediction = Record<Attribute, string | null>;

export interface TitleCaseScore {
  id: string;
  title: string;
  trap?: string;
  correct: Attribute[];
  /** Gold has a value, prediction is unknown. */
  missed: Attribute[];
  /** Both have a value and they differ. */
  wrong: Attribute[];
  /** Gold is unknown but the prediction asserts a value. */
  invented: Attribute[];
}

export function scoreTitleCase(c: TitleCase, pred: TitlePrediction): TitleCaseScore {
  const s: TitleCaseScore = { id: c.id, title: c.title, trap: c.trap, correct: [], missed: [], wrong: [], invented: [] };
  for (const a of ATTRIBUTES) {
    const gold = c.gold[a];
    const got = pred[a];
    if (gold && got) (gold === got ? s.correct : s.wrong).push(a);
    else if (gold && !got) s.missed.push(a);
    else if (!gold && got) s.invented.push(a);
  }
  return s;
}

export interface TitleSummary {
  listings: number;
  goldStated: number;
  correct: number;
  missed: number;
  wrong: number;
  invented: number;
  /** Share of truly stated attributes that were read correctly. */
  recall: number;
  /** Of the attributes the reader asserted, the share that were right. */
  precision: number;
  /** Wrong + invented: assertions the listing text doesn't support. */
  falseClaims: number;
}

export function summarizeTitles(scores: TitleCaseScore[]): TitleSummary {
  const n = (k: "correct" | "missed" | "wrong" | "invented") => scores.reduce((s, x) => s + x[k].length, 0);
  const correct = n("correct");
  const missed = n("missed");
  const wrong = n("wrong");
  const invented = n("invented");
  return {
    listings: scores.length,
    goldStated: correct + missed + wrong,
    correct,
    missed,
    wrong,
    invented,
    recall: ratio(correct, correct + missed + wrong),
    precision: ratio(correct, correct + wrong + invented),
    falseClaims: wrong + invented,
  };
}

export const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
