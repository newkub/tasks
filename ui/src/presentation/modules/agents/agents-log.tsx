import { Clipboard, Text } from "nsh";
import { notifyInfo } from "../../../../../../../packages/app-sdk/src/infra/notify";
import { Btn, C, Col, Mono, Row } from "../../../../../../../packages/app-sdk/src/shared/ui";
import type { JobState } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Run log card — the job's live output lines (JobState.log, capped at 80
// by the executor). Extracted from agents-detail.tsx for the line cap.
// The header's Copy button exports the whole log to the clipboard (the
// audit CSV in DataPanel covers the persisted runs record).
// ---------------------------------------------------------------------------

export function JobLog(props: { job: () => JobState }) {
	const copy = async () => {
		const text = props.job().log.join("\n");
		if (!text) return;
		await Clipboard.writeText(text);
		notifyInfo("Log copied", `${props.job().log.length} lines`);
	};
	return (
		<Col
			style={{
				backgroundColor: C.panel,
				borderRadius: 8,
				borderWidth: 1,
				borderColor: C.border,
				padding: 10,
				gap: 3,
			}}
		>
			<Row style={{ alignItems: "center" }}>
				<Text
					style={{
						flex: 1,
						fontSize: 9,
						fontWeight: "700",
						letterSpacing: 0.8,
						color: C.dim,
					}}
				>
					LOG · {props.job().log.length}
				</Text>
				{props.job().log.length > 0 ? (
					<Btn label="Copy log" small onPress={() => void copy()} />
				) : null}
			</Row>
			<Each of={props.job().log} key="index">
				{(line) => (
					<Mono size={10} color={C.muted}>
						{line()}
					</Mono>
				)}
			</Each>
			{props.job().log.length === 0 ? (
				<Text style={{ fontSize: 11, color: C.dim }}>
					Grant a permission, add actions, then press Run — the log streams here
					live.
				</Text>
			) : null}
		</Col>
	);
}
