import { Storage } from "nsh";
import { fsEvents, fsRead, fsWatch } from "../../../../../packages/app-sdk/src/infra/fs";
import { PREFS_KEY } from "../../../../../packages/app-sdk/src/infra/prefs";
import { spaceItems } from "../../../../../packages/app-sdk/src/infra/space-items";
import { type Win, winState } from "../../../../../packages/app-sdk/src/infra/win";
import { configOf, type JobConfig, setConfig } from "./agents-core";
import { setJobEndHook } from "./agents-exec";
import { fireJob } from "./agents-triggers";
import { webhookTick } from "./agents-webhook";

// ---------------------------------------------------------------------------
// Trigger engine — module-level, NOT component-scoped. `ensureTriggers`
// starts one interval per (window, space); the interval lives in the
// module-level `tickers` map, so it keeps firing after AgentsApp unmounts
// (until the process exits — this runtime has no app-shutdown hook).
// `ensureTriggerEngine` (called on every AgentsApp mount) additionally
// scans the prefs blob for every (window, space) that has a persisted
// non-manual trigger config, so triggers configured in a previous
// session — or in a window whose AgentsApp isn't currently mounted —
// still get a ticker. Each ticker binds `winState(winId)`, the shared
// per-window bridge cached in infra/state: window ids survive
// close/reopen, and a second window's agents space gets its own ticker
// on the next scan. Chosen over a single global Win because routes are
// per-window (`{win}` in every call body).
// Each tick: register watch paths, drain fs.events → fire matches, fire
// due schedules. on_done chains ride the executor's job-end hook.
// ---------------------------------------------------------------------------

const TICK_MS = 5_000;

interface SpaceKey {
	win: Win;
	space: string;
}

const tickers = new Map<string, ReturnType<typeof setInterval>>();
/// winId → set of fs.watch paths already registered this session.
const watched = new Map<string, Set<string>>();
let hookInstalled = false;

const labelOf = (w: string, s: string, i: string) =>
	spaceItems(w, s)().items.find((x) => x.id === i)?.label ?? "job";

// --- schedule ---------------------------------------------------------------

/// Is a schedule-mode job due right now? `lastFired === 0` only arms the
/// cursor (first fire happens one interval/day later, not at boot).
function scheduleDue(cfg: JobConfig): boolean {
	if (cfg.mode !== "schedule" || cfg.lastFired === 0) return false;
	const now = Date.now();
	if (cfg.everyMin > 0) {
		return now - cfg.lastFired >= cfg.everyMin * 60_000;
	}
	const m = /^(\d{1,2}):(\d{2})$/.exec(cfg.dailyAt.trim());
	if (!m) return false;
	const d = new Date(now);
	const target = new Date(
		d.getFullYear(),
		d.getMonth(),
		d.getDate(),
		Number(m[1]),
		Number(m[2]),
	).getTime();
	// Due when today's target has passed since the last fire (covers both
	// "fired yesterday" and "missed while asleep" within today).
	return now >= target && cfg.lastFired < target;
}

// --- watch -------------------------------------------------------------------

