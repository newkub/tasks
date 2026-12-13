import { Text } from "nsh";
import { C, Col, Hint, Mono } from "../../../../../../../packages/app-sdk/src/shared/ui";
import type { RunRec } from "../../../infra/agents-core";

// ---------------------------------------------------------------------------
// Expanded run detail for the Activity audit — the plan's action lines
// plus the output tail captured by executeJob at run end. Records written
// before P3 detail capture carry neither field and get a placeholder.
// ---------------------------------------------------------------------------

export function RunDetail(props: { r: RunRec }) {
	const r = () => props.r;
	const hasDetail = () =>
		(r().actions?.length ?? 0) > 0 ||
		(r().logTail?.length ?? 0) > 0 ||
		(r().artifacts?.length ?? 0) > 0;
	return (
		<Col
			style={{
				marginTop: 4,
				padding: 8,
				borderRadius: 6,
				backgroundColor: C.bg,
				borderWidth: 1,
				borderColor: C.border,
				gap: 4,
			}}
		>
			{!hasDetail() ? (
				<Hint text="recorded before detail capture — rerun to populate" />
			) : (
				<>
					<Each of={r().actions ?? []} key="index">
						{(a) => (
							<Mono size={9} color={C.dim}>
								▸ {a()}
							</Mono>
						)}
					</Each>
					{(r().artifacts?.length ?? 0) > 0 ? (
						<Col style={{ gap: 1, marginTop: 2 }}>
							<Text style={{ fontSize: 10, color: C.dim }}>ARTIFACTS</Text>
							<Each of={r().artifacts ?? []} key="index">
								{(p) => (
									<Mono size={9} color={C.muted}>
										📄 {p()}
									</Mono>
								)}
							</Each>
						</Col>
					) : null}
					{(r().logTail?.length ?? 0) > 0 ? (
						<Col style={{ gap: 1, marginTop: 2 }}>
							<Text style={{ fontSize: 10, color: C.dim }}>LOG TAIL</Text>
							<Each of={r().logTail ?? []} key="index">
								{(l) => (
									<Mono size={9} color={C.muted}>
										{l()}
									</Mono>
								)}
							</Each>
						</Col>
					) : null}
				</>
			)}
		</Col>
	);
}
