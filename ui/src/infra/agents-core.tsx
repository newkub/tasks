import { signal } from "nsh";
import { appData, setAppData } from "../../../../../packages/app-sdk/src/infra/app-data";
import {
	CONFIG_DEFAULT,
	type JobConfig,
	type JobMeta,
	type JobPlan,
	type JobState,
	type JobTemplate,
	MEM_DEFAULT,
	type Perms,
	PLAN_DEFAULT,
	RUNS_DEFAULT,
	type RunRec,
	type SkillPack,
} from "../domain/agents-types";

// Shared state + helpers for the Agents space. Job/meta/config/template/
// memory/runs/skills records live in the prefs blob via `appData`; the
// running-id set is a module signal so the parallel cap holds across
// every job tab in the window. Record types + defaults live in
// agents-types.ts (re-exported here so existing imports keep working).

export * from "../domain/agents-types";

const RUNS_CAP = 100;

export const planOf = (w: string, s: string, i: string) =>
	appData<JobPlan>(w, s, i, "plan", PLAN_DEFAULT);
export const setPlan = (w: string, s: string, i: string, v: JobPlan) =>
	setAppData(w, s, i, "plan", v);
export const configOf = (w: string, s: string, i: string) =>
	appData<JobConfig>(w, s, i, "config", CONFIG_DEFAULT);
export const setConfig = (w: string, s: string, i: string, v: JobConfig) =>
	setAppData(w, s, i, "config", v);
export const memoryOf = (w: string, s: string, i: string) =>
	appData<Record<string, string>>(w, s, i, "memory", MEM_DEFAULT);
export const setMemory = (
	w: string,
	s: string,
	i: string,
	v: Record<string, string>,
) => setAppData(w, s, i, "memory", v);
export const runsOf = (w: string, s: string, i: string) =>
	appData<RunRec[]>(w, s, i, "runs", RUNS_DEFAULT);
/// Append-only audit — newest first, capped at RUNS_CAP.
export function appendRun(w: string, s: string, i: string, r: RunRec) {
	const next = [r, ...runsOf(w, s, i)()].slice(0, RUNS_CAP);
	setAppData(w, s, i, "runs", next);
}
/// Replace the audit list — the Activity panel's Clear button.
export const setRuns = (w: string, s: string, i: string, v: RunRec[]) =>
	setAppData(w, s, i, "runs", v);
/// Skills are space-wide presets on the reserved "_tpl" item id.
export const skillsOf = (w: string, s: string) =>
	appData<SkillPack[]>(w, s, "_tpl", "skills", []);
export const setSkills = (w: string, s: string, v: SkillPack[]) =>
	setAppData(w, s, "_tpl", "skills", v);

export const PERM_DEFS: { key: keyof Perms; label: string; hint: string }[] = [
	{ key: "fs", label: "filesystem", hint: "read/write workspace files" },
	{ key: "net", label: "network", hint: "call remote endpoints" },
	{ key: "shell", label: "shell", hint: "spawn local commands" },
];

export const stamp = () => new Date().toTimeString().slice(0, 8);

export const uid = () =>
	`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

const JOB_DEFAULT: JobState = {
	status: "idle",
	step: 0,
	log: [],
	artifacts: [],
};
const META_DEFAULT: JobMeta = {
	perms: { fs: false, net: false, shell: false },
	interval: 30,
	autoRun: false,
	folder: "",
	persona: "",
	avatar: "",
	prio: 0,
};

export const jobOf = (w: string, s: string, i: string) =>
	appData<JobState>(w, s, i, "job", JOB_DEFAULT);
export const setJob = (w: string, s: string, i: string, v: JobState) =>
	setAppData(w, s, i, "job", v);
export const metaOf = (w: string, s: string, i: string) =>
	appData<JobMeta>(w, s, i, "meta", META_DEFAULT);
export const setMeta = (w: string, s: string, i: string, v: JobMeta) =>
	setAppData(w, s, i, "meta", v);

// Templates are space-wide, stored on the reserved "_tpl" item id.
export const templatesOf = (w: string, s: string) =>
	appData<JobTemplate[]>(w, s, "_tpl", "templates", []);
export const setTemplates = (w: string, s: string, v: JobTemplate[]) =>
	setAppData(w, s, "_tpl", "templates", v);

// --- parallel cap (module-level, shared by every AgentsApp instance) -----

export const MAX_PARALLEL = 2;
/// Effective parallel cap for one job — `meta.maxParallel` overrides the
/// global MAX_PARALLEL when >0 (per-plan concurrency).
export const parallelCap = (m: { maxParallel?: number }) =>
	(m.maxParallel ?? 0) > 0 ? (m.maxParallel as number) : MAX_PARALLEL;
const runningIds = signal<string[]>([]);
export const runningCount = () => runningIds().length;
export const jobKey = (w: string, s: string, i: string) => `${w}:${s}:${i}`;
export function trackJob(key: string) {
	if (!runningIds().includes(key)) runningIds.set([...runningIds(), key]);
}
export function untrackJob(key: string) {
	runningIds.set(runningIds().filter((k) => k !== key));
}

// Token display — the provider's real usage count once a run has
// finished (`j.tokens`), else a rough live estimate for in-flight jobs.
export const estTokens = (j: JobState) =>
	j.tokens ?? Math.max(1, j.step) * Math.max(1, j.log.length) * 42;
