import { signal, Text, View } from "nsh";
import { Checkbox } from "nsh/base";
import { C, Col, Hint, Plain, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import {
	configOf,
	type ExpectKind,
	type JobConfig,
	setConfig,
} from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Run options — the second half of the Trigger card, split out of
// agents-trigger-ui.tsx to keep both files under the 250-line cap.
// Retry+backoff, the `expect` outcome predicate, dry-run, the token
// budget cap and the allowGlobs auto-approve list — all persisted on the
// job's `config` record; agents-exec.ts + agents-util.ts consume them.
// ---------------------------------------------------------------------------

const EXPECTS: ExpectKind[] = ["none", "contains", "regex", "exit"];

const heading = () => ({
	fontSize: 10,
	fontWeight: "700" as const,
	letterSpacing: 0.8,
	color: C.dim,
});

function NumField(props: {
	value: () => string;
	onChange: (v: string) => void;
	placeholder: string;
	width?: number;
}) {
	return (
		<Plain
			width={props.width ?? 64}
			value={props.value}
			onChange={props.onChange}
			placeholder={props.placeholder}
		/>
	);
}

export function RunOptions(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const { winId: w, space: s, itemId: i } = props;
	const cfg = configOf(w, s, i);
	const patch = (p: Partial<JobConfig>) =>
		setConfig(w, s, i, { ...cfg(), ...p });
	// Text fields commit parsed numbers on change; the signal is the
	// field's own so typing "12" doesn't fight the stored value.
	const backoff = signal(String(cfg().retryBackoffSec || 5));
	const commitBackoff = (v: string) => {
		backoff.set(v);
		const n = Math.floor(Number(v));
		if (Number.isFinite(n) && n >= 0 && n <= 3600)
			patch({ retryBackoffSec: n });
	};
	const retries = signal(String(cfg().retryMax || ""));
	const commitRetries = (v: string) => {
		retries.set(v);
		const n = Math.floor(Number(v));
		if (v.trim() === "") patch({ retryMax: 0 });
		else if (Number.isFinite(n) && n >= 0 && n <= 10) patch({ retryMax: n });
	};
	const budget = signal(String(cfg().budgetTokens || ""));
	const commitBudget = (v: string) => {
		budget.set(v);
		const n = Math.floor(Number(v));
		if (v.trim() === "") patch({ budgetTokens: 0 });
		else if (Number.isFinite(n) && n >= 0 && n <= 10_000_000)
			patch({ budgetTokens: n });
	};
	return (
		<>
			<Row wrap gap={10} style={{ alignItems: "center" }}>
				<Text style={heading()}>RETRY</Text>
				<Text style={{ fontSize: 10, color: C.dim }}>×</Text>
				<NumField
					width={44}
					value={() => retries()}
					onChange={commitRetries}
					placeholder="0"
				/>
				<Text style={{ fontSize: 10, color: C.dim }}>backoff</Text>
				<NumField
					width={44}
					value={() => backoff()}
					onChange={commitBackoff}
					placeholder="5"
				/>
				<Text style={{ fontSize: 10, color: C.dim }}>s (×2 each attempt)</Text>
			</Row>
			<Row wrap gap={10} style={{ alignItems: "center" }}>
				<Text style={heading()}>EXPECT</Text>
				<Each of={EXPECTS} key={(m) => m}>
					{(m) => (
						<Tool
							label={m()}
							active={cfg().expectKind === m()}
							onPress={() => patch({ expectKind: m() })}
						/>
					)}
				</Each>
				{cfg().expectKind !== "none" ? (
					<Plain
						flex={1}
						value={() => cfg().expectValue}
						onChange={(v) => patch({ expectValue: v })}
						placeholder={
							cfg().expectKind === "contains"
								? "substring in run output"
								: cfg().expectKind === "regex"
									? "regex source — e.g. ^ok: d+"
									: "expected exit code — e.g. 0"
						}
					/>
				) : null}
			</Row>
			{cfg().expectKind !== "none" ? (
				<Hint text="Mismatch → status warn (done-with-warning), not error." />
			) : null}
			<Row wrap gap={14} style={{ alignItems: "center" }}>
				<Row style={{ gap: 6 }}>
					<Checkbox
						checked={cfg().dryRun}
						onChange={(e) => patch({ dryRun: e.checked })}
					/>
					<Text style={{ fontSize: 10, color: C.dim }}>
						dry-run — log actions without executing
					</Text>
				</Row>
			</Row>
			<Row wrap gap={10} style={{ alignItems: "center" }}>
				<Text style={heading()}>BUDGET</Text>
				<NumField
					width={72}
					value={() => budget()}
					onChange={commitBudget}
					placeholder="0 = off"
				/>
				<Text style={{ fontSize: 10, color: C.dim }}>
					tokens/run (ai actions) — warns at 80%, fails over
				</Text>
			</Row>
			<Col gap={4}>
				<Row style={{ alignItems: "center" }}>
					<Text style={heading()}>ALLOW GLOBS</Text>
					<View style={{ flex: 1 }} />
					<Hint text="auto-approve gated actions matching these globs" />
				</Row>
				<Plain
					value={() => cfg().allowGlobs}
					onChange={(v) => patch({ allowGlobs: v })}
					placeholder="scripts/*, git *, D:/downloads/*.zip — comma-separated"
				/>
			</Col>
		</>
	);
}
