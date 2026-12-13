import process from "process";
import {
	type AgentAction,
	configOf,
	type JobConfig,
	type RunRec,
} from "../infra/agents-core";

// ---------------------------------------------------------------------------
// Pure helpers shared across the agents modules — cron parsing, glob-lite
// matching, allow-list gating, after-chain cycle detection, run health,
// ${VAR} expansion and CSV escaping. No Win, no side effects.
// ---------------------------------------------------------------------------

// --- cron → schedule ---------------------------------------------------------

/// Expand one cron field (`*`, `*/n`, `a`, `a-b`, `a,b,c`) into sorted
/// numbers; null when the field uses syntax we don't model (names, `?`,
/// `L`, `W`, steps other than `*/n`).
function cronField(field: string, lo: number, hi: number): number[] | null {
	const f = field.trim();
	if (f === "*") {
		const out: number[] = [];
		for (let n = lo; n <= hi; n++) out.push(n);
		return out;
	}
	const step = /^\*\/(\d+)$/.exec(f);
	if (step) {
		const n = Number(step[1]);
		if (!Number.isInteger(n) || n < 1) return null;
		const out: number[] = [];
		for (let v = lo; v <= hi; v += n) out.push(v);
		return out;
	}
	const out: number[] = [];
	for (const part of f.split(",")) {
		const p = part.trim();
		const range = /^(\d+)-(\d+)$/.exec(p);
		if (range) {
			const a = Number(range[1]);
			const b = Number(range[2]);
			if (a < lo || b > hi || a > b) return null;
			for (let v = a; v <= b; v++) out.push(v);
			continue;
		}
		if (!/^\d+$/.test(p)) return null;
		const v = Number(p);
		if (v < lo || v > hi) return null;
		out.push(v);
	}
	return [...new Set(out)].sort((a, b) => a - b);
}

export interface CronSchedule {
	everyMin: number;
	dailyAt: string;
	/// True when the expression carries a day-of-week restriction — mapped
	/// to a weekly-ish `everyMin` (10080) since JobConfig has no weekday
	/// field. Best-effort, documented in the trigger UI.
	weekly: boolean;
}

/// Parse a 5-field cron (`min hour dom month dow`) into the schedule
/// knobs JobConfig already has. Returns null for unsupported shapes
/// (dom/month restrictions, `?`, named months, …).
export function parseCron(expr: string): CronSchedule | null {
	const parts = expr.trim().split(/\s+/);
	if (parts.length !== 5) return null;
	const [minF, hourF, domF, monF, dowF] = parts;
	if (domF.trim() !== "*" || monF.trim() !== "*") return null;
	const mins = cronField(minF, 0, 59);
	const hours = cronField(hourF, 0, 23);
	const dows = cronField(dowF, 0, 6);
	if (!mins || !hours || !dows) return null;
	const weekly = dowF.trim() !== "*";
	const hh = (n: number) => String(n).padStart(2, "0");
	// Single minute + single hour → daily at HH:MM (weekly dow adds the
	// everyMin fallback below).
	if (mins.length === 1 && hours.length === 1) {
		return {
			everyMin: weekly ? 10080 : 0,
			dailyAt: `${hh(hours[0])}:${hh(mins[0])}`,
			weekly,
		};
	}
	// `* * * * *`-ish minute granularity we can't express → hourly floor.
	if (hours.length === 24) {
		const step = mins.length > 1 ? Math.min(...mins) : mins[0];
		return { everyMin: Math.max(1, step), dailyAt: "", weekly };
	}
	// Multiple hours → coarsest common gap isn't worth modeling; use the
	// smallest minute step as an interval (documented approximation).
	const step = mins.length > 1 ? Math.min(...mins) : mins[0];
	return {
		everyMin: Math.max(1, step) * Math.max(1, hours.length),
		dailyAt: "",
		weekly,
	};
}

// --- glob-lite ---------------------------------------------------------------

/// `*` any run, `?` one char, everything else literal (case-insensitive).
export function globMatch(pat: string, text: string): boolean {
	const esc = pat.replace(/[.+^${}()|[\]\\]/g, "\\$&");
	const re = new RegExp(
		`^${esc.replace(/\*/g, ".*").replace(/\?/g, ".")}$`,
		"i",
	);
	return re.test(text);
}

