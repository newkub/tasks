import { Scroll } from "nsh";
import { ActivityPanel } from "./agents-activity";
import { JobControls } from "./agents-controls";
import { DataPanel } from "./agents-io";
import { JobLog } from "./agents-log";
import { MemoryPanel } from "./agents-memory";
import { MetaPanel } from "./agents-meta";
import { JobArtifacts, JobDiff } from "./agents-output";
import { PlanEditor } from "./agents-plan";
import { AgentsQueue } from "./agents-queue";
import { SkillsPanel } from "./agents-skills";
import { TokenSpark } from "./agents-spark";
import { TemplatesRow } from "./agents-templates";
import { TriggerPanel } from "./agents-trigger-ui";
import type { JobState } from "../../../domain/agents-types";
import { VersionsPanel } from "./agents-versions";

// The "run" tab's scroll body — every ops panel for the selected job in
// one column. Split from agents-detail.tsx to keep both files under the
// 250-line cap; order here is the reading order (queue → controls →
// config → output → audit log last).

export function AgentPanels(props: {
	winId: string;
	space: string;
	itemId: string;
	job: () => JobState;
}) {
	const { winId: w, space: s, itemId: i } = props;
	return (
		<Scroll style={{ flex: 1, minHeight: 0, paddingHorizontal: 12, gap: 10 }}>
			<AgentsQueue winId={w} space={s} currentId={i} />
			<JobControls winId={w} space={s} itemId={i} />
			<TemplatesRow winId={w} space={s} itemId={i} />
			<TriggerPanel winId={w} space={s} itemId={i} />
			<MetaPanel winId={w} space={s} itemId={i} />
			<PlanEditor winId={w} space={s} itemId={i} />
			<VersionsPanel winId={w} space={s} itemId={i} />
			<SkillsPanel winId={w} space={s} itemId={i} />
			<MemoryPanel winId={w} space={s} itemId={i} />
			<TokenSpark winId={w} space={s} itemId={i} />
			<JobDiff winId={w} space={s} itemId={i} />
			<JobArtifacts winId={w} space={s} itemId={i} />
			<DataPanel winId={w} space={s} itemId={i} />
			<ActivityPanel winId={w} space={s} itemId={i} />
			<JobLog job={props.job} />
		</Scroll>
	);
}
