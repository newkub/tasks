import { Text, View } from "nsh";
import type { BurndownDay } from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { C, Col, Mono } from "../../../../../../../packages/app-sdk/src/shared/ui";

const BAR = "█";
const WIDTH = 28;

/// Burndown — one monospace bar per recorded day showing remaining
/// (total − done) work; newest days at the bottom.
export function Burndown(props: { days: () => BurndownDay[] }) {
	const days = () => props.days().slice(-14);
	const max = () =>
		Math.max(1, ...days().map((d) => Math.max(0, d.total - d.done)));
	return (
		<Col
			gap={2}
			style={{
				marginHorizontal: 12,
				marginBottom: 8,
				padding: 10,
				backgroundColor: C.panel,
				borderRadius: 8,
			}}
		>
			<Text style={{ fontSize: 10, color: C.dim }}>
				BURNDOWN — remaining per day
			</Text>
			{days().length === 0 ? (
				<Text style={{ fontSize: 11, color: C.dim }}>
					No data yet — recorded once per day while the list is open.
				</Text>
			) : null}
			{days().map((d) => {
				const rem = Math.max(0, d.total - d.done);
				const n = Math.round((rem / max()) * WIDTH);
				return (
					<View style={{ flexDirection: "row", gap: 6 }}>
						<Mono size={10} color={C.dim} width={38}>
							{d.date.slice(5)}
						</Mono>
						<Mono size={10} color={rem > 0 ? C.primary : C.ok}>
							{BAR.repeat(n)}
						</Mono>
						<Mono size={10} color={C.muted}>
							{rem} left · {d.done}/{d.total}
						</Mono>
					</View>
				);
			})}
		</Col>
	);
}
