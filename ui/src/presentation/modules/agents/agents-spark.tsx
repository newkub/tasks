import { Text, View } from "nsh";
import { C, Col, Mono, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { type RunRec, runsOf } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Token sparkline — a mini bar chart of provider-reported tokens per
// finished run (RunRec.tokens; records written before token capture are
// skipped, so old audits just show fewer bars). Newest run = rightmost.
// ---------------------------------------------------------------------------

const BAR_W = 6;
const BAR_GAP = 2;
const MAX_BARS = 24;
const CH = 28;

/// Runs with a real token count, newest first, capped for display.
export function tokenRuns(runs: RunRec[]): { ts: number; tokens: number }[] {
	return runs
		.filter((r) => typeof r.tokens === "number" && r.tokens > 0)
		.slice(0, MAX_BARS)
		.reverse() // oldest→newest left→right
		.map((r) => ({ ts: r.ts, tokens: r.tokens ?? 0 }));
}

export function TokenSpark(props: {
	winId: string;
	space: string;
	itemId: string;
}) {
	const runs = () => runsOf(props.winId, props.space, props.itemId)();
	const bars = () => tokenRuns(runs());
	const peak = () => Math.max(1, ...bars().map((b) => b.tokens));
	const total = () => bars().reduce((a, b) => a + b.tokens, 0);
	return (
		<Col
			style={{
				backgroundColor: C.panel,
				borderRadius: 8,
				borderWidth: 1,
				borderColor: C.border,
				padding: 8,
				gap: 4,
			}}
		>
			<Row style={{ alignItems: "center" }}>
				<Text
					style={{
						fontSize: 9,
						fontWeight: "700",
						letterSpacing: 0.8,
						color: C.dim,
					}}
				>
					TOKENS · {total().toLocaleString()}
				</Text>
				<View style={{ flex: 1 }} />
				<Mono size={9} color={C.dim}>
					{bars().length} run{bars().length === 1 ? "" : "s"}
				</Mono>
			</Row>
			{bars().length === 0 ? (
				<Text style={{ fontSize: 10, color: C.dim }}>
					No token data yet — runs with ai actions report usage here.
				</Text>
			) : (
				<Row style={{ alignItems: "flex-end", gap: BAR_GAP, height: CH }}>
					<Each of={bars()} key={(b) => b.ts}>
						{(b) => (
							<View
								style={{
									width: BAR_W,
									height: Math.max(
										2,
										Math.round((b().tokens / peak()) * (CH - 4)),
									),
									borderRadius: 2,
									backgroundColor: C.primary,
								}}
							/>
						)}
					</Each>
				</Row>
			)}
		</Col>
	);
}