/// Glob-lite → RegExp: `*` any run, `?` one char, everything else literal.
function globRe(pat: string): RegExp {
	const esc = pat.replace(/[.+^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`^${esc.replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i");
}

/// One tick: register watches, drain events, fire due schedules.
async function tick(key: SpaceKey) {
	const { win, space } = key;
	const winId = win.id;
	const items = spaceItems(winId, space)().items;
	const watchers: {
		id: string;
		path: string;
		re: RegExp | null;
		grep: RegExp | null;
	}[] = [];
	for (const it of items) {
		const cfg = configOf(winId, space, it.id)();
		if (cfg.mode === "watch" && cfg.watchPath) {
			let grep: RegExp | null = null;
			if (cfg.watchGrep.trim()) {
				try {
					grep = new RegExp(cfg.watchGrep);
				} catch {
					grep = null; // invalid regex — path match still applies
				}
			}
			watchers.push({
				id: it.id,
				path: cfg.watchPath,
				re: cfg.watchPattern ? globRe(cfg.watchPattern) : null,
				grep,
			});
		} else if (cfg.mode === "schedule") {
			// lastFired === 0 arms the cursor on first sight so schedules
			// don't all fire at app boot — the first real fire happens one
			// interval/day after the job was configured.
			if (cfg.lastFired === 0)
				setConfig(winId, space, it.id, { ...cfg, lastFired: Date.now() });
			else if (scheduleDue(cfg)) fireJob(win, winId, space, it.id, "schedule");
		}
	}
	// Webhook pollers run every tick, independent of fs watchers (own
	// per-job throttle inside webhookTick).
	await webhookTick(win, winId, space);
	if (watchers.length === 0) return;
	// Register each unique path once per session.
	let reg = watched.get(winId);
	if (!reg) {
		reg = new Set();
		watched.set(winId, reg);
	}
	for (const wp of new Set(watchers.map((x) => x.path))) {
		if (!reg.has(wp)) {
			reg.add(wp);
			void fsWatch(win, wp).catch(() => reg?.delete(wp));
		}
	}
	const events = await fsEvents(win).catch(() => [] as string[]);
	for (const ev of events) {
		// Line shape: `kind|watch_path|file_path`.
		const parts = ev.split("|");
		if (parts.length < 3) continue;
		const file = parts[parts.length - 1];
		for (const wk of watchers) {
			const under =
				parts[1] === wk.path ||
				parts[1].startsWith(`${wk.path}/`) ||
				parts[1].startsWith(`${wk.path}\\`);
			if (!under) continue;
			if (wk.re && !wk.re.test(file) && !wk.re.test(parts.slice(1).join("|")))
				continue;
			// Content-match trigger: watchGrep reads the changed file and
			// only fires when the pattern hits its text (best-effort —
			// unreadable files/dirs just don't match).
			if (wk.grep) {
				const text = await fsRead(win, file, 64_000)
					.then((r) => r.content ?? "")
					.catch(() => "");
				if (!wk.grep.test(text)) continue;
			}
			fireJob(win, winId, space, wk.id, `watch:${file}`);
		}
	}
}

// --- lifecycle ----------------------------------------------------------------

/// Install the on_done chain hook once: when a job ends done/warn, fire
/// every sibling job whose `config.after` names it. Configs persist in
/// the prefs blob, so chains configured in a previous session still
/// fire as long as the engine was started this session.
function installHook() {
	if (hookInstalled) return;
	hookInstalled = true;
	setJobEndHook((win, w, s, i, status) => {
		if (status !== "done" && status !== "warn") return;
		for (const it of spaceItems(w, s)().items) {
			if (it.id === i) continue;
			const cfg = configOf(w, s, it.id)();
			if (cfg.mode === "on_done" && cfg.after === i) {
				fireJob(win, w, s, it.id, `on_done:${labelOf(w, s, i)}`);
			}
		}
	});
}

/// Start (once) the per-window ticker for a space. Module-level: the
/// interval survives AgentsApp unmount; repeated calls are no-ops.
export function ensureTriggers(win: Win, space: string) {
	installHook();
	const key = `${win.id}:${space}`;
	if (tickers.has(key)) return;
	tickers.set(
		key,
		setInterval(() => void tick({ win, space }).catch(() => {}), TICK_MS),
	);
}

/// P3 entry point — AgentsApp calls this on mount. Besides the mounted
/// space it scans the prefs blob for every `appdata:<win>:<space>:*:config`
/// record whose mode isn't "manual" and starts a ticker for that
/// (window, space) via `winState(winId)`. Paused triggers still get a
/// ticker (fireJob gates them per-fire) so unpausing needs no restart.
/// Async scan; failures degrade to "mounted space only".
export function ensureTriggerEngine(win: Win, space: string) {
	installHook();
	ensureTriggers(win, space);
	void (async () => {
		try {
			const raw = await Storage.getItem(PREFS_KEY);
			if (!raw) return;
			const p = JSON.parse(raw) as Record<string, unknown>;
			for (const k of Object.keys(p)) {
				// appdata keys: appdata:<winId>:<space>:<itemId>:<field>;
				// winId may itself contain ":" (profile windows), so the
				// space/item/field are the LAST three segments.
				const m = /^appdata:(.+):([^:]+):[^:]+:config$/.exec(k);
				if (!m) continue;
				const cfg = p[k] as { mode?: unknown } | undefined;
				if (!cfg || typeof cfg.mode !== "string" || cfg.mode === "manual")
					continue;
				ensureTriggers(winState(m[1]), m[2]);
			}
		} catch {
			// corrupt blob or storage failure — mounted-space ticker still runs
		}
	})();
}
