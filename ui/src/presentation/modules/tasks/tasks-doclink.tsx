import { Scroll, signal, Text, View } from "nsh";
import { setSpace } from "../../../../../../../packages/app-sdk/src/infra/space";
import { selectSpaceItem, spaceItems } from "../../../../../../../packages/app-sdk/src/infra/space-items";
import {
	patchTask,
	type Task,
	type TaskCtx,
} from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";

// ---------------------------------------------------------------------------
// Task ↔ doc link — pins a content-space item (doc/page) to the task via
// `docId`. The picker lists the window's content sidebar items; "open"
// jumps to the content space with that item selected, "clear" unlinks.
// ---------------------------------------------------------------------------

export function TaskDocLink(props: { ctx: TaskCtx; t: () => Task }) {
	const { ctx, t } = props;
	const w = ctx.winId;
	const items = () => spaceItems(w, "content")().items;
	const linked = () => items().find((i) => i.id === t().docId);
	const openPicker = signal(false);
	const openDoc = () => {
		const id = t().docId;
		if (!id) return;
		setSpace(w, "content");
		selectSpaceItem(w, "content", id);
	};
	return (
		<Col gap={2} style={{ paddingLeft: 4 }}>
			<Row gap={6}>
				<Text style={{ fontSize: 10, color: C.dim, width: 52 }}>doc</Text>
				{linked() ? (
					<Text
						style={{
							flex: 1,
							minWidth: 0,
							fontSize: 11,
							color: C.primary,
							numberOfLines: 1,
						}}
					>
						{linked()?.label}
					</Text>
				) : (
					<Text style={{ flex: 1, fontSize: 10, color: C.dim }}>
						no linked doc
					</Text>
				)}
				<Btn label="open" small onPress={openDoc} />
				<Tool
					label={openPicker() ? "close" : "link…"}
					onPress={() => openPicker.set(!openPicker())}
				/>
				{t().docId ? (
					<Tool
						label="unlink"
						onPress={() => patchTask(ctx, t().id, { docId: undefined })}
					/>
				) : null}
			</Row>
			{openPicker() ? (
				<Scroll style={{ maxHeight: 140, marginLeft: 58 }}>
					<Col gap={1}>
						{items().map((i) => (
							<Row gap={6}>
								<View
									onPress={() => {
										patchTask(ctx, t().id, { docId: i.id });
										openPicker.set(false);
									}}
									style={{ paddingVertical: 3, paddingHorizontal: 4, flex: 1 }}
									hoverStyle={{ backgroundColor: C.hover }}
								>
									<Text
										style={{
											fontSize: 11,
											color: t().docId === i.id ? C.primary : C.muted,
										}}
									>
										{t().docId === i.id ? "● " : ""}
										{i.label}
									</Text>
								</View>
							</Row>
						))}
						{items().length === 0 ? (
							<Text style={{ fontSize: 10, color: C.dim, padding: 4 }}>
								No content items — create docs in the Content space first.
							</Text>
						) : null}
					</Col>
				</Scroll>
			) : null}
		</Col>
	);
}
