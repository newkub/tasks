import { effect, Scroll, signal, Text, View } from "nsh";
import { type FsEntry, fsHome, fsList } from "../../../../../../../packages/app-sdk/src/infra/fs";
import { Modal } from "../../../../../../../packages/app-sdk/src/shared/modal";
import type { TaskCtx } from "../../../../../../../packages/app-sdk/src/domain/tasks-types";
import { Btn, C, Col, Mono, Row, Tool } from "../../../../../../../packages/app-sdk/src/shared/ui";
import { winState } from "../../../../../../../packages/app-sdk/src/infra/win";

// ---------------------------------------------------------------------------
// Attach picker — single-file fs.list browser for tasks-attach.tsx.
// Descend directories with fs.list; clicking a file attaches it and closes.
// ---------------------------------------------------------------------------

const kb = (n?: number) => (n === undefined ? "" : `${Math.ceil(n / 1024)}k`);

export function AttachPicker(props: {
	ctx: TaskCtx;
	onPick: (path: string, name: string, size?: number) => void;
	onClose: () => void;
}) {
	const { ctx } = props;
	const path = signal("");
	const entries = signal<FsEntry[]>([]);
	const busy = signal(true);
	const load = async (p: string) => {
		busy.set(true);
		try {
			const r = await fsList(winState(ctx.winId), p);
			path.set(p);
			entries.set(
				[...(r.entries ?? [])].sort((a, b) =>
					a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1,
				),
			);
		} catch {
			entries.set([]);
		} finally {
			busy.set(false);
		}
	};
	// Boot into the home dir once — reads no signals, never re-fires.
	effect(() => {
		void (async () => {
			try {
				const home = await fsHome(winState(ctx.winId));
				await load(home.home || home.downloads || "");
			} catch {
				busy.set(false);
			}
		})();
	});
	const parent = () => {
		const p = path();
		const i = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
		return i > 0 ? p.slice(0, i) : p;
	};
	return (
		<Modal onClose={props.onClose}>
			<Col
				style={{
					width: 380,
					height: 320,
					backgroundColor: C.panel,
					borderRadius: 14,
					borderWidth: 1,
					borderColor: C.border,
					overflow: "hidden",
				}}
			>
				<Row
					style={{
						padding: 10,
						gap: 6,
						borderBottomWidth: 1,
						borderBottomColor: C.border,
					}}
				>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Mono size={9} color={C.dim}>
							{path() || "…"}
						</Mono>
					</View>
					<Tool label="↑" onPress={() => void load(parent())} />
					<Btn label="Close" small onPress={props.onClose} />
				</Row>
				<Scroll style={{ flex: 1, minHeight: 0 }}>
					<Col style={{ padding: 6, gap: 1 }}>
						<Each of={entries()} key={(e) => e.path}>
							{(e) => (
								<View
									onPress={() =>
										e().dir
											? void load(e().path)
											: props.onPick(e().path, e().name, e().size)
									}
									hoverStyle={{ backgroundColor: C.elevated }}
									style={{
										flexDirection: "row",
										alignItems: "center",
										paddingHorizontal: 8,
										paddingVertical: 4,
										borderRadius: 5,
									}}
								>
									<Text
										style={{
											flex: 1,
											fontSize: 10,
											color: e().dir ? C.fg : C.muted,
											numberOfLines: 1,
										}}
									>
										{e().dir ? "» " : "📎 "}
										{e().name}
									</Text>
									<Mono size={8} color={C.dim}>
										{e().dir ? "" : kb(e().size)}
									</Mono>
								</View>
							)}
						</Each>
						{busy() ? (
							<Mono size={9} color={C.dim}>
								loading…
							</Mono>
						) : null}
						{!busy() && entries().length === 0 ? (
							<Mono size={9} color={C.dim}>
								{"  (this folder is empty)"}
							</Mono>
						) : null}
					</Col>
				</Scroll>
			</Col>
		</Modal>
	);
}
