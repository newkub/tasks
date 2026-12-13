import type { JobConfig } from "../infra/agents-core";

// ---------------------------------------------------------------------------
// Outcome predicate — evaluates a job's `expect` rule after a run:
// `contains`/`regex` test the captured run output, `exit` compares the
// last shell action's exit code. A failed predicate downgrades the run
// to `warn` (done-with-warning) instead of `error`.
// ---------------------------------------------------------------------------

export interface Verdict {
	ok: boolean;
	text: string;
}

/// `none`/empty value always passes; invalid regex is a warn, not a crash.
export function verdictOf(
	cfg: JobConfig,
	out: string,
	exits: number[],
): Verdict {
	const v = cfg.expectValue.trim();
	switch (cfg.expectKind) {
		case "contains":
			if (!v) return { ok: true, text: "no expect rule" };
			return {
				ok: out.includes(v),
				text: `output ${out.includes(v) ? "contains" : "missing"} "${v}"`,
			};
		case "regex": {
			if (!v) return { ok: true, text: "no expect rule" };
			try {
				const re = new RegExp(v);
				const ok = re.test(out);
				return { ok, text: `regex /${v}/ ${ok ? "matched" : "did not match"}` };
			} catch {
				return { ok: false, text: `invalid regex /${v}/` };
			}
		}
		case "exit": {
			const want = Number(v);
			const got = exits[exits.length - 1];
			if (!v || !Number.isInteger(want) || got === undefined)
				return {
					ok: false,
					text: "exit expect needs a code and a shell action",
				};
			return { ok: got === want, text: `exit ${got} (expected ${want})` };
		}
		default:
			return { ok: true, text: "" };
	}
}