/// The text an action's allow-glob is matched against: the path for fs_*,
/// cmd+args for shell, the URL for http.
export function actionTarget(a: AgentAction): string {
	switch (a.type) {
		case "shell":
			return `${a.cmd} ${a.args ?? ""}`.trim();
		case "http":
			return a.url;
		case "fs_read":
		case "fs_list":
		case "fs_write":
		case "fs_remove":
			return a.path;
		default:
			return "";
	}
}

/// Per-path approval rules: `allowGlobs` is a comma-separated glob list;
/// a gated action matching any glob counts as pre-approved.
export function autoAllowed(cfg: JobConfig, a: AgentAction): boolean {
	const list = cfg.allowGlobs
		.split(",")
		.map((g) => g.trim())
		.filter(Boolean);
	if (list.length === 0) return false;
	const target = actionTarget(a);
	return list.some((g) => globMatch(g, target));
}

// --- after-chain cycle detection ----------------------------------------------

/// Would `afterId` (the candidate upstream) create a cycle? Walks the
/// `config.after` chain from the candidate; hitting `selfId` means the
/// chain loops back.
export function afterCycle(
	w: string,
	s: string,
	selfId: string,
	afterId: string,
): boolean {
	const seen = new Set<string>([selfId]);
	let cur = afterId;
	while (cur && !seen.has(cur)) {
		seen.add(cur);
		cur = configOf(w, s, cur)().after;
	}
	return seen.has(cur);
}

// --- run health ----------------------------------------------------------------

export interface Health {
	/// Finished runs only (done+warn+error); 0–100, -1 when no data.
	rate: number;
	avgMs: number;
	runs: number;
	/// Mean provider-reported tokens across runs that recorded them
	/// (0 when none did — pre-token audits).
	avgTok: number;
	/// Runs that ended in error.
	errors: number;
}

/// Success-rate + average-duration + token/error aggregates from the
/// runs audit (the Activity card's health hint).
export function healthOf(runs: RunRec[]): Health {
	const done = runs.filter((r) => r.status !== "running");
	if (done.length === 0)
		return { rate: -1, avgMs: 0, runs: 0, avgTok: 0, errors: 0 };
	const ok = done.filter((r) => r.status === "done" || r.status === "warn");
	const avgMs = Math.round(
		done.reduce((a, r) => a + r.durationMs, 0) / done.length,
	);
	const tokRuns = done.filter(
		(r) => typeof r.tokens === "number" && r.tokens > 0,
	);
	const avgTok = tokRuns.length
		? Math.round(
				tokRuns.reduce((a, r) => a + (r.tokens ?? 0), 0) / tokRuns.length,
			)
		: 0;
	return {
		rate: Math.round((ok.length / done.length) * 100),
		avgMs,
		runs: done.length,
		avgTok,
		errors: done.filter((r) => r.status === "error").length,
	};
}

// --- ${VAR} expansion ------------------------------------------------------------

/// Replace `${NAME}` with the job's `meta.env` value first, then
/// `process.env.NAME` (nsh exposes the granted env names only —
/// PATH/HOME/etc. by default). Unknown vars stay literal so typos are
/// visible in the log instead of silently emptying a command.
export function expandVars(text: string, env?: Record<string, string>): string {
	return text.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (m, name: string) => {
		const v = env?.[name] ?? process.env[name];
		return v === undefined ? m : v;
	});
}

// --- misc ------------------------------------------------------------------------

/// `Name: value` header lines → record (agents `http` action field).
export function parseHeaders(raw: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const line of raw.split(/[\n;]/)) {
		const t = line.trim();
		if (!t) continue;
		const i = t.indexOf(":");
		if (i <= 0) continue;
		const k = t.slice(0, i).trim();
		const v = t.slice(i + 1).trim();
		if (k) out[k] = v;
	}
	return out;
}

/// CSV cell escaping for the audit export.
export function csvCell(v: string): string {
	return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
