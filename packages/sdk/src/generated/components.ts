// Generated from the component catalog by scripts/sdk-types.mts. Do not edit.
// Refresh with `pnpm snapshot:sdk-types`.
import type { ComponentFactory, ContainerFactory } from '../element.js';

export interface AccessReviewProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The access grants in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "access"?: null | number | string | undefined; readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "expires"?: null | number | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AccordionProps {
  /** The sections to offer, in the order they should be read. ids must be unique. */
  readonly items: readonly ({ readonly "detail"?: string | undefined; readonly "heading": string; readonly "id": string })[];
  /** The ids of the sections currently open. Ids naming no section are ignored; when multiple is false only the first is used. */
  readonly open: readonly (string)[];
  /** Let more than one section stand open at once. Defaults to one at a time. */
  readonly multiple?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the sections can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ActionCardProps {
  /** Where the action has got to: offered, working, succeeded, failed, or declined. */
  readonly phase: "declined" | "failed" | "offered" | "succeeded" | "working";
  /** One plain-language line naming what this action will do or did. */
  readonly summary: string;
  /** A plain-language status line, in a person's words. Overrides the phase's built-in status copy. */
  readonly statusCopy?: string | undefined;
  /** Accent override for the card edge: neutral, caution, or destructive. Omit to derive from the phase. */
  readonly tone?: "caution" | "destructive" | "neutral" | undefined;
  /** Which designed state to render. Use "ready" once the action itself can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ActivityLineProps {
  /** What is being done, in a person's words, e.g. "Reading your intake folder". Maximum 240 characters. */
  readonly activity: string;
  /** Where the work has got to: working, succeeded, or failed. */
  readonly phase: "failed" | "succeeded" | "working";
  /** A short qualifier after the activity, e.g. "12 files" or the account name. Maximum 120 characters. */
  readonly detail?: string | undefined;
  /** Which designed state to render. Use "ready" once the activity can be named. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AgentFormProps {
  /** Concise name of the task, used as the form landmark label. */
  readonly label: string;
  /** Instructions shown before the projected fields. */
  readonly description?: string | undefined;
  /** Host-produced validation messages. Any message blocks submit until the host removes it. */
  readonly validationErrors?: readonly (string)[] | undefined;
  /** Whether the host is processing a prior submit request. Disables repeated submission. */
  readonly submitting?: boolean | undefined;
  /** Label for the submit control. Defaults to "Submit". */
  readonly submitLabel?: string | undefined;
  /** Label for the cancel control. Defaults to "Cancel". */
  readonly cancelLabel?: string | undefined;
  /** Whether to offer the host-controlled cancel path. */
  readonly showCancel?: boolean | undefined;
  /** Which designed state to render. Loading, streaming, and offline retain the known form. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AnchoredCommentsProps {
  /** Name of the text, such as "Visitor policy, second draft". */
  readonly label: string;
  /** Plain characters, never Markdown or HTML. A blank line starts a paragraph. */
  readonly text: string;
  /** The threads, in any order. */
  readonly threads?: readonly ({ readonly "anchor": { readonly "prefix"?: string | undefined; readonly "quote": string; readonly "start"?: number | undefined; readonly "suffix"?: string | undefined }; readonly "id": string; readonly "notes": readonly ({ readonly "author": string; readonly "body": string; readonly "id": string; readonly "timeLabel"?: string | undefined })[]; readonly "resolved"?: boolean | undefined })[] | undefined;
  /** The answer to the last NoteRequested. */
  readonly save?: undefined | { readonly "message"?: string | undefined; readonly "requestId": string; readonly "status": "refused" | "saved" | "saving" };
  /** Set true to show the notes only. */
  readonly readOnly?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AnswerCardProps {
  /** The reply's display head, shown above the body. */
  readonly lead?: string | undefined;
  /** The reply's plain text, rendered as inert text with newlines preserved. Required even when "body" is filled -- it is what decides the empty state. */
  readonly text: string;
  /** Gives this answer the full card measure. A host CSS hook only. */
  readonly wide?: boolean | undefined;
  /** What this answer actually read, in citation order. An empty array is a real, common answer. */
  readonly sources: readonly ({ readonly "id": string; readonly "title": string; readonly "url"?: string | undefined })[];
  /** The measured reason nothing was read, shown inside the zero-sources disclosure. Omit for this catalog's own honest default line. */
  readonly groundingNote?: string | undefined;
  /** Whether the rating control is offered at all. Defaults to hidden. */
  readonly feedback?: "hidden" | "offered" | undefined;
  /** Host-owned rating. This element never assigns it, only reports a press. Defaults to unrated. */
  readonly rating?: "down" | "unrated" | "up" | undefined;
  /** Disables the rating buttons while a feedback write is in flight. */
  readonly feedbackBusy?: boolean | undefined;
  /** Status line under the rating row, e.g. "Feedback saved." or a failure to try again. */
  readonly feedbackStatus?: string | undefined;
  /** Opaque host answer identity required to enable correction. Never a provider credential or raw Graph ID. */
  readonly answerId?: string | undefined;
  /** Offer a separate correction flow only when the host supports it. Defaults to hidden; independent of rating. */
  readonly correction?: "hidden" | "offered" | undefined;
  /** Optional opaque host-validated claim or selection identity; omit to correct the whole answer. */
  readonly correctionTargetId?: string | undefined;
  /** Visible selected claim or selection description. Required when correctionTargetId is set. */
  readonly correctionTargetLabel?: string | undefined;
  /** Disable correction while the host is handling the request. */
  readonly correctionBusy?: boolean | undefined;
  /** Host acknowledgment or error. A request alone does not mean the answer or preferences were changed. */
  readonly correctionStatus?: string | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AppHostProps {
  /** The ui:// identity of the app being framed. Shown to the person and recorded in every audit event. */
  readonly resourceUri: string;
  /** The app display name as its publisher declared it, also used as the frame title. */
  readonly appName: string;
  /** Where the app came from, in words a person can judge: a publisher, a server, or a workspace. */
  readonly appSource?: string | undefined;
  /** How to render the app: sandboxed-iframe runs it in isolation, structured shows the summary and never runs it. */
  readonly mode?: "sandboxed-iframe" | "structured" | undefined;
  /** The sandbox policy. Only strict exists: the app gets scripts and nothing else. */
  readonly sandbox?: "strict" | undefined;
  /** Capability ids this workspace has granted. Anything absent from this list is denied. */
  readonly allowedCapabilities?: readonly ("commit-edits-on-grant" | "invoke-host-tool" | "open-external-link" | "post-notification-on-grant" | "propose-edits" | "read-selected-files" | "read-workspace-state" | "start-download" | "write-clipboard-on-grant")[] | undefined;
  /** Capability ids the app declares it will ask for, so the access summary is honest before it runs. */
  readonly requestedCapabilities?: readonly ("commit-edits-on-grant" | "invoke-host-tool" | "open-external-link" | "post-notification-on-grant" | "propose-edits" | "read-selected-files" | "read-workspace-state" | "start-download" | "write-clipboard-on-grant")[] | undefined;
  /** Plain wording per capability id for the access summary, e.g. "Read your messages". Words only: every declared capability still shows with its in-use or blocked mark; unknown ids and blank labels are ignored. */
  readonly capabilityLabels?: Readonly<Record<string, string>> | undefined;
  /** Which designed surface state to render. A capability the app was refused is not a state of its own: it renders as error. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AppointmentBoardProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ApprovalCardProps {
  /** Plain-language name of the operation awaiting consent. */
  readonly title: string;
  /** What the proposed operation will do and why approval is requested. */
  readonly description: string;
  /** Host-assessed risk level: low, moderate, high, or critical. */
  readonly risk: "critical" | "high" | "low" | "moderate";
  /** Concrete plain-language effects expected if the operation proceeds. */
  readonly effects: readonly (string)[];
  /** Host-controlled outcome: pending, approved, or denied. */
  readonly decision: "approved" | "denied" | "pending";
  /** Stable identity of this checkpoint, carried on every event so a host can de-duplicate. */
  readonly checkpointId?: string | undefined;
  /** How reversible the operation is: irreversible blocks inline, medium queues for asynchronous review, reversible reports an already-applied action that can be undone. Defaults to irreversible. */
  readonly riskTier?: "irreversible" | "medium" | "reversible" | undefined;
  /** Whether the host reviews every checkpoint (always-review, the default) or only escalated ones (exception-only, where the risk tier chooses the posture). */
  readonly hitlMode?: "always-review" | "exception-only" | undefined;
  /** Why this checkpoint was escalated. Any non-empty reason forces a blocking review. */
  readonly reviewReason?: string | undefined;
  /** Whether the proposal is shown as a locked summary or an editable draft. Defaults to locked. */
  readonly editing?: "editable" | "locked" | undefined;
  /** Condensed reason the operation is proposed, shown inside the evidence pack disclosure. */
  readonly rationale?: string | undefined;
  /** Named facts that make the proposal legible in seconds without opening the raw artifact. */
  readonly evidence?: readonly ({ readonly "label": string; readonly "value": string })[] | undefined;
  /** What happened after the decision: idle, executing, succeeded, failed, or retried. Separate from the decision, so an approved-then-failed operation stays legible. Defaults to idle. */
  readonly execution?: "executing" | "failed" | "idle" | "retried" | "succeeded" | undefined;
  /** Whether the checkpoint waits here (inline, the default) or control returned to the host. */
  readonly handoff?: "inline" | "returned" | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ApprovalMatrixProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ArtifactPreviewProps {
  /** Optional artifact and revision identity. The host must validate authorization and reject stale edits. */
  readonly artifactContext?: undefined | { readonly "artifactId": string; readonly "baseVersion": string; readonly "selectionId"?: string | undefined };
  /** Plain-text artifact title and accessible name. */
  readonly title: string;
  /** Optional plain-text explanation of the artifact. */
  readonly description?: string | undefined;
  /** Plain-text file or artifact type, such as PDF or Spreadsheet. */
  readonly artifactType: string;
  /** Optional host-formatted plain-text size, such as 2.4 MB. */
  readonly sizeLabel?: string | undefined;
  /** Artifact lifecycle status: draft, generating, ready, or failed. */
  readonly status: "draft" | "failed" | "generating" | "ready";
  /** Whether to offer a host-handled download request. */
  readonly downloadable?: boolean | undefined;
  /** Which designed surface state to render. Known metadata remains visible while streaming or offline. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
  /** Whether this surface offers a control that asks the host for a full canvas. The control only reports the request — the host decides whether to honour it. Defaults to false. */
  readonly expandable?: boolean | undefined;
  /** How much room this surface has been given: "inline" for the normal flow, "fullscreen" when the host has placed it on a canvas of its own, where it renders wider and shows more at once. The host owns this value. Setting it does not open anything; it describes the room the surface is already in. Defaults to "inline". */
  readonly displayMode?: "fullscreen" | "inline" | undefined;
}

export interface AspectRatioProps {
  /** Reserved proportion: "square" (1:1), "portrait" (3:4), "landscape" (4:3), "wide" (16:9, the default) or "cinema" (21:9). */
  readonly ratio?: "cinema" | "landscape" | "portrait" | "square" | "wide" | undefined;
  /** How slotted images, video and other replaced content use the frame: "cover" (the default), "contain" or "fill". */
  readonly fit?: "contain" | "cover" | "fill" | undefined;
  /** Accessible region name for meaningful framed content, for example "Generated site preview". Blank or omitted keeps the purely visual frame out of landmark navigation. */
  readonly label?: string | undefined;
  /** Which designed state to render. Use "ready" to show the projected content. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AttachmentChipProps {
  /** Opaque host-owned identifier for this attachment. Never a displayed index. */
  readonly itemKey: string;
  /** The file's display name. */
  readonly name: string;
  /** The file's kind, for the fallback glyph and description. "unknown" when the host has not determined it — a real value, not an omission. */
  readonly kind: "archive" | "document" | "image" | "markup" | "media" | "presentation" | "spreadsheet" | "text" | "unknown";
  /** The file's size in bytes, or null when the host has not measured it yet. null and 0 render different copy. */
  readonly sizeBytes: null | number;
  /** What became of this file, in the host's words. Empty while it is simply queued. */
  readonly statusText?: string | undefined;
  /** Whether this chip describes a refusal. Styling only; the words are the host's. */
  readonly failed?: boolean | undefined;
  /** Whether the file's upload or store is in flight. */
  readonly busy?: boolean | undefined;
  /** Whether this file is still the customer's to withdraw. False once an upload is in flight or the file is already stored. */
  readonly removable?: boolean | undefined;
  /** Words on the recovery control, or empty for none. */
  readonly recoveryLabel?: string | undefined;
  /** Whether the recovery request is already running for this chip. */
  readonly recoveryBusy?: boolean | undefined;
  /** Words on the second-copy control, or empty for none. */
  readonly copyLabel?: string | undefined;
  /** Whether the store-copy request is already running for this chip. */
  readonly copyBusy?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AttentionListProps {
  /** Heading of the list. Defaults to "Needs attention". */
  readonly label?: string | undefined;
  /** Where the heading sits in the page outline. Defaults to h2. */
  readonly headingLevel?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | undefined;
  /** The conditions, most important first. Ids must be unique. An empty list draws nothing. */
  readonly items: readonly ({ readonly "actionLabel"?: string | undefined; readonly "hideable"?: boolean | undefined; readonly "id": string; readonly "nextStep": string; readonly "pending"?: boolean | undefined; readonly "title": string })[];
  /** How many items show before the rest fold away. Defaults to 2. */
  readonly visibleCount?: number | undefined;
  /** Which designed state to render. Use empty only where saying "nothing needs you" is useful. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AudioPlaybackProps {
  /** Heading for the recording and its playback controls. */
  readonly label: string;
  /** Duration of the recording in seconds. A zero duration has no playable audio. */
  readonly durationSeconds: number;
  /** Current acknowledged position in seconds, at most the total duration. */
  readonly positionSeconds?: number | undefined;
  /** Whether the host is actually playing audio. */
  readonly playing?: boolean | undefined;
  /** Whether the host has suspended playback and seek requests. */
  readonly disabled?: boolean | undefined;
  /** Optional transcript cues, sorted by start time. */
  readonly cues?: readonly ({ readonly "startSeconds": number; readonly "text": string })[] | undefined;
  /** Availability of the recording. */
  readonly state?: "empty" | "error" | "loading" | "offline" | "ready" | "streaming" | undefined;
}

export interface AutomationRunProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The run steps in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "output"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AvailabilityPickerProps {
  /** Complete host-calculated meeting context and proposed times. */
  readonly proposal: { readonly "attendeeSummary"?: string | undefined; readonly "durationMinutes": number; readonly "durationOptions": readonly (number)[]; readonly "selectedSlotId"?: string | undefined; readonly "slots": readonly ({ readonly "end": string; readonly "id": string; readonly "start": string; readonly "status": "busy" | "conflict" | "free" | "tentative"; readonly "statusDetail"?: string | undefined })[]; readonly "timeZone": string; readonly "title": string };
  /** Make duration and time controls inert while the host handles a request or after confirmation. */
  readonly disabled?: boolean | undefined;
  /** The host-provided surface state. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface AvatarProps {
  /** Who this mark stands for, e.g. "Markus Ahling". It is read as the accessible name and reduced to the initials shown when there is no picture. */
  readonly name: string;
  /** A same-origin relative or credential-free HTTPS location for the person's picture. Remote HTTPS locations require synchronous host approval; omit it when there is none. Initials appear when the location is rejected or the picture fails to load. */
  readonly imageUrl?: string | undefined;
  /** How large the mark is: "sm", "md" or "lg". Defaults to "md". */
  readonly size?: "lg" | "md" | "sm" | undefined;
  /** Whether the mark is round or square-cornered. Defaults to "circle". */
  readonly shape?: "circle" | "square" | undefined;
  /** Which designed state to render. Use "ready" once the person is known. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface BadgeProps {
  /** The word or short phrase this badge carries, e.g. "Overdue". It is the signal. */
  readonly label: string;
  /** Which colour role reinforces the label. It must never be the only difference between two badges. Defaults to "neutral". */
  readonly tone?: "danger" | "info" | "neutral" | "success" | "warning" | undefined;
  /** How much weight the badge carries: "solid", "subtle" or "outline". Defaults to "subtle". */
  readonly variant?: "outline" | "solid" | "subtle" | undefined;
  /** Which designed state to render. Use "ready" once the label can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface BannerProps {
  /** What this banner says, in a person's words, e.g. "A new version is ready to install." */
  readonly message: string;
  /** Why the message is on screen: "info", "success", "warning" or "danger". Warning and danger interrupt a screen reader; the other two wait their turn. Defaults to "info". */
  readonly tone?: "danger" | "info" | "success" | "warning" | undefined;
  /** The words on the one control that acts on this message, e.g. "Restart to finish". Omit it when there is nothing to do. */
  readonly actionLabel?: string | undefined;
  /** Whether a person may put this message away. Leave it false for something they still have to deal with. Defaults to false. */
  readonly dismissible?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the message can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface BoxProps {
  /** Room between the edge and the contents, as a step on the space scale: "1" (4px) through "6" (32px), or "none". Defaults to "4" (16px). */
  readonly pad?: "1" | "2" | "3" | "4" | "5" | "6" | "none" | undefined;
  /** Which surface role this area paints: "none" (transparent, the default), "base" to match the page, "raised" for a panel that lifts off it, "soft" for a quiet tint, "strong" for the firmest. Always a role, never a colour. */
  readonly surface?: "base" | "none" | "raised" | "soft" | "strong" | undefined;
  /** How rounded the corners are: "none", "sm", "md" or "lg". Defaults to "md". */
  readonly radius?: "lg" | "md" | "none" | "sm" | undefined;
  /** Whether a hairline is drawn around the area. Defaults to false. Use it instead of a raised surface where the page is already busy. */
  readonly bordered?: boolean | undefined;
  /** Which designed state to render. Use "ready" to show the contents. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface BreadcrumbProps {
  /** The trail, from the outermost place down to where the person is now. The last entry is the current place. */
  readonly items: readonly ({ readonly "href"?: string | undefined; readonly "id": string; readonly "label": string })[];
  /** Which designed state to render. Use "ready" once the trail can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface BudgetVarianceProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The budget lines in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "actual"?: null | number | string | undefined; readonly "budget"?: null | number | string | undefined; readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly "variance"?: null | number | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ButtonProps {
  /** The words on the button, naming the action it starts, e.g. "Save". */
  readonly label: string;
  /** An optional explicit accessible name for the inner native button. The visible label remains required. */
  readonly accessibleLabel?: string | undefined;
  /** Whether controlled rich icon content appears before ("start") or after ("end") the visible label. Defaults to "start". */
  readonly iconPlacement?: "end" | "start" | undefined;
  /** Controlled toggle state announced by the inner native button. Null or omission means this is not a toggle. */
  readonly pressed?: boolean | null | undefined;
  /** Controlled disclosure state announced by the inner native button. Null or omission means it does not disclose content. */
  readonly expanded?: boolean | null | undefined;
  /** Space-separated element IDs for content this button expands or collapses. */
  readonly controls?: string | undefined;
  /** Whether activation leaves the native host for the person's browser. Adds a spoken disclosure without changing the action name. */
  readonly opensInBrowser?: boolean | undefined;
  /** How much emphasis this control carries: "solid" for the one primary action on a surface, "outline" for a secondary one, "ghost" for a tertiary one in dense chrome. Defaults to "solid". */
  readonly variant?: "ghost" | "outline" | "solid" | undefined;
  /** How large the control is: "sm", "md" or "lg". Defaults to "md". */
  readonly size?: "lg" | "md" | "sm" | undefined;
  /** Whether the control fills the inline axis of what contains it. The control draws at its content size by default; set this for the full-width case a mobile action bar wants. Defaults to false. */
  readonly block?: boolean | undefined;
  /** Which colour role the control speaks in. Use "danger" for an action that destroys something or cannot be undone. Defaults to "neutral". */
  readonly tone?: "danger" | "neutral" | "primary" | "success" | "warning" | undefined;
  /** Whether the control cannot be used at all. Defaults to false. */
  readonly disabled?: boolean | undefined;
  /** Whether the action this control started is still running. The label stays visible and the control stays focusable; further presses are ignored. Defaults to false. */
  readonly busy?: boolean | undefined;
  /** Native form behavior: "button" only reports activation; "submit" also submits the nearest form. Defaults to "button". */
  readonly type?: "button" | "submit" | undefined;
  /** Which designed state to render. Use "ready" once the control can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CalendarProps {
  /** Accessible name of the calendar, e.g. "Start date". */
  readonly label: string;
  /** The selected day as YYYY-MM-DD, or an empty string for none. Set it after you accept a date-select request. */
  readonly value?: string | undefined;
  /** The month shown, as YYYY-MM (a YYYY-MM-DD day in it is accepted). Set it after a month-change request. Omit to show the month of value, else of today. */
  readonly month?: string | undefined;
  /** The current day for this person as YYYY-MM-DD. It is outlined and named "Today". Omit and no day is marked. */
  readonly today?: string | undefined;
  /** Earliest day that can be chosen, as YYYY-MM-DD. Earlier days are disabled and earlier months cannot be opened. */
  readonly min?: string | undefined;
  /** Latest day that can be chosen, as YYYY-MM-DD. It must not be before min. */
  readonly max?: string | undefined;
  /** Days inside the range that cannot be chosen, each with an optional short reason. */
  readonly unavailableDates?: readonly ({ readonly "date": string; readonly "reason"?: string | undefined })[] | undefined;
  /** Days to draw a dot on, each with a short label such as "2 meetings". A marked day can still be chosen. */
  readonly markedDates?: readonly ({ readonly "date": string; readonly "label": string })[] | undefined;
  /** First column of the week: 0 is Sunday, 1 is Monday, up to 6. Omit to follow the locale. */
  readonly weekStartsOn?: number | undefined;
  /** Heading tag for the month and year, "h1" to "h6". It sets the outline only. Defaults to "h2". */
  readonly headingLevel?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | undefined;
  /** Make the days and the month buttons inert while the host handles a request. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Loading and streaming keep the month box; offline keeps the month visible but inert. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CalloutProps {
  /** Why the note is on screen: "agent" for the assistant's own read, "info" for a neutral fact, "caution" for something to be careful of, "superseded" for a message that was true and no longer is. */
  readonly tone: "agent" | "caution" | "info" | "superseded";
  /** The one line naming what this note is about, e.g. "What I make of this". */
  readonly title?: string | undefined;
  /** Which designed state to render. Use "ready" once the note can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CanvasProps {
  /** Whether the canvas is on screen. The host owns this value; the canvas reports a dismissal request and never flips it itself. */
  readonly open: boolean;
  /** What is being worked on here, read as the accessible name, e.g. "Revenue by month". */
  readonly heading: string;
  /** One line under the heading saying what this surface is for. Defaults to empty. */
  readonly subheading?: string | undefined;
  /** How the work sits in the width: "wide" fills the canvas, for a chart, a grid or a board; "centred" holds a readable measure in the middle, for prose. Defaults to "wide". */
  readonly measure?: "centred" | "wide" | undefined;
  /** Whether a person may ask to close this canvas. When true, Escape and a Close control each report Dismissed. Defaults to false. */
  readonly dismissible?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the canvas can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CapabilityChecklistProps {
  /** What this checklist covers, e.g. "What the assistant can reach". Names the list. */
  readonly label?: string | undefined;
  /** The capabilities, in reading order. ids must be unique. */
  readonly items: readonly ({ readonly "group"?: string | undefined; readonly "id": string; readonly "name": string; readonly "reason"?: string | undefined; readonly "remedy"?: undefined | { readonly "action": string; readonly "label": string }; readonly "status": "blocked" | "checking" | "needs-admin" | "needs-your-consent" | "ready" | "unavailable" })[];
  /** Which designed state to render. Use "ready" once every check has an answer or is checking. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CardProps {
  /** The one line naming what this card groups, e.g. "Workspace summary". Required in practice when interactive is set — it becomes the control's name. */
  readonly heading?: string | undefined;
  /** How the card separates itself from the surface behind it: "raised" for a lifted panel, "outline" for a hairline on an already-filled surface, "soft" for a quiet tint. Defaults to "raised". */
  readonly variant?: "outline" | "raised" | "soft" | undefined;
  /** How much room the contents get: "sm", "md" or "lg". Defaults to "md". */
  readonly padding?: "lg" | "md" | "sm" | undefined;
  /** Whether opening this card is itself an action. The heading becomes a real button — reachable by Tab, activated by Space or Enter — and the whole card becomes a click target. Defaults to false. */
  readonly interactive?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the contents can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CarePlanProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CaseTimelineProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CashflowChartProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** One entry per period, in time order. Use label for the period. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "inflow"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "net"?: null | number | string | undefined; readonly "outflow"?: null | number | string | undefined; readonly "owner"?: null | string | undefined; readonly "runway"?: null | number | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CenterProps {
  /** Participate inline with surrounding content rather than claiming a full line. Defaults to false. */
  readonly inline?: boolean | undefined;
  /** Minimum space to center within: "none", "control", "panel", or "viewport". Defaults to "none". */
  readonly minHeight?: "control" | "none" | "panel" | "viewport" | undefined;
  /** Which designed state to render. Use "ready" to show the centered content. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ChangePreviewProps {
  /** Name of the change under review. */
  readonly label: string;
  /** text, columns, or sheet. */
  readonly mode: "columns" | "sheet" | "text";
  /** Text mode hunks. */
  readonly hunks?: readonly ({ readonly "after": string; readonly "before": string; readonly "decision"?: "accepted" | "pending" | "skipped" | undefined; readonly "key": string; readonly "label"?: string | undefined })[] | undefined;
  /** Columns mode incoming columns. */
  readonly sourceColumns?: readonly ({ readonly "ambiguous"?: boolean | undefined; readonly "key": string; readonly "label": string; readonly "samples"?: readonly (string)[] | undefined; readonly "targetKey": string })[] | undefined;
  /** Columns mode target columns. */
  readonly targetColumns?: readonly ({ readonly "key": string; readonly "label": string; readonly "required"?: boolean | undefined })[] | undefined;
  /** Sheet mode columns. */
  readonly sheetColumns?: readonly ({ readonly "key": string; readonly "label": string })[] | undefined;
  /** Sheet mode rows. */
  readonly sheetRows?: readonly ({ readonly "after": Readonly<Record<string, null | number | string>>; readonly "before": Readonly<Record<string, null | number | string>>; readonly "key": string; readonly "label": string })[] | undefined;
  /** Apply button words. */
  readonly applyLabel?: string | undefined;
  /** Discard button words. */
  readonly discardLabel?: string | undefined;
  /** Keep the change readable while refusing requests. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ChannelMessagePreviewProps {
  /** "channel" for a team channel post, "chat" for a chat message. */
  readonly destinationKind: "channel" | "chat";
  /** Team name, for a channel destination. */
  readonly teamName?: string | undefined;
  /** Channel name; required for a channel destination. */
  readonly channelName?: string | undefined;
  /** Participant display names; required for a chat destination. */
  readonly participants?: readonly (string)[] | undefined;
  /** Display name of the author. */
  readonly authorName: string;
  /** Optional author picture URL; initials show when absent or broken. */
  readonly authorImageUrl?: string | undefined;
  /** Optional post subject shown above the body. */
  readonly subject?: string | undefined;
  /** Body as ordered text, mention and break segments. All render as text. */
  readonly segments: readonly ({ readonly "id": string; readonly "label": string; readonly "type": "mention" } | { readonly "text": string; readonly "type": "text" } | { readonly "type": "break" })[];
  /** Files that will be attached. */
  readonly attachments?: readonly ({ readonly "key": string; readonly "kind": "archive" | "document" | "image" | "markup" | "media" | "presentation" | "spreadsheet" | "text" | "unknown"; readonly "name": string; readonly "sizeBytes": null | number })[] | undefined;
  /** Delivery importance: normal, high, or urgent. */
  readonly importance?: "high" | "normal" | "urgent" | undefined;
  /** The message this post replies to, or null for a new post. */
  readonly replyTo?: null | { readonly "authorName": string; readonly "snippet": string } | undefined;
  /** Why the post cannot be sent. Non-empty disables Send and shows the reason. */
  readonly blockedReason?: string | undefined;
  /** Disable Edit and Send, for example while the host is sending. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. The preview stays visible while streaming or offline. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ChartProps {
  /** The shape: line or area for change over time, bar to compare, stacked-bar or pie for composition. */
  readonly kind: "area" | "bar" | "line" | "pie" | "stacked-bar";
  /** What the chart is of, e.g. "Recognised revenue". Names the series when there is one. */
  readonly label: string;
  /** A line under the title, e.g. the period or the unit. */
  readonly note?: string | undefined;
  /** Ordered categories: x-axis labels or pie slices. */
  readonly categories: readonly (string)[];
  /** Interpret categories as literal text or localize ISO date/date-time values. */
  readonly categoryKind?: "date" | "text" | undefined;
  /** One entry per series. Six at most; colour is assigned by position and never reused. */
  readonly series: readonly ({ readonly "name": string; readonly "values": readonly (number)[] })[];
  /** Up to four constant targets, thresholds, or benchmarks drawn across an axis plot. Not supported for pie. */
  readonly referenceLines?: readonly ({ readonly "label": string; readonly "value": number })[] | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
  /** Whether this surface offers a control that asks the host for a full canvas. The control only reports the request — the host decides whether to honour it. Defaults to false. */
  readonly expandable?: boolean | undefined;
  /** How much room this surface has been given: "inline" for the normal flow, "fullscreen" when the host has placed it on a canvas of its own, where it renders wider and shows more at once. The host owns this value. Setting it does not open anything; it describes the room the surface is already in. Defaults to "inline". */
  readonly displayMode?: "fullscreen" | "inline" | undefined;
}

export interface CheckboxProps {
  /** What ticking this box means, e.g. "Include archived documents". */
  readonly label: string;
  /** Whether the box is ticked. */
  readonly checked: boolean;
  /** Whether the confirmed answer is partly yes — this box stands for a group and only some of its members are selected. A tick proposes resolving it. */
  readonly indeterminate?: boolean | undefined;
  /** Whether the box is out of action entirely — not focusable and not tickable. */
  readonly disabled?: boolean | undefined;
  /** Whether the confirmed answer can be inspected but not changed. */
  readonly readOnly?: boolean | undefined;
  /** Whether the current answer has been rejected. Put the reason in the Field"s error. */
  readonly invalid?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the option can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ChoiceRowProps {
  /** The question this row answers, e.g. "What should the briefing lead with?". */
  readonly label: string;
  /** At most 100 chips, in reading order. Values must be unique. */
  readonly options: readonly ({ readonly "description"?: string | undefined; readonly "label": string; readonly "value": string })[];
  /** The selected value, or an array of selected values when multiple is set. */
  readonly value: readonly (string)[] | string;
  /** Let a person pick more than one chip. Defaults to a single-answer row. */
  readonly multiple?: boolean | undefined;
  /** Make every chip inert during a mediated turn. The selection stays visible, but the row cannot move focus, change value, or emit a choice event. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the choices can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CitationChipProps {
  /** The marker's ordinal, as the reply numbered it (1, 2, 3, ...). */
  readonly ordinal: number;
  /** The source this marker stands for, or null when the reply named none. */
  readonly source: null | { readonly "descriptor"?: undefined | { readonly "itemType"?: string | undefined; readonly "modifiedAt"?: string | undefined; readonly "modifiedBy"?: string | undefined; readonly "owner"?: string | undefined; readonly "provider"?: string | undefined; readonly "sizeBytes"?: number | undefined; readonly "workspaceLocation"?: string | undefined }; readonly "evidence"?: undefined | { readonly "excerpt"?: string | undefined; readonly "supportLabel"?: string | undefined }; readonly "kind": "attachment" | "cited" | "generated" | "stored"; readonly "title": string; readonly "url"?: string | undefined };
  /** The exact visible answer text this marker is attached to — never described as a quote from the source. */
  readonly claim?: string | undefined;
  /** Which designed state to render. Use "ready" once the citation can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ClauseReviewProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ClinicalTimelineProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ClipboardProps {
  /** Person-visible and accessible name for the value, e.g. "Install command". */
  readonly label: string;
  /** Plain text to display and return to the host in a copy request. */
  readonly value: string;
  /** Host confirmation that its most recent clipboard write succeeded. */
  readonly copied?: boolean | undefined;
  /** Whether a person cannot request that this value be copied. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Loading and streaming disable copying; offline retains the last value. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ClipReviewProps {
  /** What is being compared, e.g. "Main Street plaza, run 3 and run 4". */
  readonly label: string;
  /** The before frame. A relative URL, or an https URL the host approves. */
  readonly beforeUrl: string;
  /** Names the before frame, e.g. "Run 3". */
  readonly beforeLabel?: string | undefined;
  /** What the before frame shows, for people who cannot see it. */
  readonly beforeAlt?: string | undefined;
  /** The after frame. A relative URL, or an https URL the host approves. */
  readonly afterUrl: string;
  /** Names the after frame, e.g. "Run 4". */
  readonly afterLabel?: string | undefined;
  /** What the after frame shows, for people who cannot see it. */
  readonly afterAlt?: string | undefined;
  /** The point that matters on the after frame, with what happens there. */
  readonly marker?: undefined | { readonly "label": string; readonly "x": number; readonly "y": number };
  /** What to look for, in one or two sentences. */
  readonly note?: string | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CollisionResolverProps {
  /** Opaque host-owned key identifying this collision. Never displayed, and never itself the target of a resolution — the host's own projected controls already carry that context. */
  readonly collisionKey: string;
  /** The customer-visible name of the colliding file or record. */
  readonly itemName: string;
  /** Which kind of collision this is. Fixes which two resolution slots this element exposes. */
  readonly classification: "concurrent-edit" | "exact-duplicate" | "filename-collision";
  /** The evidence for this classification. A classification without proven evidence of its own kind renders as an error instead of offering a resolution. */
  readonly evidence: readonly ({ readonly "detail"?: string | undefined; readonly "kind": "content-signature" | "content-verified" | "same-name" | "signal-unavailable" | "version-mismatch"; readonly "strength": "candidate" | "proven" | "unavailable" })[];
  /** Which designed state to render. Use "ready" once the classification and its evidence can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ComboboxProps {
  /** Visible name of the picker, such as Assign to. */
  readonly label: string;
  /** Current input text. Set to the selected option label after the host accepts a choice. */
  readonly query?: string | undefined;
  /** Result for the current request. Echo the requestId and query from the query event. Use 0 for initial results. */
  readonly result?: undefined | { readonly "kind": "error"; readonly "query": string; readonly "requestId": number } | { readonly "kind": "loading"; readonly "query": string; readonly "requestId": number } | { readonly "kind": "ready"; readonly "options": readonly ({ readonly "disabled"?: boolean | undefined; readonly "label": string; readonly "value": string })[]; readonly "query": string; readonly "requestId": number };
  /** Whether the host prevents editing and selection. */
  readonly disabled?: boolean | undefined;
  /** Designed state of the control, independent of the lookup result. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CommandPaletteProps {
  /** Whether the palette is on screen. The host owns this; the palette never closes itself. */
  readonly open: boolean;
  /** Accessible name of the palette and its list, such as "Search and commands". */
  readonly label: string;
  /** Hint text in the empty search box, such as "Search or run a command". */
  readonly placeholder?: string | undefined;
  /** The words in the search box. Typing replaces it and reports Query. */
  readonly query?: string | undefined;
  /** Labelled groups of results in display order. Empty groups are not shown. */
  readonly groups: readonly ({ readonly "id": string; readonly "items": readonly ({ readonly "description"?: string | undefined; readonly "disabled"?: boolean | undefined; readonly "id": string; readonly "keywords"?: readonly (string)[] | undefined; readonly "label": string; readonly "shortcut"?: string | undefined })[]; readonly "label": string })[];
  /** Recently chosen items, shown first while the search box is empty. The host stores them. */
  readonly recent?: readonly ({ readonly "description"?: string | undefined; readonly "disabled"?: boolean | undefined; readonly "id": string; readonly "keywords"?: readonly (string)[] | undefined; readonly "label": string; readonly "shortcut"?: string | undefined })[] | undefined;
  /** Heading for the recent items. Defaults to "Recent". */
  readonly recentLabel?: string | undefined;
  /** The shortcut that opens the palette, such as "Ctrl+K", shown as a hint. */
  readonly shortcut?: string | undefined;
  /** "local" narrows and ranks groups with the built-in fuzzy matcher; "host" shows groups exactly as supplied and only highlights matches. Defaults to "local". */
  readonly filtering?: "host" | "local" | undefined;
  /** Which designed state the results area shows. Use loading while the host fetches results for the current query. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ContainerProps {
  /** How wide the content may run: "prose" for a comfortable reading measure, "sm", "md", "lg" or "xl" for application surfaces, "full" for no limit. Defaults to "lg". */
  readonly width?: "full" | "lg" | "md" | "prose" | "sm" | "xl" | undefined;
  /** How far content stays off the screen edge: "none", "sm", "md" or "lg". Defaults to "md". Leave it on unless something else already provides the inset. */
  readonly gutter?: "lg" | "md" | "none" | "sm" | undefined;
  /** Which designed state to render. Use "ready" to show the page itself. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ControlTileProps {
  /** What is being switched, such as "Porch light" or "Nightly import". */
  readonly label: string;
  /** One short line saying where or what it is. */
  readonly detail?: string | undefined;
  /** The last position the thing itself reported. Keep the old value while a change is pending. Defaults to false. */
  readonly checked?: boolean | undefined;
  /** steady: nothing to add. pending: a change was asked for and not answered. settled: the thing just answered. unavailable: it does not respond. attention: a person should look, and reason says why. Defaults to steady. */
  readonly condition?: "attention" | "pending" | "settled" | "steady" | "unavailable" | undefined;
  /** Why it needs attention or does not respond, in one sentence. Required when condition is attention. */
  readonly reason?: string | undefined;
  /** When it is due to turn itself off, as an ISO 8601 instant with an offset. Shown only while it is on. */
  readonly until?: string | undefined;
  /** The instant until is compared with. Omit it to use the clock of the device showing the tile. */
  readonly now?: string | undefined;
  /** Which designed state to render. The switch works only while ready. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ConversationMapProps {
  /** What this map is, e.g. "This conversation". Names the region. */
  readonly label?: string | undefined;
  /** The steps, oldest first. ids must be unique. */
  readonly turns: readonly ({ readonly "at"?: string | undefined; readonly "detail"?: string | undefined; readonly "id": string; readonly "kind": "action-applied" | "answer" | "card-proposed" | "output-produced" | "question" | "undo-point"; readonly "receiptId"?: string | undefined; readonly "title": string; readonly "undoPhase"?: "irreversible" | "reversal-failed" | "reversed" | "reversible" | "reversing" | undefined })[];
  /** The id of the step the reader is at. */
  readonly current?: string | undefined;
  /** Supported host intents only; omit unsupported resume/branch. The host enforces ancestry and idempotency; this surface never changes history or replays actions. */
  readonly runActions?: readonly ({ readonly "action": "branch" | "cancel" | "resume" | "retry"; readonly "checkpointId"?: string | undefined; readonly "parentBranchId"?: string | undefined; readonly "phase": "acknowledged" | "idle" | "pending" | "rejected" | "unknown"; readonly "requestId": string; readonly "runId": string; readonly "turnId"?: string | undefined })[] | undefined;
  /** Which kind of step is showing. Defaults to all. */
  readonly filter?: "action-applied" | "all" | "answer" | "card-proposed" | "output-produced" | "question" | "undo-point" | undefined;
  /** Which designed state to render. Use "streaming" while the conversation is still producing steps. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface CountdownProps {
  /** What happens at the end, such as "Voting closes". */
  readonly label: string;
  /** The instant to count down to: an ISO 8601 date and time with an offset, such as "2026-05-01T09:00:00Z". */
  readonly target: string;
  /** What to show in place of the time once it has run out, such as "Voting has closed". Defaults to "Time is up". */
  readonly elapsedLabel?: string | undefined;
  /** "stacked" puts the time left on its own large line, the default. "inline" keeps everything on one line of body text. */
  readonly variant?: "inline" | "stacked" | undefined;
  /** Which designed state to render. Use "ready" once the end time is known. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DataGridProps {
  /** The columns to show, in order. Rows are matched to them by key. */
  readonly columns: readonly ({ readonly "key": string; readonly "kind"?: "badge" | "date" | "number" | "text" | undefined; readonly "label": string; readonly "sortable"?: boolean | undefined })[];
  /** One object per row, keyed by column key. Badge cells take { value, tone }. */
  readonly rows: readonly (Readonly<Record<string, boolean | null | number | string | { readonly "tone"?: "danger" | "info" | "success" | "warning" | undefined; readonly "value": number | string }>>)[];
  /** Which designed state to render. Use "streaming" while rows are still arriving. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
  /** What this table is of, e.g. "Open invoices". Shown as the caption. */
  readonly label: string;
  /** Let the reader select rows. Selection is reported to the host, never acted on here. */
  readonly selectable?: boolean | undefined;
  /** Whether this surface offers a control that asks the host for a full canvas. The control only reports the request — the host decides whether to honour it. Defaults to false. */
  readonly expandable?: boolean | undefined;
  /** How much room this surface has been given: "inline" for the normal flow, "fullscreen" when the host has placed it on a canvas of its own, where it renders wider and shows more at once. The host owns this value. Setting it does not open anything; it describes the room the surface is already in. Defaults to "inline". */
  readonly displayMode?: "fullscreen" | "inline" | undefined;
  /** Declared conditional formatting, evaluated in order; the first rule matching a row or cell wins. Tones are roles (success, danger, warning, info, neutral), never colours. Give a label so the tone is not colour alone. */
  readonly formatting?: readonly ({ readonly "column"?: string | undefined; readonly "key": string; readonly "label"?: string | undefined; readonly "op": "contains" | "empty" | "eq" | "gt" | "gte" | "lt" | "lte" | "neq" | "not-empty"; readonly "scope"?: "cell" | "row" | undefined; readonly "tone": "danger" | "info" | "neutral" | "success" | "warning"; readonly "value"?: boolean | number | string | undefined })[] | undefined;
  /** How a pointer opens a row: none, click, or double-click. Once not none, Enter on a focused row also activates it. */
  readonly rowActivation?: "click" | "double-click" | "none" | undefined;
  /** The column whose value identifies a row when it is activated. Omit it to report the row index. */
  readonly rowKey?: string | undefined;
  /** Host-controlled page metadata. Requires unique nonempty rowKey values and at most 200 rows. Host owns fetching and sorting; omit total if unknown. */
  readonly continuation?: undefined | { readonly "hasNext": boolean; readonly "offset": number; readonly "pending"?: boolean | undefined; readonly "total"?: number | undefined };
  /** Host-controlled stable selected row keys, including keys outside the current page. */
  readonly selectedKeys?: readonly (string)[] | undefined;
}

export interface DataQualityReportProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The data checks in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "fix"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "rows"?: null | number | string | undefined; readonly "severity"?: null | number | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DateDurationInputProps {
  /** Visible name of the schedule or draft. */
  readonly label: string;
  /** Host-owned local start, time zone, duration, and optional occurrence. */
  readonly value?: undefined | { readonly "durationMinutes": number; readonly "occurrence"?: "earlier" | "later" | undefined; readonly "startLocal": "" | string; readonly "timeZone": string };
  /** Additional supported zones to offer. The current zone is included. */
  readonly timeZones?: readonly (string)[] | undefined;
  /** Keep the schedule visible but pause editing. */
  readonly disabled?: boolean | undefined;
  /** Host-owned surface state. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DecisionCardProps {
  /** One plain-language line naming what this decision will do or did. */
  readonly summary: string;
  /** The opening question, shown only while the decision is pending. */
  readonly question?: string | undefined;
  /** A plain-language status line. Overrides the built-in decision/execution copy. */
  readonly statusCopy?: string | undefined;
  /** Decision accent: neutral, caution, or destructive. Defaults to neutral. */
  readonly tone?: "caution" | "destructive" | "neutral" | undefined;
  /** Host-controlled outcome: pending, approved, or declined. */
  readonly decision: "approved" | "declined" | "pending";
  /** What happened after the decision: idle, executing, succeeded, failed, or retried. Separate from the decision, so a still-running approved decision stays legible. Defaults to idle. */
  readonly execution?: "executing" | "failed" | "idle" | "retried" | "succeeded" | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DecisionLogProps {
  /** What these decisions are about, e.g. "Northwind renewal decisions". */
  readonly label: string;
  /** Decisions in any order; ids unique. They render sorted by time. */
  readonly decisions: readonly ({ readonly "at": string; readonly "decidedBy"?: string | undefined; readonly "id": string; readonly "meetingId"?: string | undefined; readonly "meetingTitle"?: string | undefined; readonly "source"?: undefined | { readonly "id": string; readonly "label": string }; readonly "status": "agreed" | "proposed" | "superseded"; readonly "supersededBy"?: string | undefined; readonly "text": string })[];
  /** Group by calendar day (default) or by meeting. */
  readonly groupBy?: "date" | "meeting" | undefined;
  /** Show the newest group and decision first. Default is oldest first. */
  readonly newestFirst?: boolean | undefined;
  /** IANA time zone for days and times. Omit for the viewer's own. */
  readonly timeZone?: string | undefined;
  /** Which designed state to render. Loading and streaming keep the log box under a state notice; offline keeps known decisions visible but inert. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DecisionLogPanelProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The decisions in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "reason"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DeckBuilderProps {
  /** Optional artifact and revision identity. The host must validate authorization and reject stale edits. */
  readonly artifactContext?: undefined | { readonly "artifactId": string; readonly "baseVersion": string; readonly "selectionId"?: string | undefined };
  /** The complete proposed deck: a title and an ordered list of slides, each a heading with bullet lines. The host keeps file identity and destination. */
  readonly deck: { readonly "slides": readonly ({ readonly "heading": string; readonly "lines": readonly (string)[] })[]; readonly "title": string };
  /** Disable changes during generation or after confirmation. */
  readonly disabled?: boolean | undefined;
  /** The host-provided surface state. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
  /** Whether this surface offers a control that asks the host for a full canvas. The control only reports the request — the host decides whether to honour it. Defaults to false. */
  readonly expandable?: boolean | undefined;
  /** How much room this surface has been given: "inline" for the normal flow, "fullscreen" when the host has placed it on a canvas of its own, where it renders wider and shows more at once. The host owns this value. Setting it does not open anything; it describes the room the surface is already in. Defaults to "inline". */
  readonly displayMode?: "fullscreen" | "inline" | undefined;
}

export interface DeliveryProofProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DestinationBatchPickerProps {
  /** Accessible name for the destination and batch editor. */
  readonly label: string;
  /** Bounded destination proposals prepared by the host. Keys must be unique. */
  readonly destinations: readonly ({ readonly "detail"?: string | undefined; readonly "key": string; readonly "title": string })[];
  /** Opaque key for the destination currently accepted by the host, or blank until chosen. */
  readonly destinationKey: "" | string;
  /** Accepted destination trail from the provider root to the current folder. */
  readonly path: readonly ({ readonly "id": string; readonly "label": string })[];
  /** One bounded page of files or meetings prepared by the host. Keys must be unique. */
  readonly items: readonly ({ readonly "detail"?: string | undefined; readonly "key": string; readonly "kind": "file" | "meeting"; readonly "title": string })[];
  /** Accepted keys selected on the visible page. Keys must be unique. */
  readonly selectedKeys: readonly (string)[];
  /** Exact accepted selected-item count across all pages. */
  readonly selectedItemCount: number;
  /** Exact prepared-item count across all pages. */
  readonly totalItemCount: number;
  /** Whether all prepared items are included or each visible item can be reviewed. */
  readonly selectionMode: "all" | "review";
  /** One-based page currently accepted and shown by the host. */
  readonly page: number;
  /** Known total page count. */
  readonly pageCount: number;
  /** Explicit action words shown beside the exact selected count. */
  readonly actionLabel: string;
  /** Keep the accepted proposal visible but prevent changes and execution. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DialogProps {
  /** Whether the dialog is on screen. The host owns this value; the dialog reports a dismissal request and never flips it itself. */
  readonly open: boolean;
  /** What this dialog is about, read as its accessible name, e.g. "Rename this workspace". */
  readonly heading: string;
  /** One line under the heading, when the heading alone is not enough. */
  readonly description?: string | undefined;
  /** How wide the panel is: "sm" for a single short question, "md" for a form, "lg" for something with a table or a document in it. Defaults to "md". */
  readonly size?: "lg" | "md" | "sm" | undefined;
  /** How the panel participates in the page: "modal" blocks the page, "anchored" stays beside its inline trigger without trapping focus, and "alert" is a modal alertdialog for an urgent or destructive decision. Defaults to "modal". */
  readonly variant?: "alert" | "anchored" | "modal" | undefined;
  /** Which side of the inline anchor an anchored panel opens on: "top", "bottom", "start" or "end". Defaults to "bottom". */
  readonly placement?: "bottom" | "end" | "start" | "top" | undefined;
  /** Optional safe id applied to the actual element carrying the dialog role so a trigger can reference it with aria-controls. */
  readonly panelId?: string | undefined;
  /** Optional bounded IDREF list that names the actual dialog panel. When omitted, heading names the panel. */
  readonly labelledBy?: string | undefined;
  /** Optional bounded IDREF list that describes the actual dialog panel. When omitted, the description prop supplies the relationship. */
  readonly describedBy?: string | undefined;
  /** Optional safe id of a projected light-DOM control to focus when opening. For an alert dialog, point this at the least destructive action. */
  readonly initialFocusId?: string | undefined;
  /** Whether a person may ask to close this dialog without answering it. When true, Escape, the modal backdrop or anchored outside area, and a Close control each report Dismissed. Defaults to false. */
  readonly dismissible?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the dialog can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DiffViewProps {
  /** Whether this surface offers a control that asks the host for a full canvas. The control only reports the request — the host decides whether to honour it. Defaults to false. */
  readonly expandable?: boolean | undefined;
  /** How much room this surface has been given: "inline" for the normal flow, "fullscreen" when the host has placed it on a canvas of its own, where it renders wider and shows more at once. The host owns this value. Setting it does not open anything; it describes the room the surface is already in. Defaults to "inline". */
  readonly displayMode?: "fullscreen" | "inline" | undefined;
  /** The value as it is now, shown verbatim in monospace. */
  readonly beforeText: string;
  /** The value as it would become, shown verbatim in monospace. */
  readonly afterText: string;
  /** The heading over the before pane. Defaults to "Before". */
  readonly beforeLabel?: string | undefined;
  /** The heading over the after pane. Defaults to "After". */
  readonly afterLabel?: string | undefined;
  /** Show a controlled Textarea above the proposed pane and emit immediate edit requests. */
  readonly editable?: boolean | undefined;
  /** Structured business-field comparisons with host-controlled accept or revert state. */
  readonly fieldChanges?: readonly ({ readonly "after": null | number | string; readonly "before": null | number | string; readonly "currency"?: "USD" | string | undefined; readonly "decision"?: "accepted" | "pending" | "reverted" | undefined; readonly "format"?: "currency" | "date" | "number" | "text" | undefined; readonly "key": string; readonly "label": string })[] | undefined;
  /** BCP 47 locale used to present dates, numbers, and currencies. Defaults to en-US. */
  readonly locale?: string | undefined;
  /** Fallback ISO 4217 currency code. Defaults to USD. */
  readonly currency?: "USD" | string | undefined;
  /** Keep comparison content visible while preventing edit and decision requests. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Use "ready" once both values can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DisclosureProps {
  /** Visible summary, such as Try an example. */
  readonly label: string;
  /** Whether the details are expanded. Defaults to closed. */
  readonly open?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DocumentBuilderProps {
  /** Optional artifact and revision identity. The host must validate authorization and reject stale edits. */
  readonly artifactContext?: undefined | { readonly "artifactId": string; readonly "baseVersion": string; readonly "selectionId"?: string | undefined };
  /** Complete document content and portable style choices. The host keeps file identity and destination. */
  readonly document: { readonly "design": { readonly "coverPage"?: boolean | undefined; readonly "density"?: "comfortable" | "compact" | undefined; readonly "organization"?: string | undefined; readonly "pageNumbers"?: boolean | undefined; readonly "paper"?: "a4" | "letter" | undefined; readonly "preparedFor"?: string | undefined; readonly "purpose"?: string | undefined; readonly "subtitle"?: string | undefined; readonly "theme"?: "executive" | "minimal" | "modern" | undefined; readonly "title": string }; readonly "format": "document" | "presentation"; readonly "sections": readonly ({ readonly "heading": string; readonly "lines": readonly (string)[] })[]; readonly "table"?: null | { readonly "columns": readonly (string)[]; readonly "rows": readonly (readonly (string)[])[] } | undefined };
  /** Disable changes during generation or after confirmation. */
  readonly disabled?: boolean | undefined;
  /** The host-provided surface state. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
  /** Whether this surface offers a control that asks the host for a full canvas. The control only reports the request — the host decides whether to honour it. Defaults to false. */
  readonly expandable?: boolean | undefined;
  /** How much room this surface has been given: "inline" for the normal flow, "fullscreen" when the host has placed it on a canvas of its own, where it renders wider and shows more at once. The host owns this value. Setting it does not open anything; it describes the room the surface is already in. Defaults to "inline". */
  readonly displayMode?: "fullscreen" | "inline" | undefined;
}

export interface DocumentReviewProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface DrawerProps {
  /** Whether the drawer is on screen. The host owns this value; the drawer reports a dismissal request and never flips it itself. */
  readonly open: boolean;
  /** What this panel holds, read as its accessible name, e.g. "Filters". */
  readonly heading: string;
  /** Which edge the panel docks to, in reading order: "start" is the leading edge, "end" the trailing one, so both follow the text direction rather than being pinned left or right. Defaults to "end". */
  readonly side?: "end" | "start" | undefined;
  /** How wide the panel is: "sm" for a short list, "md" for a form or a detail view, "lg" for something with a table in it. Defaults to "md". */
  readonly size?: "lg" | "md" | "sm" | undefined;
  /** Whether a person may ask to close this panel. When true, Escape, the backdrop and a Close control each report Dismissed. Defaults to false. */
  readonly dismissible?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the panel can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface EmptyStateProps {
  /** What is absent, in a person"s words, e.g. "No documents in this workspace yet". */
  readonly title: string;
  /** One line saying why nothing is here, when the title alone is not enough. */
  readonly detail?: string | undefined;
  /** The words on the one control that changes this, e.g. "Add a document". Omit it when there is genuinely nothing a person can do from here. */
  readonly actionLabel?: string | undefined;
  /** Whether the optional action is unavailable to interaction. Defaults to false. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Use "ready" to show the message itself. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface EvidenceListProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The evidence in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "source"?: null | number | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface EyebrowProps {
  /** The eyebrow's words: what kind of thing follows. */
  readonly text: string;
  /** Which visual rank to use. "default" preserves the original quiet caption treatment; "compact-accent" uses the compact, heavy, legible-accent kicker. Defaults to "default". */
  readonly variant?: "compact-accent" | "default" | undefined;
  /** Which designed state to render. Use "ready" once the text can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface FactGridProps {
  /** Accessible name for this set of facts. */
  readonly label: string;
  /** Facts in the exact order the host wants them read. ids must be unique. */
  readonly facts: readonly ({ readonly "id": string; readonly "note"?: null | string | undefined; readonly "term": string; readonly "value": string })[];
  /** Which designed state to render. Use "ready" once the facts can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface FieldProps {
  /** What this control is asking for, e.g. "Work email". Read as the control"s name. */
  readonly label: string;
  /** One line of guidance under the label, for before anything has gone wrong. */
  readonly hint?: string | undefined;
  /** What is wrong with the current answer, in a person"s words. Announced as soon as it is set; leave it empty while the answer is usable. */
  readonly error?: string | undefined;
  /** Whether an answer is needed before this can be submitted. */
  readonly required?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the question itself can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface FieldGroupProps {
  /** Name of the related controls, such as Delivery window. */
  readonly legend: string;
  /** Instructions shared by the group. */
  readonly hint?: string | undefined;
  /** A correction for a constraint that spans the group, such as date order. */
  readonly error?: string | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface FileUploadProps {
  /** Visible label and accessible name for the file request. */
  readonly label: string;
  /** Supporting plain text such as permitted type or size requirements. */
  readonly help?: string | undefined;
  /** Host validation error announced beside the picker. */
  readonly errorMessage?: string | undefined;
  /** Native accept hint, such as image/* or .pdf,.docx. The host must still validate dropped files. */
  readonly accept?: string | undefined;
  /** Whether more than one file may be requested at once. */
  readonly multiple?: boolean | undefined;
  /** Whether selection, dropping, and clear requests are unavailable. */
  readonly disabled?: boolean | undefined;
  /** Serializable selected-file metadata supplied and controlled by the host. File and Blob objects are forbidden. */
  readonly selectedFiles?: readonly ({ readonly "error"?: string | undefined; readonly "id": string; readonly "mediaType"?: string | undefined; readonly "name": string; readonly "sizeLabel"?: string | undefined; readonly "status"?: "complete" | "error" | "selected" | "uploading" | undefined })[] | undefined;
  /** Which designed state to render. Known selected-file metadata remains visible while loading, streaming, or offline. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface FilingDestinationProps {
  /** Name of the filing form. */
  readonly label: string;
  /** Every known location, flat; a child names its parentKey. */
  readonly locations: readonly ({ readonly "childrenError"?: string | undefined; readonly "childrenStatus"?: "error" | "idle" | "loading" | undefined; readonly "detail"?: string | undefined; readonly "disabled"?: boolean | undefined; readonly "disabledReason"?: string | undefined; readonly "hasChildren"?: boolean | undefined; readonly "key": string; readonly "kind"?: "file" | "folder" | "item" | "library" | "list" | "site" | undefined; readonly "label": string; readonly "parentKey"?: string | undefined })[];
  /** Open location branches. */
  readonly expandedKeys?: readonly (string)[] | undefined;
  /** Accepted location key, or blank. */
  readonly locationKey?: string | undefined;
  /** Accepted file name. */
  readonly name?: string | undefined;
  /** Host name check: unchecked, checking, available, or exists. */
  readonly nameStatus?: "available" | "checking" | "exists" | "unchecked" | undefined;
  /** Name used to keep both files. */
  readonly suggestedName?: string | undefined;
  /** Offer replacing the existing file. */
  readonly allowOverwrite?: boolean | undefined;
  /** Accepted choice when the name exists. */
  readonly conflictResolution?: "" | "overwrite" | "rename" | undefined;
  /** Metadata fields to fill. */
  readonly fields?: readonly ({ readonly "hint"?: string | undefined; readonly "key": string; readonly "kind": "boolean" | "choice" | "date" | "number" | "text"; readonly "label": string; readonly "options"?: readonly ({ readonly "label": string; readonly "value": string })[] | undefined; readonly "required"?: boolean | undefined })[] | undefined;
  /** Accepted metadata values by field key. */
  readonly values?: Readonly<Record<string, boolean | null | number | string>> | undefined;
  /** Confirm button words. */
  readonly confirmLabel?: string | undefined;
  /** Readable but refuses requests. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface FilterBarProps {
  /** The filters to offer, in the order they should be read. */
  readonly options: readonly ({ readonly "count"?: number | undefined; readonly "id": string; readonly "label": string; readonly "tone"?: "danger" | "info" | "neutral" | "success" | "warning" | undefined })[];
  /** The id of the filter currently narrowing the list. Empty, or an id no option carries, leaves every filter unpicked. */
  readonly selected: string;
  /** What this bar filters, read as the group"s accessible name, e.g. "Filter the intake queue". Defaults to "Filters". */
  readonly label?: string | undefined;
  /** Whether the counts are shown beside the labels. Defaults to true. */
  readonly showCounts?: boolean | undefined;
  /** Whether every filter is unavailable to interaction. Defaults to false. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the filters can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface FlexProps {
  /** Item flow: "row" (default), "row-reverse", "column", or "column-reverse". */
  readonly direction?: "column" | "column-reverse" | "row" | "row-reverse" | undefined;
  /** Token-scaled space between items: "none", or "1" (4px) through "6" (32px). Defaults to "3" (12px). */
  readonly gap?: "1" | "2" | "3" | "4" | "5" | "6" | "none" | undefined;
  /** Cross-axis alignment: "start", "center", "end", "stretch" (default), or "baseline". */
  readonly align?: "baseline" | "center" | "end" | "start" | "stretch" | undefined;
  /** Main-axis distribution: "start" (default), "center", "end", "between", "around", or "evenly". */
  readonly justify?: "around" | "between" | "center" | "end" | "evenly" | "start" | undefined;
  /** Line wrapping: "nowrap" (default), "wrap", or "wrap-reverse". Prefer "wrap" for rows that can appear in narrow or embedded hosts. */
  readonly wrap?: "nowrap" | "wrap" | "wrap-reverse" | undefined;
  /** Designed state to render. Use "ready" to show and arrange children. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface FlowProps {
  /** Name of this process, e.g. "Set up your briefing". */
  readonly label: string;
  /** At most 100 steps in intended order. ids must be non-empty and unique. */
  readonly steps: readonly ({ readonly "branch"?: string | undefined; readonly "description"?: string | undefined; readonly "id": string; readonly "label": string; readonly "status"?: "blocked" | "completed" | "current" | "pending" | undefined })[];
  /** Id of the step currently shown. It must match a supplied step when non-empty. */
  readonly current: string;
  /** Whether host validation currently permits continuing from the current step. */
  readonly canAdvance: boolean;
  /** What needs attention before Continue is available. Show it whenever canAdvance is false. */
  readonly blockedReason?: string | undefined;
  /** Allow returning to a prior step. Defaults to true. */
  readonly allowBack?: boolean | undefined;
  /** Which designed state to render. Loading and streaming retain the current flow without reflow. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface FormBuilderProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The form fields in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "required"?: boolean | string | null | undefined; readonly "status"?: null | string | undefined; readonly "type"?: null | number | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface GridProps {
  /** How many columns: "auto" to let the container decide (the default, and usually the right answer), or a fixed "1", "2", "3", "4", "6" or "12". */
  readonly columns?: "1" | "12" | "2" | "3" | "4" | "6" | "auto" | undefined;
  /** How far apart, as a step on the space scale: "1" (4px) through "6" (32px), or "none". Defaults to "4" (16px). */
  readonly gap?: "1" | "2" | "3" | "4" | "5" | "6" | "none" | undefined;
  /** Narrowest a track may get before the column count drops: "sm" (160px), "md" (240px), "lg" (320px) or "xl" (420px). Defaults to "md". Read only when columns is "auto". */
  readonly min?: "lg" | "md" | "sm" | "xl" | undefined;
  /** Where an item sits within its own track: "start", "center", "end" or "stretch". Defaults to "stretch", which makes every item in a row the same height. */
  readonly align?: "center" | "end" | "start" | "stretch" | undefined;
  /** Which designed state to render. Use "ready" to lay the items out. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface GuidedReaderProps {
  /** Name of the guide, such as "Your first week". */
  readonly label: string;
  /** The stops in reading order. Stop ids must be unique. */
  readonly stops: readonly ({ readonly "body"?: string | undefined; readonly "eyebrow"?: string | undefined; readonly "id": string; readonly "locked"?: boolean | undefined; readonly "lockedReason"?: string | undefined; readonly "read"?: boolean | undefined; readonly "title": string })[];
  /** Id of the stop being read. Leave it empty for the first one. */
  readonly currentId?: string | undefined;
  /** Heading level of the stop title, so it fits the outline of the page. Headings in body start one level below. Defaults to "h2". */
  readonly headingLevel?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface HandoffBriefProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface HeadingProps {
  /** The words that name the content that follows. */
  readonly text: string;
  /** Native heading level from h1 to h6. Defaults to h2. */
  readonly headingLevel?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | undefined;
  /** Visual rank independently of the heading level. Defaults to section. */
  readonly rank?: "page" | "section" | "subsection" | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface HonestStateProps {
  /** Which of the four answers the source gave. "measured" is the only one that draws a figure; never use it to mean "the read finished". */
  readonly status: "empty" | "measured" | "unavailable" | "unwired";
  /** The reading, already formatted, e.g. "12" or "3.4 GB". Ignored unless status is "measured", and required when it is. */
  readonly value?: string | undefined;
  /** What is being reported on, e.g. "Files waiting in intake". */
  readonly label: string;
  /** What to say when the source answered and held nothing, e.g. "Nothing is waiting in intake." Omit it to take the built-in wording. */
  readonly emptyCopy?: string | undefined;
  /** What to say when the source could not be read, e.g. "We could not check the intake folder just now." Say what was not read; never imply it was empty. */
  readonly unavailableCopy?: string | undefined;
  /** What to say when nothing is connected to this reading yet. Never an error — nothing has failed, it simply is not built or connected here. */
  readonly unwiredCopy?: string | undefined;
  /** The words on the one control that changes this, e.g. "Open the intake folder". Omit it when there is genuinely nothing a person can do from here. */
  readonly actionLabel?: string | undefined;
  /** Which designed state to render. Use "ready" to show the reading itself. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface InlineEditProps {
  /** What this value is, e.g. "Project name". The accessible name of the editor and of "Edit <label>". */
  readonly label: string;
  /** The accepted value, at most 500 characters. Host-owned: it changes only when the host sets it. */
  readonly value: string;
  /** Shown in place of an empty value and inside the empty editor, e.g. "Untitled project". */
  readonly placeholder?: string | undefined;
  /** The longest value accepted, in characters. Use 0 to leave it unlimited. Defaults to 0. */
  readonly maxlength?: number | undefined;
  /** Whether an empty or whitespace-only value is refused with "Required" instead of reported. */
  readonly required?: boolean | undefined;
  /** Whether the value can be read and copied but not edited. The edit button is not drawn. */
  readonly readOnly?: boolean | undefined;
  /** Whether the host is saving. Shows "Saving" and blocks editing until it is false again. */
  readonly busy?: boolean | undefined;
  /** Why the host refused the last commit, e.g. "A project with this name already exists." Keeps the editor open and is announced with the input. Clear it once the edit is accepted or cancelled. */
  readonly errorMessage?: string | undefined;
  /** Which designed state to render. Use "ready" once the value can be shown and edited. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface InspectionSummaryProps {
  /** Accessible name for this summary, e.g. the file name. */
  readonly label: string;
  /** Which document family this bounded read covers. */
  readonly kind: "document" | "pdf" | "presentation" | "tabular";
  /** Which of the three honest outcomes this read produced. */
  readonly readOutcome: "bounded" | "complete" | "unreadable";
  /** What stopped the read, in plain words, e.g. "Password-protected file". Required when readOutcome is "unreadable". */
  readonly unreadableReason?: string | undefined;
  /** Document-level counts. Omit a figure this format cannot measure rather than sending zero. */
  readonly counts?: readonly ({ readonly "id": string; readonly "label": string; readonly "value": null | number })[] | undefined;
  /** A bounded prefix of the file’s own text, in reading order. */
  readonly previewLines?: readonly (string)[] | undefined;
  /** Content-free warnings this read reported. Include "previewTruncated" whenever previewLines was cut short. */
  readonly warnings?: readonly ("activeContent" | "cellErrors" | "formulaLikeContent" | "hiddenContent" | "previewTruncated")[] | undefined;
  /** Worksheet samples for a tabular read. Give totalRows/totalColumns even when the sample is smaller. */
  readonly worksheets?: readonly ({ readonly "headers"?: readonly (string)[] | undefined; readonly "name": string; readonly "position": number; readonly "qualityCounts"?: readonly ({ readonly "id": string; readonly "label": string; readonly "value": null | number })[] | undefined; readonly "sampleRows"?: readonly (readonly (string)[])[] | undefined; readonly "totalColumns"?: null | number | undefined; readonly "totalRows"?: null | number | undefined; readonly "visibility": "hidden" | "veryHidden" | "visible" })[] | undefined;
  /** Which designed state to render. Use "ready" to show the inspection itself. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface IntegrationHealthProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The connections in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "last_sync"?: null | number | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface InterruptPromptProps {
  /** Stable prompt identity included in every request to prevent delayed work crossing prompts. Optional in the v1 catalog for compatibility; the surface fails closed until the host supplies it. */
  readonly promptId?: string | undefined;
  /** The accessible question the person must answer before the agent may continue. */
  readonly question: string;
  /** Optional plain-text explanation of why the agent paused. */
  readonly context?: string | undefined;
  /** Permitted answers with non-empty, unique ids. */
  readonly choices: readonly ({ readonly "description"?: string | undefined; readonly "id": string; readonly "label": string })[];
  /** Choice id selected by the host, or an empty string when unanswered. */
  readonly selected: string;
  /** Expose the free-text slot for a host-owned controlled input. */
  readonly allowFreeText?: boolean | undefined;
  /** Whether host validation currently permits a submit request. */
  readonly canSubmit: boolean;
  /** Whether the host is processing a request for this prompt. */
  readonly busy?: boolean | undefined;
  /** Host response acknowledgment: idle, pending, acknowledged, rejected, or unknown. Acknowledged does not mean the run resumed; unknown prevents duplicate submission. */
  readonly responsePhase?: "acknowledged" | "idle" | "pending" | "rejected" | "unknown" | undefined;
  /** Whether the prompt is entirely out of action. */
  readonly disabled?: boolean | undefined;
  /** Visible words on the primary request control. Defaults to Continue. */
  readonly submitLabel?: string | undefined;
  /** Visible words on the cancellation request control. Defaults to Cancel. */
  readonly cancelLabel?: string | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface InventoryHeatmapProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** One entry per item and location. Entries with the same label share a row. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "location"?: null | number | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly "value"?: null | number | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface InvoiceReviewProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ItemSelectorProps {
  /** Accessible name for the whole selection group. */
  readonly label: string;
  /** The bounded, host-offered items. Keys must be unique and non-blank. */
  readonly items: readonly ({ readonly "detail"?: string | undefined; readonly "disabled"?: boolean | undefined; readonly "key": string; readonly "label": string })[];
  /** Accepted selected keys, entirely host-controlled. */
  readonly selectedKeys: readonly (string)[];
  /** Singular noun for one item, e.g. "meeting". */
  readonly itemSingular?: string | undefined;
  /** Plural noun for items, e.g. "meetings". */
  readonly itemPlural?: string | undefined;
  /** What selected items are described as about to have happen, e.g. "will be included". */
  readonly actionLabel?: string | undefined;
  /** Whether every control in this selector is unavailable. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface JobsiteDailyLogProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface KanbanProps {
  /** Accessible name of the board, such as "Launch plan". */
  readonly label: string;
  /** Columns in reading order, each with its cards. Card ids must be unique across the board. */
  readonly columns: readonly ({ readonly "cards": readonly ({ readonly "facts"?: readonly ({ readonly "id": string; readonly "label": string; readonly "value": string })[] | undefined; readonly "id": string; readonly "label"?: string | undefined; readonly "note"?: string | undefined; readonly "statusLabel"?: string | undefined; readonly "title": string })[]; readonly "collapsed"?: boolean | undefined; readonly "emptyLabel"?: string | undefined; readonly "id": string; readonly "title": string; readonly "wipLimit"?: number | undefined })[];
  /** Which designed state to render. Moves are only offered while ready. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface KeyChordProps {
  /** Visible and spoken names for the keys the host accepts. */
  readonly keys?: readonly ({ readonly "label": string; readonly "spoken": string })[] | undefined;
  /** Press all keys together in a chord, or in order in a sequence. */
  readonly kind?: "chord" | "sequence" | undefined;
  /** Availability of the shortcut. */
  readonly state?: "empty" | "error" | "loading" | "offline" | "ready" | "streaming" | undefined;
}

export interface KnowledgeSearchProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The search results in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "source"?: null | number | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface LedgerTableProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The ledger entries in the order to show them. Every other field becomes a column too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "account"?: null | number | string | undefined; readonly "amount"?: null | number | string | undefined; readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ListRowProps {
  /** What this row is, in a person"s words. The row"s accessible name starts here. */
  readonly title: string;
  /** When this row last changed, in a person"s words, e.g. "7:41 AM" or "Tuesday". */
  readonly time?: string | undefined;
  /** The machine-readable instant behind time, as an ISO 8601 string. Pass it whenever you have one so the timestamp is a real time element rather than loose words. */
  readonly datetime?: string | undefined;
  /** A line of what the row holds — the opening words of the message, the summary. */
  readonly snippet?: string | undefined;
  /** A short qualifier: who it is from, how many sources, where it came from. */
  readonly meta?: string | undefined;
  /** The short mark drawn in the leading tile: a kind code, initials, or a glyph. */
  readonly leading?: string | undefined;
  /** The full words the leading mark abbreviates, e.g. "Spreadsheet" for a three-letter code. Read aloud in place of the mark. Ignored when there is no mark to expand. */
  readonly leadingLabel?: string | undefined;
  /** Which colourway the row speaks in: neutral, info, success, warning, or danger. Leave it neutral unless the row genuinely is good, urgent or wrong. Defaults to neutral. */
  readonly tone?: "danger" | "info" | "neutral" | "success" | "warning" | undefined;
  /** Where this row"s own work has got to, in a word or two, e.g. "Ready to file". Always shown as words beside its dot, so the state is never carried by colour alone. */
  readonly rowState?: string | undefined;
  /** Whether this row is the one currently open beside the list. Defaults to false. */
  readonly selected?: boolean | undefined;
  /** A safe address for native link semantics. Every activation is still reported to the host, which remains the sole navigation authority. */
  readonly href?: string | undefined;
  /** Quick actions offered on the row itself, in the order they should be read. Keep it to the two or three worth reaching for; everything else belongs in menuItems. */
  readonly actions?: readonly ({ readonly "ariaLabel"?: string | undefined; readonly "description"?: string | undefined; readonly "icon"?: string | undefined; readonly "id": string; readonly "label": string; readonly "pressed"?: boolean | undefined })[] | undefined;
  /** What the host"s menu will offer for this row. The row draws its menu button only when this has something in it, and reports where to open the menu; the host draws it. */
  readonly menuItems?: readonly ({ readonly "id": string; readonly "label": string })[] | undefined;
  /** Whether the host"s menu for this row is open right now. Set it back while the menu is showing so the trigger announces the truth. Defaults to false. */
  readonly menuOpen?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the row can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface LiveFrameProps {
  /** Accessible name of the session, such as "Browser session". */
  readonly label: string;
  /** Address of the latest frame: a relative same-origin path, a blob: object URL the host made from the frame, or a credential-free HTTPS address the host approves. The host replaces it for each new frame. */
  readonly frameUrl?: string | undefined;
  /** What the frame shows, in a sentence. Required when frameUrl is set. */
  readonly frameAlt?: string | undefined;
  /** Width of the captured frame in pixels. Set it with height so the box is reserved before the frame loads. */
  readonly width?: number | undefined;
  /** Height of the captured frame in pixels. Set it with width. */
  readonly height?: number | undefined;
  /** Whether the session is live, paused or ended. */
  readonly status: "ended" | "live" | "paused";
  /** When the frame was captured, in words, such as "2 seconds ago". */
  readonly capturedAtLabel?: string | undefined;
  /** What the agent is doing right now, in a short sentence. */
  readonly activity?: string | undefined;
  /** Frames per second the session is running at, shown as a whole number. Leave it out when unknown. */
  readonly frameRate?: number | undefined;
  /** Where the pointer is, in frame pixels. Needs width and height. A position outside the frame is not drawn. */
  readonly pointer?: undefined | { readonly "x": number; readonly "y": number };
  /** Who is driving: the agent, the person, or nobody. Defaults to "none". */
  readonly controlState?: "agent" | "none" | "person" | undefined;
  /** Whether to offer a button that asks to take over or hand back control. Defaults to false. */
  readonly controllable?: boolean | undefined;
  /** Whether to offer a button that asks to pause or resume the session. Defaults to false. */
  readonly pausable?: boolean | undefined;
  /** panel (default) for one session a person watches or steers; tile for one of several in a grid, with the status on the picture. On a canvas a tile is drawn as a panel. */
  readonly variant?: "panel" | "tile" | undefined;
  /** Whether this surface offers a control that asks the host for a full canvas. The control only reports the request — the host decides whether to honour it. Defaults to false. */
  readonly expandable?: boolean | undefined;
  /** How much room this surface has been given: "inline" for the normal flow, "fullscreen" when the host has placed it on a canvas of its own, where it renders wider and shows more at once. The host owns this value. Setting it does not open anything; it describes the room the surface is already in. Defaults to "inline". */
  readonly displayMode?: "fullscreen" | "inline" | undefined;
  /** Which designed state to render. Under "offline" the last frame stays visible and is marked stale. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MarkdownProps {
  /** Complete Markdown received so far, at most 100000 characters. Longer text shows the error state. */
  readonly text: string;
  /** The level a "#" heading renders at; deeper headings follow it and stop at h6. Defaults to h2. */
  readonly headingLevel?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | undefined;
  /** Which designed state to render. Streaming and offline keep the content received so far. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MatterOverviewProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MediaGalleryProps {
  /** Name of the gallery, such as "Site photographs". */
  readonly label: string;
  /** The images in the order to show them. Item ids must be unique. */
  readonly items: readonly ({ readonly "alt"?: string | undefined; readonly "dateLabel"?: string | undefined; readonly "facts"?: readonly ({ readonly "label": string; readonly "value": string })[] | undefined; readonly "height"?: number | undefined; readonly "id": string; readonly "kindLabel"?: string | undefined; readonly "largeUrl"?: string | undefined; readonly "note"?: string | undefined; readonly "rights"?: string | undefined; readonly "source"?: string | undefined; readonly "sourceUrl"?: string | undefined; readonly "status": "pending" | "ready" | "unavailable"; readonly "title": string; readonly "url"?: string | undefined; readonly "width"?: number | undefined })[];
  /** Id of the ready image shown in the larger view. Leave it empty to keep the view closed. */
  readonly openId?: string | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MedicationListProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The medications in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "dose"?: null | number | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "route"?: null | number | string | undefined; readonly "schedule"?: null | number | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MeetingAgendaProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The agenda items in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "decision"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "length"?: null | number | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MeetingBriefProps {
  /** The complete host-assembled meeting brief. Omit while loading or when no meeting is chosen. */
  readonly brief?: undefined | { readonly "agenda": readonly ({ readonly "id": string; readonly "minutes"?: number | undefined; readonly "openable"?: boolean | undefined; readonly "owner"?: string | undefined; readonly "title": string })[]; readonly "attendees": readonly ({ readonly "id": string; readonly "imageUrl"?: string | undefined; readonly "name": string; readonly "optional"?: boolean | undefined; readonly "organizer"?: boolean | undefined; readonly "response": "accepted" | "declined" | "none" | "tentative" })[]; readonly "end": string; readonly "followUps": readonly ({ readonly "done": boolean; readonly "due"?: string | undefined; readonly "id": string; readonly "openable"?: boolean | undefined; readonly "owner"?: string | undefined; readonly "text": string })[]; readonly "location"?: string | undefined; readonly "related": readonly ({ readonly "id": string; readonly "kind": string; readonly "label": string; readonly "note"?: string | undefined })[]; readonly "start": string; readonly "timeZone": string; readonly "title": string };
  /** Make open and follow-up controls inert while the host handles a request. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Loading and streaming keep the brief box under a state notice; offline keeps a known brief visible but inert. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MeetingListProps {
  /** Accessible name for this set of meetings. */
  readonly label: string;
  /** The range that was searched. Rendered in both the ready summary and the empty state. */
  readonly range: { readonly "end": string; readonly "start": string };
  /** Meetings in the requested range, in the order to display them. keys must be unique. */
  readonly meetings: readonly ({ readonly "end": string; readonly "isOrganizer": boolean; readonly "isRecurringOccurrence"?: boolean | undefined; readonly "key": string; readonly "organizerName"?: string | undefined; readonly "outcome"?: "cancelled" | "declined" | undefined; readonly "peopleToNotify"?: number | undefined; readonly "start": string; readonly "subject": string })[];
  /** Make every row’s action inert while the host resolves or confirms a request. */
  readonly disabled?: boolean | undefined;
  /** The host-provided surface state. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MembersTableProps {
  /** The people to list, each with at least an id and a name. */
  readonly members?: readonly ({ readonly "avatar"?: string | undefined; readonly "email"?: string | undefined; readonly "id": string; readonly "name": string; readonly "role"?: string | undefined; readonly "standing"?: "active" | "invited" | "suspended" | undefined })[] | undefined;
  /** Column heading over the names. Defaults to "Name". */
  readonly nameLabel?: string | undefined;
  /** Column heading over the roles. Defaults to "Role". */
  readonly roleLabel?: string | undefined;
  /** Column heading over the standings. Defaults to "Status". */
  readonly standingLabel?: string | undefined;
  /** Words on the per-row control that opens what can be done with a person. Left out, each row names itself — "Manage Ada Lovelace" — which is what a screen reader needs when every row would otherwise be called the same thing. */
  readonly menuLabel?: string | undefined;
  /** What this table is called, for a reader who cannot see the heading above it. Defaults to "People with access". */
  readonly label?: string | undefined;
  /** Which designed state to render. Use "ready" to list the people. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MenuProps {
  /** The actions to offer, in the order they should be read. */
  readonly items: readonly ({ readonly "destructive"?: boolean | undefined; readonly "disabled"?: boolean | undefined; readonly "icon"?: string | undefined; readonly "id": string; readonly "label": string })[];
  /** Whether the list is on screen. The host owns this value; the menu reports what was picked and never flips it itself. */
  readonly open: boolean;
  /** What this menu is for, read as the menu accessible name, e.g. "Workspace actions". Defaults to "Actions". */
  readonly label?: string | undefined;
  /** Optional id applied to the actual role=menu panel so a trigger can reference it with aria-controls. */
  readonly panelId?: string | undefined;
  /** Optional id of the external trigger or heading that names the actual role=menu panel. */
  readonly labelledBy?: string | undefined;
  /** Which side of the anchor the list opens on: "top", "bottom", "start" or "end", in reading order rather than in pixels. Defaults to "bottom". */
  readonly placement?: "bottom" | "end" | "start" | "top" | undefined;
  /** Which designed state to render. Use "ready" once the actions can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MessageComposerProps {
  /** Complete controlled message draft. Recipient strings remain unresolved until the host validates them. */
  readonly draft: { readonly "attachments": readonly ({ readonly "id": string; readonly "mediaType"?: string | undefined; readonly "name": string; readonly "sizeLabel"?: string | undefined })[]; readonly "body": string; readonly "bodyFormat": "formatted" | "plain"; readonly "recipients": readonly (string)[]; readonly "subject": string };
  /** Disable editing and all action requests while preserving the visible draft. */
  readonly disabled?: boolean | undefined;
  /** Whether the host is processing the latest Save draft request. */
  readonly saving?: boolean | undefined;
  /** Whether the host is processing the latest Send request. */
  readonly requestingSend?: boolean | undefined;
  /** The host-provided surface state. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MessageThreadProps {
  /** Conversation subject shown as the heading. */
  readonly subject: string;
  /** Messages oldest first; the last starts expanded. */
  readonly messages: readonly ({ readonly "attachments"?: readonly ({ readonly "key": string; readonly "kind": "archive" | "document" | "image" | "markup" | "media" | "presentation" | "spreadsheet" | "text" | "unknown"; readonly "name": string; readonly "sizeBytes": null | number })[] | undefined; readonly "bodyText"?: string | undefined; readonly "cc"?: readonly (string)[] | undefined; readonly "key": string; readonly "quotedText"?: string | undefined; readonly "senderAddress"?: string | undefined; readonly "senderName": string; readonly "sentAt"?: string | undefined; readonly "sentAtLabel": string; readonly "snippet"?: string | undefined; readonly "to"?: readonly (string)[] | undefined; readonly "unread"?: boolean | undefined })[];
  /** The draft reply awaiting a send, or null for none. */
  readonly draft?: null | { readonly "cc"?: readonly (string)[] | undefined; readonly "inReplyToKey"?: string | undefined; readonly "originalText"?: string | undefined; readonly "text": string; readonly "to"?: readonly (string)[] | undefined } | undefined;
  /** Host-evaluated recipient rule results for the draft, such as external domains or a large distribution. */
  readonly recipientWarnings?: readonly ({ readonly "detail"?: string | undefined; readonly "key": string; readonly "title": string; readonly "tone": "caution" | "info" })[] | undefined;
  /** Why the draft cannot be sent yet. Non-empty disables send and shows the reason. */
  readonly sendBlockedReason?: string | undefined;
  /** Hide reply, reply all and forward on each message. */
  readonly hideReplyActions?: boolean | undefined;
  /** Which designed state to render. Messages already received stay visible while streaming or offline. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface MeterProps {
  /** The visible and accessible name of the measurement. */
  readonly label: string;
  /** The actual quantity measured, starting at zero. */
  readonly value: number;
  /** The upper limit of the scale. Defaults to 100. */
  readonly max?: number | undefined;
  /** A complete, localized reading with units, such as “72 of 100 GB used”. */
  readonly reading?: string | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface NavItemProps {
  /** The words on the row, naming where it goes, e.g. "Inbox". It is the accessible name. */
  readonly label: string;
  /** A short decorative glyph shown before the label. It is hidden from screen readers, so never put meaning here that is not already in the label. */
  readonly icon?: string | undefined;
  /** Whether this row is the place the reader is already looking at. Exactly one row in a list should carry it. Defaults to false. */
  readonly active?: boolean | undefined;
  /** How many things are behind this row, drawn as a plain number. Omit it when there is nothing to count; a negative number shows nothing. */
  readonly count?: number | undefined;
  /** Whether the row shows that it opens something further. Decorative — it does not say whether anything is currently expanded. Defaults to false. */
  readonly chevron?: boolean | undefined;
  /** A safe address for native link semantics. Every activation is still reported to the host, which remains the sole navigation authority. */
  readonly href?: string | undefined;
  /** Which level of the sidebar this row belongs to: "rail" for the narrow icon column, "panel" for the wider titled list. Defaults to "panel". */
  readonly level?: "panel" | "rail" | undefined;
  /** Which designed state to render. Use "ready" once the row can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface NotificationPreferencesProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The notification settings in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "channel"?: null | number | string | undefined; readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly "urgency"?: null | number | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface NumberInputProps {
  /** The authoritative number supplied by the host. */
  readonly value: number;
  /** The visible and accessible name of the number field. */
  readonly label: string;
  /** Guidance shown below the label and read with the input. */
  readonly help?: string | undefined;
  /** A human-readable validation error. Leave empty while the value is accepted. */
  readonly error?: string | undefined;
  /** The smallest value the host accepts. */
  readonly min?: number | undefined;
  /** The largest value the host accepts. */
  readonly max?: number | undefined;
  /** The positive amount requested by each step control. */
  readonly step?: number | undefined;
  /** Whether the field and step controls are unavailable. */
  readonly disabled?: boolean | undefined;
  /** Whether the value can be inspected but not changed. */
  readonly readOnly?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the number can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface OptionCardsProps {
  /** What is being chosen, such as "Theme". Read as the accessible name of the group and not drawn. */
  readonly label: string;
  /** Up to twelve cards in reading order; one alone is no choice. Values must be unique. Give every card the same kind of preview. */
  readonly options: readonly ({ readonly "description"?: string | undefined; readonly "disabled"?: boolean | undefined; readonly "label": string; readonly "meta"?: string | undefined; readonly "preview"?: undefined | { readonly "arrangement": "columns" | "grid" | "rows" | "sidebar-end" | "sidebar-start" | "single"; readonly "kind": "layout" } | { readonly "colors": readonly ({ readonly "blue": number; readonly "green": number; readonly "red": number })[]; readonly "kind": "swatch" } | { readonly "kind": "image"; readonly "url": string }; readonly "value": string })[];
  /** The chosen value, set by the host. Empty when nothing is chosen. */
  readonly value: string;
  /** Whether the whole set is unavailable while its choice stays readable. Defaults to false. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the options can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface OrgDirectoryProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The directory entries in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "phone"?: null | number | string | undefined; readonly "role"?: null | number | string | undefined; readonly "status"?: null | string | undefined; readonly "team"?: null | number | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface OutputTrayProps {
  /** What this tray is, in a person’s words, e.g. "Files created". Names it for a screen reader when supplied. */
  readonly label?: string | undefined;
  /** The files this run has produced, in the order they should be offered. keys must be unique. */
  readonly items: readonly ({ readonly "artifactType": string; readonly "createdLabel"?: string | undefined; readonly "key": string; readonly "note"?: string | undefined; readonly "title": string })[];
  /** How many chips to show before the rest collapse into "+N more". Omit to show all. */
  readonly max?: number | undefined;
  /** Which designed state to render. Use "ready" once the tray can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PageHeaderProps {
  /** The quiet line above the title — where this page sits, or what kind of page it is, e.g. "Settings". Leave it out when the title says enough on its own. */
  readonly eyebrow?: string | undefined;
  /** What this page is called, in the words a person reads, e.g. "Integrations". */
  readonly title: string;
  /** Short neutral words qualifying the title, e.g. ["Draft"]. They sit inline with the title, on its baseline. They carry no colour and no status meaning — a state worth a tone is a StatusPill, and a marker worth a tone is a Badge. */
  readonly badges?: readonly (string)[] | undefined;
  /** The machine identifiers behind this page — repository, branch, run number, id. Rendered monospace because a person may have to copy one or compare it character by character. Words a person chose belong in the title or the eyebrow instead. */
  readonly meta?: readonly ({ readonly "label"?: string | undefined; readonly "value": string })[] | undefined;
  /** Which heading tag the title is rendered as: "h1" through "h6". It sets the document outline only — every level renders at the same size. Defaults to "h2"; use "h1" only when you know this page has no other one. */
  readonly headingLevel?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | undefined;
  /** Which designed state to render. Use "ready" once the title can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PaginationProps {
  /** The one-based page currently accepted and shown by the host. */
  readonly page: number;
  /** The total number of available pages. Zero renders the empty state. */
  readonly pageCount: number;
  /** How many page numbers to retain on each side of the current page. Defaults to one. */
  readonly siblingCount?: number | undefined;
  /** Which designed state to render. Loading, streaming, and offline retain known pages without enabling requests. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PatientSummaryProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PeoplePickerProps {
  /** Visible name of the picker, such as "Reviewers". */
  readonly label: string;
  /** The people chosen so far, in order. Set it after you accept an add or remove request. Ids must be unique. */
  readonly selected?: readonly ({ readonly "detail"?: string | undefined; readonly "id": string; readonly "imageUrl"?: string | undefined; readonly "name": string })[] | undefined;
  /** People matching the request named by resultsRequestId. Give disabledReason to show someone who cannot be added. Ids must be unique. */
  readonly results?: readonly ({ readonly "detail"?: string | undefined; readonly "disabledReason"?: string | undefined; readonly "id": string; readonly "imageUrl"?: string | undefined; readonly "name": string })[] | undefined;
  /** The requestId from the query event that results answers. Use 0 for results offered before anything is typed. */
  readonly resultsRequestId?: number | undefined;
  /** Whether more than one person may be chosen. Defaults to true. When false, choosing asks to replace the current person. */
  readonly multiple?: boolean | undefined;
  /** The most people allowed. Once reached, the input stops searching and says why. */
  readonly max?: number | undefined;
  /** Hint shown in the empty input, e.g. "Search by name or email". */
  readonly placeholder?: string | undefined;
  /** Whether the host is still searching. The picker says "Searching" until results arrive. */
  readonly busy?: boolean | undefined;
  /** Whether the host prevents searching, adding and removing. */
  readonly disabled?: boolean | undefined;
  /** Designed state of the control, independent of any one search. Loading and streaming keep the field box; offline keeps the chosen people visible but inert. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PersonProfileProps {
  /** Opaque id of this person, returned in every event. */
  readonly personId: string;
  /** The person's display name. */
  readonly name: string;
  /** Their job title. */
  readonly jobTitle?: string | undefined;
  /** Their department. Shown when expanded. */
  readonly department?: string | undefined;
  /** Their email address, shown as plain text when expanded. */
  readonly email?: string | undefined;
  /** Where their picture lives. Initials show when absent or broken. */
  readonly imageUrl?: string | undefined;
  /** Whether they are around: available, busy, do-not-disturb, away, offline, or unknown. */
  readonly presence?: "available" | "away" | "busy" | "do-not-disturb" | "offline" | "unknown" | undefined;
  /** compact for a list row; expanded (default) for a detail panel. */
  readonly variant?: "compact" | "expanded" | undefined;
  /** Contact buttons in order, each an opaque action and a label. */
  readonly contactActions?: readonly ({ readonly "action": string; readonly "label": string })[] | undefined;
  /** Management chain, nearest manager first. */
  readonly managers?: readonly ({ readonly "id": string; readonly "jobTitle"?: string | undefined; readonly "name": string })[] | undefined;
  /** Groups and teams they belong to. */
  readonly memberships?: readonly ({ readonly "id": string; readonly "name": string })[] | undefined;
  /** How many memberships show before "+N". Defaults to 4. */
  readonly maxMemberships?: number | undefined;
  /** Items this person recently shared, newest first. */
  readonly recentItems?: readonly ({ readonly "id": string; readonly "source"?: string | undefined; readonly "title": string })[] | undefined;
  /** Which designed state to render. Use "ready" once the person is known. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PolicyAcknowledgmentProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PopoverProps {
  /** Whether the panel is on screen. The host owns this value; the popover reports a dismissal request and never flips it itself. */
  readonly open: boolean;
  /** What this panel is about, read as its accessible name, e.g. "Filter by owner". Without one the panel is an unnamed box and its contents speak for themselves. */
  readonly heading?: string | undefined;
  /** Which side of the anchor the panel opens on: "top", "bottom", "start" or "end", in reading order rather than in pixels. Preferred side flips or shifts to remain visible. Defaults to "bottom". */
  readonly placement?: "bottom" | "end" | "start" | "top" | undefined;
  /** Whether a person may ask to close this panel. When true, Escape, a press outside and a Close control each report Dismissed. Defaults to false. */
  readonly dismissible?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the panel can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PortfolioOverviewProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The initiatives in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "investment"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "outcome"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PresenceStackProps {
  /** The people here now, in the order to show them. Ids must be unique. An empty list draws nothing. */
  readonly people: readonly ({ readonly "detail"?: string | undefined; readonly "id": string; readonly "imageUrl"?: string | undefined; readonly "name": string })[];
  /** How many avatars show before "+N". Defaults to 3. */
  readonly visibleCount?: number | undefined;
  /** Avatar size in the stack. Defaults to "md". */
  readonly size?: "lg" | "md" | "sm" | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PrivilegeBannerProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ProcessMapProps {
  /** Accessible process name. */
  readonly label: string;
  /** Steps in reading order with unique identifiers. */
  readonly steps: readonly ({ readonly "description"?: string | undefined; readonly "id": string; readonly "label": string; readonly "source"?: undefined | { readonly "id": string; readonly "label": string } })[];
  /** Offer buttons that request opening the evidence in the host. Defaults to false. */
  readonly interactive?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ProductionBoardProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ProgressProps {
  /** What is being measured, e.g. "Copying your SharePoint files". Shown above the bar and read aloud as its name. Maximum 160 characters. */
  readonly label: string;
  /** How much of the work is done, on the same scale as max. Pass null (or leave it out) when that is genuinely unknown: the bar then announces itself as indeterminate rather than reporting zero. Defaults to null. */
  readonly value?: null | number | undefined;
  /** What counts as finished, e.g. 100 for a percentage or 12 for a file count. Must be finite and greater than zero. Defaults to 100. */
  readonly max?: number | undefined;
  /** How thick the bar is: "sm" inside dense chrome, "md" inside a card, "lg" for a whole surface. Defaults to "md". */
  readonly size?: "lg" | "md" | "sm" | undefined;
  /** Which colour role the measure speaks in. Use "danger" when the figure itself is bad news, e.g. storage running out. Defaults to "neutral". */
  readonly tone?: "danger" | "neutral" | "primary" | "success" | "warning" | undefined;
  /** Whether to print the percentage beside the label. It is hidden while the bar is indeterminate, because there is no figure to print. Defaults to false. */
  readonly showValue?: boolean | undefined;
  /** Which designed state to render. Use "ready" while the work is running. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ProjectStatusProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PromptComposerProps {
  /** The text currently in the box. */
  readonly value: string;
  /** The box"s accessible name, e.g. "Message". Carried by the control itself, because a label drawn by anything around it cannot name this one. Defaults to "Message". */
  readonly label?: string | undefined;
  /** An example of what belongs here, e.g. "Ask about this workspace". Never a substitute for the label. */
  readonly placeholder?: string | undefined;
  /** Whether what was last submitted is still being worked on. The send control keeps its words and stays reachable; further attempts are ignored. Defaults to false. */
  readonly busy?: boolean | undefined;
  /** Whether the box is out of action entirely — not focusable and not editable. */
  readonly disabled?: boolean | undefined;
  /** The longest value accepted, in characters. Use 0 to leave it unlimited. */
  readonly maxlength?: number | undefined;
  /** The words on the control that submits, e.g. "Send". Defaults to "Send". */
  readonly sendLabel?: string | undefined;
  /** One quiet line under the box, e.g. "Answers can be wrong. Check anything that matters." Kept to a single line; leave it empty when there is nothing to say. */
  readonly disclaimer?: string | undefined;
  /** Which designed state to render. Use "ready" once the box can be written in. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface PunchListProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface QuickPromptChipsProps {
  /** The chips to offer, in the order they should be read. At most 24, with unique keys. */
  readonly chips: readonly ({ readonly "key": string; readonly "label": string; readonly "steps": readonly ({ readonly "label": string; readonly "prompt": string })[] })[];
  /** What the row is, in a person's words, e.g. "Quick prompts". Names it for a screen reader. */
  readonly label?: string | undefined;
  /** How many chips to show before the rest collapse into "+N more". Omit to show all. */
  readonly max?: number | undefined;
  /** Make every chip inert while the host is mediating an already-pressed chip. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the chips can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface RadioGroupProps {
  /** The shared form name that binds these options into one group, e.g. "briefing-depth". */
  readonly name: string;
  /** The question these options answer. Read as the group"s accessible name, so give it the same words as the wrapping Field"s label. */
  readonly label: string;
  /** At most 100 options, in reading order. Values must be unique. */
  readonly options: readonly ({ readonly "description"?: string | undefined; readonly "disabled"?: boolean | undefined; readonly "label": string; readonly "value": string; readonly "visual"?: undefined | { readonly "colors": readonly ({ readonly "blue": number; readonly "green": number; readonly "red": number })[]; readonly "kind": "swatch" } | { readonly "font"?: "geometric" | "humanist" | "mono" | "serif" | "system" | undefined; readonly "kind": "text"; readonly "scale"?: "lg" | "md" | "sm" | "xl" | undefined; readonly "text": string } })[];
  /** The picked value. Empty until a person has answered. */
  readonly value: string;
  /** Whether the options stack down the surface ("vertical") or run across it ("horizontal"). Defaults to "vertical". */
  readonly orientation?: "horizontal" | "vertical" | undefined;
  /** Which designed state to render. Use "ready" once the options can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ReasoningPanelProps {
  /** Visible and accessible name for this explanation, e.g. "Why this is recommended". */
  readonly label: string;
  /** Concise human-readable explanation that remains visible while detail is collapsed. */
  readonly summary: string;
  /** Optional shareable assumptions, evidence, and trade-offs. Never private chain-of-thought or raw traces. */
  readonly detail?: string | undefined;
  /** Host-controlled disclosure state for the optional rationale detail. */
  readonly open?: boolean | undefined;
  /** Which designed state to render. Streaming and offline retain the rationale received so far. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface RecordEditorProps {
  /** Complete bounded record with current and original field values. The host retains identity and persistence. */
  readonly record: { readonly "fields": readonly ({ readonly "hint"?: string | undefined; readonly "id": string; readonly "kind": "choice"; readonly "label": string; readonly "options": readonly ({ readonly "label": string; readonly "value": string })[]; readonly "originalValue": string; readonly "required"?: boolean | undefined; readonly "value": string } | { readonly "hint"?: string | undefined; readonly "id": string; readonly "kind": "date"; readonly "label": string; readonly "originalValue": string; readonly "required"?: boolean | undefined; readonly "value": string } | { readonly "hint"?: string | undefined; readonly "id": string; readonly "kind": "multiline"; readonly "label": string; readonly "originalValue": string; readonly "required"?: boolean | undefined; readonly "value": string } | { readonly "hint"?: string | undefined; readonly "id": string; readonly "kind": "number"; readonly "label": string; readonly "maximum"?: number | undefined; readonly "minimum"?: number | undefined; readonly "originalValue": string; readonly "required"?: boolean | undefined; readonly "value": string } | { readonly "hint"?: string | undefined; readonly "id": string; readonly "kind": "text"; readonly "label": string; readonly "originalValue": string; readonly "required"?: boolean | undefined; readonly "value": string })[]; readonly "id": string; readonly "subtitle"?: string | undefined; readonly "title": string; readonly "type": string };
  /** Disable field selection and editing while the host is processing or after confirmation. */
  readonly disabled?: boolean | undefined;
  /** The host-provided surface state. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface RecordHeaderProps {
  /** The eyebrow text: what kind of thing this is, e.g. "Selected file". Optional — omit or pass an empty string for no eyebrow. */
  readonly label?: string | undefined;
  /** What this record is, in a person's words. The header's accessible name starts here. */
  readonly title: string;
  /** The short mark drawn in the leading tile: a kind code, initials, or a glyph. */
  readonly leading?: string | undefined;
  /** The full words the leading mark abbreviates. Read aloud in place of the mark. */
  readonly leadingLabel?: string | undefined;
  /** A short qualifier: who it is from, where it came from, when. */
  readonly meta?: string | undefined;
  /** Where this record's own work has got to, in a word or two, e.g. "Ready to file". */
  readonly statusLabel?: string | undefined;
  /** The trailing action's visible words, e.g. "Open in SharePoint". The button is drawn only when this is set. */
  readonly actionLabel?: string | undefined;
  /** Whether the trailing action is a disabled native button that cannot activate. Defaults to false. */
  readonly actionDisabled?: boolean | undefined;
  /** Which semantic heading to render for the title: "2" for h2 or "3" for h3. Omit it to preserve the original non-heading span. */
  readonly headingLevel?: "2" | "3" | undefined;
  /** Which designed state to render. Use "ready" once the record can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface RecordListProps {
  /** Accessible name for this set of results. */
  readonly label: string;
  /** Records in the exact order the host wants them read. ids must be unique. */
  readonly records: readonly ({ readonly "id": string; readonly "kind"?: string | undefined; readonly "meta"?: string | undefined; readonly "note"?: string | undefined; readonly "title": string; readonly "tone"?: "danger" | "info" | "neutral" | "success" | "warning" | undefined })[];
  /** Whether opening a record also highlights it as the one currently selected. Defaults to false. */
  readonly selectable?: boolean | undefined;
  /** Host-supplied words for the empty state, e.g. a specific "no results for …" line. Optional. */
  readonly emptyNote?: string | undefined;
  /** Which designed state to render. Use "ready" once the list can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface RelationshipMapProps {
  /** Name of the map, such as "Water network links". */
  readonly label: string;
  /** Id of the record in the middle. It must be one of records. */
  readonly centerId: string;
  /** The records the links name, including the one in the middle. Record ids must be unique. */
  readonly records: readonly ({ readonly "id": string; readonly "kindLabel"?: string | undefined; readonly "summary"?: string | undefined; readonly "title": string })[];
  /** Typed links between records. */
  readonly links: readonly ({ readonly "fromId": string; readonly "label": string; readonly "toId": string })[];
  /** "map" to draw the two sides, or "list" to read every link as a sentence. Defaults to "map". */
  readonly view?: "list" | "map" | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface RenderedPageViewerProps {
  /** Up to 128 host-rendered page, slide, or image previews with unique ids. */
  readonly pages: readonly ({ readonly "description"?: string | undefined; readonly "id": string; readonly "imageUrl"?: string | undefined; readonly "kind": "image" | "page" | "slide"; readonly "label": string })[];
  /** One-based page currently accepted by the host. */
  readonly page: number;
  /** Overview or readable inspect view currently accepted by the host. */
  readonly view: "inspect" | "overview";
  /** Plain-text revision identifier currently accepted by the host. */
  readonly acceptedRevision?: string | undefined;
  /** Whether the accepted revision is current, updating, or failed. */
  readonly updateStatus: "accepted" | "failed" | "updating";
  /** Disable page and view requests. */
  readonly disabled?: boolean | undefined;
  /** Host-provided surface state. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
  /** Whether this surface offers a control that asks the host for a full canvas. The control only reports the request — the host decides whether to honour it. Defaults to false. */
  readonly expandable?: boolean | undefined;
  /** How much room this surface has been given: "inline" for the normal flow, "fullscreen" when the host has placed it on a canvas of its own, where it renders wider and shows more at once. The host owns this value. Setting it does not open anything; it describes the room the surface is already in. Defaults to "inline". */
  readonly displayMode?: "fullscreen" | "inline" | undefined;
}

export interface ResearchBriefProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The research notes in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "source"?: null | number | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ResizeHandleProps {
  /** How wide the pane this handle resizes is right now, in pixels. The host owns this number; the handle renders it, reports the width a person asks for, and never keeps a copy. */
  readonly value: number;
  /** What this handle resizes, read aloud as the separator's name, e.g. "Resize the sidebar". A drag handle with no name is one assistive technology cannot describe. */
  readonly label: string;
  /** Which side of the handle the pane it resizes sits on: "leading" when that pane comes before the handle and grows rightward, "trailing" when it follows and grows leftward. The arrow keys reverse with it. Defaults to "leading". */
  readonly edge?: "leading" | "trailing" | undefined;
  /** The narrowest the pane may be dragged, in pixels, and where Home lands. Defaults to 160. */
  readonly min?: number | undefined;
  /** The widest the pane may be dragged, in pixels, and where End lands. Defaults to 640. */
  readonly max?: number | undefined;
  /** Which designed state to render. Use "ready" once the pane has a width. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface RichComposerProps {
  /** The controlled draft as sanitized HTML. The host supplies it already sanitized; this component reports edits back the same way. A value that matches what this component last reported is left alone; a value that differs replaces the draft (a host-initiated reset). */
  readonly html: string;
  /** The draft"s accessible name. Carried by the control itself. Defaults to "Message". */
  readonly label?: string | undefined;
  /** Whether the draft is out of action entirely — not focusable and not editable. */
  readonly disabled?: boolean | undefined;
  /** Whether what was last submitted is still being worked on. Ctrl+Enter is ignored while true; the draft stays editable. Defaults to false. */
  readonly busy?: boolean | undefined;
  /** The most visible (non-markup) characters accepted from a paste or drop. Use 0 to leave it unlimited. Typing past this is not blocked; it is the host"s to enforce at submit. */
  readonly maxVisibleLength?: number | undefined;
  /** One host-composed line such as "120 of 4,000 characters". Wired to the draft with `aria-describedby`. Leave empty to show no count. */
  readonly countCopy?: string | undefined;
  /** Which designed state to render. Use "ready" once the draft can be written in. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface RiskBadgeProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface RoutePlanProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The stops in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly "window"?: null | number | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SafetyChecklistProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ScheduleGridProps {
  /** Accessible name, e.g. "Availability for Friday". */
  readonly label: string;
  /** Host-calculated free/busy rows, slot layout and suggested times. Omit while loading or when there is nobody to compare. */
  readonly schedule?: undefined | { readonly "attendees": readonly ({ readonly "availability": readonly ("busy" | "free" | "oof" | "tentative" | "unknown")[]; readonly "id": string; readonly "imageUrl"?: string | undefined; readonly "name": string; readonly "workingHours"?: undefined | { readonly "endMinute": number; readonly "startMinute": number } })[]; readonly "durationMinutes": number; readonly "selectedSuggestionId"?: string | undefined; readonly "slotMinutes": 15 | 30 | 60; readonly "start": string; readonly "suggestions": readonly ({ readonly "confidence"?: number | undefined; readonly "conflictCount": number; readonly "end": string; readonly "id": string; readonly "start": string; readonly "statusDetail"?: string | undefined })[]; readonly "timeZone": string };
  /** Make suggestion and slot selection inert while the host handles a request. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Loading and streaming keep the grid box under a state notice; offline keeps a known schedule visible but inert. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SearchProgressProps {
  /** What is running, in a person's words, e.g. "Searching Microsoft 365". Maximum 240 characters. */
  readonly activity: string;
  /** Where the stage has got to: "running" while it is still in flight, or "completed", "failed", "timed_out", or "cancelled" once it ends. Each terminal value renders with its own shape and words. */
  readonly outcome: "cancelled" | "completed" | "failed" | "running" | "timed_out";
  /** A host-declared qualifier, e.g. which places are being searched, or what to do next after a failure. Falls back to a built-in honest next step when omitted. Maximum 160 characters. */
  readonly detail?: string | undefined;
  /** How long the stage has been running or took, in seconds, read fresh on every render. Pass null (or leave it out) when unknown — this element never counts its own clock. Defaults to null. */
  readonly elapsedSeconds?: null | number | undefined;
  /** Whether a Stop control is offered. Shown only while "outcome" is "running"; ignored once the stage has ended. Defaults to false. */
  readonly cancellable?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the stage can be named. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SectionProps {
  /** Accessible region name. Omit for a section that does not need to be a navigation landmark. */
  readonly label?: string | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SectionIndexProps {
  /** Accessible name of the navigation, such as "On this page". */
  readonly label: string;
  /** Groups in page order, with at most 100 sections between them. Section ids are unique across the index. */
  readonly groups: readonly ({ readonly "label"?: string | undefined; readonly "sections": readonly ({ readonly "count"?: number | undefined; readonly "id": string; readonly "label": string })[] })[];
  /** The section being read now, set by the host as the page scrolls. Empty when none is. */
  readonly currentId?: string | undefined;
  /** Which designed state to render. Use "ready" once the sections are known. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SegmentedControlProps {
  /** What is being chosen, such as "Time range". Read as the accessible name of the group and not drawn. */
  readonly label: string;
  /** Up to six options in reading order; one alone is no choice. Values must be unique. */
  readonly options: readonly ({ readonly "count"?: number | undefined; readonly "disabled"?: boolean | undefined; readonly "label": string; readonly "value": string })[];
  /** The chosen value, set by the host. Empty when nothing is chosen. */
  readonly value: string;
  /** Height of the strip: "md" by default, "sm" for a dense toolbar. */
  readonly size?: "md" | "sm" | undefined;
  /** Whether the options share the full width of the container. Defaults to false. */
  readonly stretch?: boolean | undefined;
  /** Whether the whole strip is unavailable while its choice stays readable. Defaults to false. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the options can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SelectProps {
  /** The rows to offer, in the order they should be read. */
  readonly options: readonly ({ readonly "disabled"?: boolean | undefined; readonly "label": string; readonly "value": string })[];
  /** The picked value, or an array of picked values when multiple is set. */
  readonly value: readonly (string)[] | string;
  /** The control"s accessible name, e.g. "Owning team". Give it the same words as the wrapping Field"s label. */
  readonly label: string;
  /** The words shown while nothing is picked yet, e.g. "Choose a team". Ignored when multiple is set, and never a substitute for the label. */
  readonly placeholder?: string | undefined;
  /** Let a person pick more than one row. The reported value becomes an array. */
  readonly multiple?: boolean | undefined;
  /** How large the control is: "sm", "md" or "lg". Defaults to "md". */
  readonly size?: "lg" | "md" | "sm" | undefined;
  /** Whether the list is out of action entirely — not focusable and not pickable. */
  readonly disabled?: boolean | undefined;
  /** Whether the current pick has been rejected. Put the reason in the Field"s error. */
  readonly invalid?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the choices can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SendCardProps {
  /** mail (Outlook) or teams. Teams hides Cc, Bcc, subject and attachments. */
  readonly channel: "mail" | "teams";
  /** editing, sending, sent, refused (edit again), or dismissed. */
  readonly phase: "dismissed" | "editing" | "refused" | "sending" | "sent";
  /** Small label above the heading, in the surface's own voice. */
  readonly kicker: string;
  /** Shown when there is no subject lane (the Teams target line). */
  readonly heading: string;
  /** The mail subject. Ignored for Teams, which renders heading instead. */
  readonly subject: string;
  /** Resolved To recipients. */
  readonly to: readonly ({ readonly "address": string; readonly "displayName"?: string | undefined; readonly "status": "inside" | "outside" | "unchecked" })[];
  /** Resolved Cc recipients. Always empty outside mail. */
  readonly cc: readonly ({ readonly "address": string; readonly "displayName"?: string | undefined; readonly "status": "inside" | "outside" | "unchecked" })[];
  /** Resolved Bcc recipients, rendered in their own group and never merged into To or Cc. Always empty outside mail. */
  readonly bcc: readonly ({ readonly "address": string; readonly "displayName"?: string | undefined; readonly "status": "inside" | "outside" | "unchecked" })[];
  /** The immutable thread this message replies to, or null for a new message. Locks To, Cc and the subject. */
  readonly replyOrigin: null | { readonly "label": string };
  /** Whether the host authored the body as plain or formatted source. Always rendered as text. */
  readonly bodyFormat: "formatted" | "plain";
  /** The message body. Editable while editing or refused. */
  readonly body: string;
  /** The most characters the body may carry. */
  readonly bodyMaxLength?: number | undefined;
  /** Host-owned, read-only attachment metadata. Always empty outside mail. */
  readonly attachments: readonly ({ readonly "id": string; readonly "name": string; readonly "problem"?: string | undefined; readonly "sizeLabel"?: string | undefined })[];
  /** A warning or blocking notice shown above the footer, or null for none. */
  readonly banner: null | { readonly "text": string; readonly "tone": "blocked" | "warning" };
  /** Status text carried through the lifecycle, such as "Sent". Empty string for none. */
  readonly statusCopy: string;
  /** Docked at the foot of a column: no shell chrome, fills the parent height. */
  readonly docked: boolean;
  /** The host-provided surface state. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SeparatorProps {
  /** Which way the rule runs: "horizontal" between stacked sections, "vertical" between items side by side in a row. Defaults to "horizontal". */
  readonly orientation?: "horizontal" | "vertical" | undefined;
  /** The words sitting in the break, e.g. "or" or "Earlier today". Leave it out for a plain rule. Read aloud as the name of the break. */
  readonly label?: string | undefined;
  /** Which designed state to render. Use "ready" to draw the break itself. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ShipmentTrackerProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SimpleGridProps {
  /** Column strategy: "auto-fit" (the responsive default), or a fixed "1", "2", "3", or "4" columns. */
  readonly columns?: "1" | "2" | "3" | "4" | "auto-fit" | undefined;
  /** Space between rows and columns: "1" (4px) through "6" (32px), or "none". Defaults to "4" (16px). */
  readonly gap?: "1" | "2" | "3" | "4" | "5" | "6" | "none" | undefined;
  /** Which designed state to render. Use "ready" to arrange the slotted items. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SkeletonProps {
  /** How many placeholder rows to draw, matching the rows the real content will take. Must be an integer from 1 through 12. Defaults to 3. */
  readonly lines?: number | undefined;
  /** What the content will be: "text" for prose, "block" for a card or image, "circle" for an avatar. Defaults to "text". */
  readonly shape?: "block" | "circle" | "text" | undefined;
  /** Which designed state to render. Use "ready" while the content is on its way. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SliderProps {
  /** Visible words naming what the range adjusts, e.g. "Briefing length". */
  readonly label: string;
  /** Current host-confirmed value. User gestures never mutate it locally. */
  readonly value: number;
  /** Lowest allowed value. Must be less than max. */
  readonly min: number;
  /** Highest allowed value. Must be greater than min. */
  readonly max: number;
  /** Native movement increment. Must be greater than zero. */
  readonly step: number;
  /** Human-readable current value announced instead of the bare number, e.g. "About 30 minutes". */
  readonly valueText?: string | undefined;
  /** Whether the range is out of action entirely. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the confirmed value and limits are known. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SortableListProps {
  /** Accessible name of the list, such as "Launch priorities". */
  readonly label: string;
  /** Items in their current order, first to last. Item ids must be unique. */
  readonly items: readonly ({ readonly "detail"?: string | undefined; readonly "id": string; readonly "locked"?: boolean | undefined; readonly "lockedReason"?: string | undefined; readonly "statusLabel"?: string | undefined; readonly "title": string })[];
  /** Show the position number of each item. Defaults to false. */
  readonly numbered?: boolean | undefined;
  /** Switch reordering off while keeping the order readable. Defaults to false. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Reordering is only offered while ready. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SourceChipsProps {
  /** What this answer read, in the order it should be offered. */
  readonly sources: readonly ({ readonly "id": string; readonly "kind": string; readonly "label": string; readonly "note"?: string | undefined; readonly "url"?: string | undefined })[];
  /** What the row is, in a person's words, e.g. "Read from". Names it for a screen reader. */
  readonly label?: string | undefined;
  /** How many chips to show before the rest collapse into "+N more". Omit to show all. */
  readonly max?: number | undefined;
  /** Which designed state to render. Use "ready" once the sources can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SpacerProps {
  /** Dimension in which space is reserved: "inline" for a row or "block" for a column. Defaults to "inline". */
  readonly axis?: "block" | "inline" | undefined;
  /** Minimum reserved space: "none", or token step "1" (4px) through "6" (32px). Defaults to "none". */
  readonly size?: "1" | "2" | "3" | "4" | "5" | "6" | "none" | undefined;
  /** Whether to absorb available room in a surrounding flex layout. Defaults to true; set false for fixed space. */
  readonly grow?: boolean | undefined;
  /** Which designed state to render. Use "ready" for the empty layout item. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SpinnerProps {
  /** What is being waited for, e.g. "Checking your Microsoft 365 connection". Shown beside the dots and read aloud. Must not be blank. */
  readonly label: string;
  /** How large the indicator is: "sm" beside a line of text, "md" inside a card, "lg" for a whole surface. Defaults to "md". */
  readonly size?: "lg" | "md" | "sm" | undefined;
  /** Which designed state to render. Use "ready" while the work is running. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SplitShellProps {
  /** How wide the primary pane is right now, in pixels. The host owns this number; the shell renders it, reports the width a person drags to, and stores nothing. */
  readonly primaryWidth: number;
  /** The narrowest the primary pane may be dragged, in pixels, and where Home lands. Defaults to 160. */
  readonly min?: number | undefined;
  /** The widest the primary pane may be dragged, in pixels, and where End lands. Defaults to 640. */
  readonly max?: number | undefined;
  /** Whether the primary pane is showing as a fixed icon rail instead of at its full width. The host owns this; the shell reports the request and never flips it. Defaults to false. */
  readonly collapsed?: boolean | undefined;
  /** How wide the icon rail is while collapsed, in pixels. Fixed on purpose — a rail a person can drag to 90px is too narrow to label and too wide to be a rail. Defaults to 68. */
  readonly collapsedWidth?: number | undefined;
  /** Which side of the seam the primary pane sits on: "leading" when it comes first and grows rightward, "trailing" when it comes last and grows leftward. Defaults to "leading". */
  readonly handleEdge?: "leading" | "trailing" | undefined;
  /** What the seam resizes, read aloud as its name, e.g. "Resize the sidebar". Defaults to "Resize the panel", which is worth replacing whenever the surface has a name for the pane. */
  readonly handleLabel?: string | undefined;
  /** Which designed state to render. Use "ready" once both panes have content. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface StackProps {
  /** Which way the items run: "column" down the page, "row" across it. Defaults to "column". */
  readonly direction?: "column" | "row" | undefined;
  /** How far apart, as a step on the space scale: "1" (4px) through "6" (32px), or "none". Defaults to "4" (16px). Every step tracks density, so a compact surface tightens all of them at once. */
  readonly gap?: "1" | "2" | "3" | "4" | "5" | "6" | "none" | undefined;
  /** Where items sit across the axis they do not run along: "start", "center", "end", "stretch" or "baseline". Defaults to "stretch", which makes a column of items the same width as each other. */
  readonly align?: "baseline" | "center" | "end" | "start" | "stretch" | undefined;
  /** How spare room along the running axis is shared out: "start", "center", "end", "between" or "around". Defaults to "start". Use "between" to push the last item of a row out to the far edge. */
  readonly justify?: "around" | "between" | "center" | "end" | "start" | undefined;
  /** Whether a row that runs out of room continues onto another line instead of squeezing its items. Defaults to false. */
  readonly wrap?: boolean | undefined;
  /** Which designed state to render. Use "ready" to arrange the items themselves. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface StatePanelProps {
  /** Accessible name for this record, e.g. "Shared state". */
  readonly label: string;
  /** The current rows, in reading order. ids must be unique. */
  readonly fields: readonly ({ readonly "change"?: "added" | "changed" | "removed" | "unchanged" | undefined; readonly "conflict"?: boolean | undefined; readonly "id": string; readonly "path": string; readonly "value": string })[];
  /** Recent changes, newest first. Empty hides the history disclosure entirely. */
  readonly changes: readonly ({ readonly "at": string; readonly "change": "added" | "changed" | "removed" | "unchanged"; readonly "id": string; readonly "path": string; readonly "summary"?: string | undefined })[];
  /** Why a change was refused, in words. Empty string means nothing was refused. Name the revision that was expected and the one the state holds. */
  readonly conflict: string;
  /** Which designed state to render. Loading, streaming and offline retain the record. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface StatTileProps {
  /** What this figure measures, e.g. "Unbilled backlog". */
  readonly label: string;
  /** The figure. A number is formatted for reading; pass a string only when it is already formatted. */
  readonly value: number | string;
  /** What the figure is counted in, e.g. "USD" or "days". */
  readonly unit?: string | undefined;
  /** Change against the prior period, as a percentage. */
  readonly delta?: number | undefined;
  /** Whether a rise is good news. Set "up-is-bad" for churn, cost, or days outstanding. */
  readonly polarity?: "neutral" | "up-is-bad" | "up-is-good" | undefined;
  /** What the delta is measured against, e.g. "vs. last quarter". */
  readonly caption?: string | undefined;
  /** Recent values, oldest first. Drawn as a sparkline so the figure is not a naked point in time. */
  readonly trend?: readonly (number)[] | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface StatusPillProps {
  /** The status in a person"s words, e.g. "Needs attention". Always shown. */
  readonly label: string;
  /** Which colourway to carry: neutral, info, success, warning, or danger. Defaults to neutral. */
  readonly tone?: "danger" | "info" | "neutral" | "success" | "warning" | undefined;
  /** Which designed state to render. Use "ready" once the status is known. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface StepperProps {
  /** At most 100 steps, in the order they are worked through. ids must be unique. */
  readonly steps: readonly ({ readonly "id": string; readonly "label": string; readonly "status"?: "current" | "done" | "pending" | undefined })[];
  /** The id of the step being asked now. Wins over any status a step carries. */
  readonly current: string;
  /** Which designed state to render. Use "ready" once the steps can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface StreamingTextProps {
  /** Accessible and visible name for this response, e.g. "Research summary". */
  readonly label: string;
  /** Complete host-owned plain-text response received so far. HTML is displayed as text, never executed. */
  readonly text: string;
  /** Which designed state to render. Streaming and offline retain the response received so far. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SuggestedActionsProps {
  /** Up to four pressable next-message suggestions. Empty or absent renders an invitation. */
  readonly suggestions: readonly ({ readonly "alternativeFor"?: string | undefined; readonly "key": string; readonly "label": string; readonly "prompt": string })[];
  /** Disable every chip while an exchange is in flight, exactly as the composer is. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface SurfaceShellProps {
  /** Which designed state to render. Use "ready" to show your own content. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
  /** How the host presents this surface: inline in the transcript, fullscreen, or picture-in-picture. */
  readonly displayMode: "fullscreen" | "inline" | "pip";
  /** Name of the tool call driving this surface, when known. Shown in the loading and streaming state copy. */
  readonly toolName?: string | undefined;
  /** A specific detail line for the current state, such as why a tool call was cancelled. Replaces the built-in detail copy. */
  readonly stateDetail?: string | undefined;
}

export interface TabsProps {
  /** At most 100 views, in reading order. ids must be unique. */
  readonly tabs: readonly ({ readonly "badge"?: string | undefined; readonly "id": string; readonly "label": string })[];
  /** The id of the view currently on screen. An unknown id falls back to the first. */
  readonly current: string;
  /** What the views are of, e.g. "Run details", announced as the name of the strip and not drawn. Set it whenever a page has more than one strip. Defaults to "Views". */
  readonly label?: string | undefined;
  /** Which idiom the strip is drawn in: "line" for an underlined page-level nav strip, "pill" for a compact segmented group inside a card. Defaults to "line". */
  readonly variant?: "line" | "pill" | undefined;
  /** Which designed state to render. Use "ready" once the views can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TagProps {
  /** The word or short phrase this tag files the thing under, e.g. "Power BI". */
  readonly label: string;
  /** How much weight the tag carries: "solid" on a plain surface, "subtle" by default, "outline" on a surface that already has a fill. Defaults to "subtle". */
  readonly variant?: "outline" | "solid" | "subtle" | undefined;
  /** How large the tag is drawn: "sm" for a dense row beside a value, "md" otherwise. Defaults to "md". */
  readonly size?: "md" | "sm" | undefined;
  /** Which designed state to render. Use "ready" once the label can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TaskEditorProps {
  /** Bounded business task board. Task and checklist ids must be unique. */
  readonly board: { readonly "label": string; readonly "tasks": readonly ({ readonly "checklist"?: readonly ({ readonly "completed": boolean; readonly "id": string; readonly "label": string })[] | undefined; readonly "dueDate"?: null | string | undefined; readonly "id": string; readonly "ownerId"?: null | string | undefined; readonly "status": "blocked" | "completed" | "inProgress" | "notStarted"; readonly "title": string })[] };
  /** Available owners. Owner ids must be unique. */
  readonly owners: readonly ({ readonly "id": string; readonly "label": string })[];
  /** Host-selected task id. Empty selects the first task for display. */
  readonly selectedTaskId: string;
  /** Prevent editing while the host is saving or after confirmation. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TaskListProps {
  /** Accessible name for this set of agent work. */
  readonly label: string;
  /** Tasks in the exact order the host wants them read. ids must be unique. */
  readonly tasks: readonly ({ readonly "assignee"?: string | undefined; readonly "description"?: string | undefined; readonly "id": string; readonly "progress"?: number | undefined; readonly "status"?: "blocked" | "completed" | "current" | "pending" | undefined; readonly "title": string })[];
  /** Stable id of the one active task. Wins over task-level current statuses. */
  readonly current: string;
  /** Designed surface state. Streaming retains tasks and announces only fresh changes. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TerminalOutputProps {
  /** Accessible name for the output region. */
  readonly label?: string | undefined;
  /** Number of the first loaded line. */
  readonly firstLine?: number | undefined;
  /** Loaded lines, in order. Set failure for a line that reports an error. */
  readonly lines?: readonly ({ readonly "failure"?: boolean | undefined; readonly "text": string })[] | undefined;
  /** Status of output delivery. */
  readonly state?: "empty" | "error" | "loading" | "offline" | "ready" | "streaming" | undefined;
}

export interface TextProps {
  /** The paragraph to display, up to 600 characters. */
  readonly text: string;
  /** Choose muted for supporting copy. Defaults to default. */
  readonly tone?: "default" | "muted" | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TextareaProps {
  /** Visible and accessible name for the response box. */
  readonly label: string;
  /** Optional guidance read with the control. */
  readonly help?: string | undefined;
  /** Host-produced validation message. Leave empty while the current value is valid. */
  readonly error?: string | undefined;
  /** Authoritative plain-text value supplied by the host. */
  readonly value: string;
  /** Optional example input. Never use it instead of a label. */
  readonly placeholder?: string | undefined;
  /** Visible rows from 2 through 20. Defaults to 4. */
  readonly rows?: number | undefined;
  /** Whether the host requires a non-empty response. */
  readonly required?: boolean | undefined;
  /** Longest proposed response, from 1 through 100000 characters. Use 0 for unlimited. Defaults to 4000. */
  readonly maxlength?: number | undefined;
  /** Whether the control is unavailable and unfocusable. */
  readonly disabled?: boolean | undefined;
  /** Whether the value may be read and copied but not edited. */
  readonly readOnly?: boolean | undefined;
  /** Whether the browser may asynchronously decorate misspellings. Defaults to false for deterministic embedded rendering. */
  readonly spellcheck?: boolean | undefined;
  /** Whether to expose the browser native vertical resize affordance. Defaults to false for deterministic embedded rendering. */
  readonly resizable?: boolean | undefined;
  /** Which designed state to render. Use ready when the field may be edited. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TextInputProps {
  /** The text currently in the box. */
  readonly value: string;
  /** The control"s accessible name, e.g. "Work email". Give it the same words as the wrapping Field"s label. */
  readonly label: string;
  /** ID of the inner native input, independent of the custom element id. Use a bounded ASCII identifier; omitted leaves the native id unset. */
  readonly inputId?: string | undefined;
  /** Up to 16 space-separated description IDs in the custom element host tree. Element reflection links them to the inner input, including notices inserted later. Other components' private shadow content is not reachable. */
  readonly describedBy?: string | undefined;
  /** Native autocomplete token string, for example "off", "name" or "section-profile given-name". Letters, digits, spaces and hyphens only; omitted leaves browser policy unchanged. */
  readonly autocomplete?: string | undefined;
  /** Whether the browser may check spelling on the inner input. Defaults to true; set false for identifiers and deterministic previews. */
  readonly spellcheck?: boolean | undefined;
  /** Native one-line text semantics: "text", "search", "email", "tel", "url" or "password". Defaults to "text"; executable, file-picker and hidden input types are not accepted. */
  readonly type?: "email" | "password" | "search" | "tel" | "text" | "url" | undefined;
  /** An example of a valid answer, e.g. "name@company.com". Never a substitute for the label. */
  readonly placeholder?: string | undefined;
  /** Whether the box is out of action entirely — not focusable and not editable. */
  readonly disabled?: boolean | undefined;
  /** Whether the value can be read and copied but not changed. */
  readonly readOnly?: boolean | undefined;
  /** Whether the current value has been rejected. Put the reason in the Field"s error. */
  readonly invalid?: boolean | undefined;
  /** The longest value accepted, in characters. Use 0 to leave it unlimited. */
  readonly maxlength?: number | undefined;
  /** How the box separates itself from the surface behind it: "default" draws a hairline, "filled" draws no edge at all and lets the fill be the affordance — the treatment a search field in a sidebar or navbar wants. Defaults to "default". */
  readonly variant?: "default" | "filled" | undefined;
  /** Which designed state to render. Use "ready" once the text can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TimelineProps {
  /** What this activity record is about, e.g. "Briefing activity". */
  readonly label: string;
  /** Events in exact reading order, normally newest-first. ids must be unique and non-empty. */
  readonly entries: readonly ({ readonly "actor"?: string | undefined; readonly "at": string; readonly "detail"?: string | undefined; readonly "id": string; readonly "title": string; readonly "tone"?: "danger" | "info" | "neutral" | "success" | "warning" | undefined })[];
  /** Host order: newest-first prepends live events; oldest-first appends them. */
  readonly order?: "newest-first" | "oldest-first" | undefined;
  /** Maximum recent events rendered at once. Omitted earlier history remains in entries. */
  readonly windowSize?: number | undefined;
  /** Which designed state to render. Streaming retains prior events and announces each new one politely. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ToastProps {
  /** What happened, in one line, in a person"s words, e.g. "Report saved to your workspace". */
  readonly message: string;
  /** What kind of thing happened: "neutral", "info", "success", "warning", or "danger". "danger" is announced assertively and interrupts; the rest wait for a pause. Defaults to "neutral". */
  readonly tone?: "danger" | "info" | "neutral" | "success" | "warning" | undefined;
  /** The words on the one thing worth doing about this, e.g. "View it". Omit to offer nothing. */
  readonly actionLabel?: string | undefined;
  /** Whether a person may put this message away before the host does. Defaults to false. */
  readonly dismissible?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the message can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ToggleProps {
  /** What this switch decides, e.g. "Briefing depth". */
  readonly label: string;
  /** Whether the switch is on. */
  readonly checked: boolean;
  /** What the on position means, in a person"s words. Defaults to "On". */
  readonly onLabel?: string | undefined;
  /** What the off position means, in a person"s words. Defaults to "Off". */
  readonly offLabel?: string | undefined;
  /** One line of context under the label, when the two position labels are not enough. */
  readonly description?: string | undefined;
  /** Whether the switch is out of action entirely. */
  readonly disabled?: boolean | undefined;
  /** Whether the confirmed position can be inspected but not changed. */
  readonly readOnly?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the setting can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ToolbarProps {
  /** Accessible name for this action group, such as Formatting. */
  readonly label: string;
  /** Arrange actions across a row or down a rail. Defaults to horizontal. */
  readonly orientation?: "horizontal" | "vertical" | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface ToolCallCardProps {
  /** The name of what was called, shown verbatim. */
  readonly toolName: string;
  /** Where the call has got to: queued, running, awaiting-approval, succeeded, failed, declined, retrying (an earlier attempt did not work and another is under way), or cancelled (stopped before it finished). */
  readonly phase: "awaiting-approval" | "cancelled" | "declined" | "failed" | "queued" | "retrying" | "running" | "succeeded";
  /** One plain-language line about what this step is doing, in a person"s words. */
  readonly summary?: string | undefined;
  /** What the call was given. Objects are shown as formatted JSON. */
  readonly input?: undefined | unknown;
  /** What came back. Objects are shown as formatted JSON. */
  readonly output?: undefined | unknown;
  /** What went wrong and what to do about it. Shown only when phase is failed. */
  readonly errorText?: string | undefined;
  /** How long the call took, in milliseconds. */
  readonly durationMs?: number | undefined;
  /** Which designed state to render. Use "ready" once the step itself can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TooltipProps {
  /** The explanation itself, as one plain sentence, e.g. "Only people in this workspace can open it." */
  readonly text: string;
  /** Which side of the trigger the bubble opens on: "top", "bottom", "start" or "end", in reading order rather than in pixels. Defaults to "top". */
  readonly placement?: "bottom" | "end" | "start" | "top" | undefined;
  /** Which designed state to render. Use "ready" once the hint can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TranscriptProps {
  /** Accessible name for the conversation record, e.g. "Planning conversation". */
  readonly label: string;
  /** Conversation turns in exact reading order, normally oldest-first. At most one may be streaming; maximum 1000 turns. */
  readonly entries: readonly ({ readonly "at": string; readonly "content": string; readonly "id": string; readonly "speaker": "agent" | "system" | "user"; readonly "speakerLabel"?: string | undefined; readonly "status"?: "complete" | "error" | "sending" | "streaming" | undefined })[];
  /** Which designed state to render. Loading, streaming, and offline retain all known turns. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TranscriptViewerProps {
  /** Accessible name for the transcript, e.g. the meeting title. */
  readonly label: string;
  /** Turns ordered by start time. ids unique; start never decreases. */
  readonly turns: readonly ({ readonly "end"?: number | undefined; readonly "id": string; readonly "speaker": string; readonly "speakerImageUrl"?: string | undefined; readonly "start": number; readonly "text": string })[];
  /** Host playback position in seconds. Omit or pass -1 when nothing is playing. */
  readonly currentTime?: number | undefined;
  /** Host actions offered for a selected passage. */
  readonly actions?: readonly ({ readonly "id": string; readonly "label": string })[] | undefined;
  /** Search term to open the transcript with, e.g. from a search result. */
  readonly query?: string | undefined;
  /** Scroll the playing turn into view as currentTime moves. */
  readonly followPlayback?: boolean | undefined;
  /** Make seek, selection and action controls inert. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. Loading and streaming keep the transcript box under a state notice; offline keeps known turns readable. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TreemapProps {
  /** What is broken down, such as "Disk use". */
  readonly label: string;
  /** The parts of the level shown, in any order. Ids must be unique. */
  readonly items: readonly ({ readonly "detail"?: string | undefined; readonly "hasParts"?: boolean | undefined; readonly "id": string; readonly "label": string; readonly "value": number })[];
  /** Size of the whole level when the parts do not cover it. Never less than their sum. Omit it when they do. */
  readonly total?: number | undefined;
  /** The levels from the top to the one shown, which is last. Omit it when there is only one level. */
  readonly path?: readonly ({ readonly "id": string; readonly "label": string })[] | undefined;
  /** How sizes are written. "bytes" turns a number of bytes into KB, MB and so on. Defaults to "number". */
  readonly format?: "bytes" | "number" | undefined;
  /** Word after each number, such as "hours". Used only with format "number". */
  readonly unit?: string | undefined;
  /** Whether this person would rather start with the table. Defaults to false. */
  readonly preferTable?: boolean | undefined;
  /** Which designed state to render. Keep path while loading so the person can go back. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface TreeViewProps {
  /** Accessible name for the tree. */
  readonly label: string;
  /** Every known node, flat. Children name their parent; keys are unique. */
  readonly nodes: readonly ({ readonly "childrenError"?: string | undefined; readonly "childrenStatus"?: "error" | "idle" | "loading" | undefined; readonly "detail"?: string | undefined; readonly "disabled"?: boolean | undefined; readonly "disabledReason"?: string | undefined; readonly "hasChildren"?: boolean | undefined; readonly "key": string; readonly "kind"?: "file" | "folder" | "item" | "library" | "list" | "site" | undefined; readonly "label": string; readonly "parentKey"?: string | undefined })[];
  /** Keys of open branches. */
  readonly expandedKeys?: readonly (string)[] | undefined;
  /** Keys of selected nodes. */
  readonly selectedKeys?: readonly (string)[] | undefined;
  /** Select one node or several. Defaults to single. */
  readonly selectionMode?: "multiple" | "single" | undefined;
  /** Keep the tree readable while refusing expand and select. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface UndoReceiptProps {
  /** What happened, in the action's own words, e.g. "Moved 3 files into Contracts". Never "Action completed" — the name survives into every phase of the receipt. */
  readonly actionSummary: string;
  /** When the action completed, already formatted for reading, e.g. "Filed 3:14 PM". */
  readonly completedAt: string;
  /** Where the reversal has got to: "reversible" while the host still holds a working reversal handle, "reversing" while a request is in flight, "reversed" or "reversal-failed" once it settles, or "irreversible" when no reversal is or is no longer available. Never derive this from a timer; it is host-declared. */
  readonly phase: "irreversible" | "reversal-failed" | "reversed" | "reversible" | "reversing";
  /** A plain-language status line, in a person's words. Overrides the phase's built-in status copy — use it to say exactly why a reversal failed or when the window closes. */
  readonly statusCopy?: string | undefined;
  /** Which designed state to render. Use "ready" once the receipt itself can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface UnreadDotProps {
  /** What the mark means in words, e.g. "3 unread". It is the accessible name, and the only part of the mark that is not visual. */
  readonly label: string;
  /** How many, drawn inside the mark. Omit it for a bare dot. Over nine draws "9+", so the label should still carry the real number. */
  readonly count?: number | undefined;
  /** Which designed state to render. Use "ready" once the mark can be shown. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface UserCardProps {
  /** Who is signed in, e.g. "Markus Ahling". It is also the avatar's accessible name. */
  readonly name: string;
  /** How to reach them, shown under the name one rung softer. Omit it when unknown. */
  readonly email?: string | undefined;
  /** Where their picture lives. Omit it when there is none — the initials are shown instead, and are also what appears if the picture fails to load. */
  readonly imageUrl?: string | undefined;
  /** What the account-options control is called, e.g. "Account options". It is the control's whole accessible name; omit it and no control is drawn. */
  readonly menuLabel?: string | undefined;
  /** Whether the host-owned account menu is open. This card reflects the value and never changes it. */
  readonly menuOpen?: boolean | undefined;
  /** Which designed state to render. Use "ready" once the person is known. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface VitalsPanelProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The vital signs in the order to show them: text, or an object. Other readable fields are shown too. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "reading"?: null | number | string | undefined; readonly "status"?: null | string | undefined; readonly "unit"?: null | number | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface WorkbookBuilderProps {
  /** Optional artifact and revision identity. The host must validate authorization and reject stale edits. */
  readonly artifactContext?: undefined | { readonly "artifactId": string; readonly "baseVersion": string; readonly "selectionId"?: string | undefined };
  /** The workbook design and source tables. All indexes are zero-based; explicit percentages may use a percent sign, otherwise percentages are fractions. */
  readonly workbook: { readonly "cards"?: null | readonly ({ readonly "column": number; readonly "label": string; readonly "note"?: string | undefined; readonly "row": number; readonly "sheet": string; readonly "tone"?: "negative" | "neutral" | "positive" | "warning" | undefined })[] | undefined; readonly "charts"?: null | readonly ({ readonly "chart": { readonly "categoryColumn": number; readonly "kind": "area" | "bar" | "doughnut" | "horizontalBar" | "line" | "pie" | "stackedBar"; readonly "showDataLabels"?: boolean | undefined; readonly "showLegend"?: boolean | undefined; readonly "title": string; readonly "valueColumns": readonly (number)[] }; readonly "sheet": string })[] | undefined; readonly "layout"?: "balanced" | "report" | "spotlight" | undefined; readonly "output"?: "dashboard" | "table" | undefined; readonly "sheets": readonly ({ readonly "columns"?: null | readonly ({ readonly "decimals"?: number | undefined; readonly "emphasis"?: "colorScale" | "dataBar" | "none" | undefined; readonly "index": number; readonly "kind"?: "auto" | "currency" | "date" | "number" | "percentage" | "text" | undefined; readonly "total"?: boolean | undefined; readonly "unit"?: string | undefined; readonly "width"?: null | number | undefined })[] | undefined; readonly "name": string; readonly "note"?: string | undefined; readonly "table": { readonly "columns": readonly (string)[]; readonly "rows": readonly (readonly (string)[])[] } })[]; readonly "subtitle"?: string | undefined; readonly "theme"?: "analytical" | "executive" | "modern" | undefined; readonly "title": string };
  /** Prevent editing while the host is generating or after confirmation. */
  readonly disabled?: boolean | undefined;
  /** Which designed state to render. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
  /** Whether this surface offers a control that asks the host for a full canvas. The control only reports the request — the host decides whether to honour it. Defaults to false. */
  readonly expandable?: boolean | undefined;
  /** How much room this surface has been given: "inline" for the normal flow, "fullscreen" when the host has placed it on a canvas of its own, where it renders wider and shows more at once. The host owns this value. Setting it does not open anything; it describes the room the surface is already in. Defaults to "inline". */
  readonly displayMode?: "fullscreen" | "inline" | undefined;
}

export interface WorkItemCardProps {
  /** Connected system and record kind, such as "Planner task". */
  readonly label: string;
  /** Human-readable work-item title. */
  readonly title: string;
  /** Short source status, such as "Not started". */
  readonly statusLabel?: string | undefined;
  /** Retrieved facts in the order a person should read them. */
  readonly facts: readonly ({ readonly "id": string; readonly "label": string; readonly "value": string })[];
  /** Optional source note or description. */
  readonly note?: string | undefined;
  /** Field names the source could not establish. */
  readonly unavailableFields?: readonly (string)[] | undefined;
  /** Verified destination action text. Omit it when there is no verified destination. */
  readonly actionLabel?: string | undefined;
  /** Whether the verified destination action is currently unavailable. */
  readonly actionDisabled?: boolean | undefined;
  /** Which designed state to render. Use ready for a complete retrieved item. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface WorkloadBoardProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface WorkOrderCardProps {
  /** The heading. Without it no heading is shown. */
  readonly title?: string | undefined;
  /** A line under the heading, such as a scope or a reference. */
  readonly subtitle?: string | undefined;
  /** The status of the whole surface, in the words to show. */
  readonly status?: string | undefined;
  /** Who is responsible for the whole surface. */
  readonly owner?: string | undefined;
  /** The date of the whole surface, shown exactly as sent. */
  readonly date?: string | undefined;
  /** A short paragraph above the items. */
  readonly detail?: string | undefined;
  /** A number to show, alone or as progress towards target. */
  readonly value?: number | undefined;
  /** What value is measured against. A target above 0 also draws a bar. */
  readonly target?: number | undefined;
  /** The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name. An item's id is for the host and is not shown when the item has another name. To show it, send it as the label or under another field name. */
  readonly items?: readonly (null | string | { readonly "date"?: null | string | undefined; readonly "detail"?: null | string | undefined; readonly "id"?: null | number | string | undefined; readonly "label"?: null | string | undefined; readonly "owner"?: null | string | undefined; readonly "status"?: null | string | undefined; readonly [field: string]: unknown })[] | undefined;
  /** Which designed state to render. Use "ready" once there is something to show. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

export interface WrapProps {
  /** Space between items and wrapped lines: "1" (4px) through "6" (32px), or "none". Defaults to "2" (8px). */
  readonly gap?: "1" | "2" | "3" | "4" | "5" | "6" | "none" | undefined;
  /** How differently sized items align within each line: "start", "center", "end", "stretch", or "baseline". Defaults to "center". */
  readonly align?: "baseline" | "center" | "end" | "start" | "stretch" | undefined;
  /** How spare inline space is distributed on each line: "start", "center", "end", "between", "around", or "evenly". Defaults to "start". */
  readonly justify?: "around" | "between" | "center" | "end" | "evenly" | "start" | undefined;
  /** Which designed state to render. Use "ready" to arrange the slotted items. */
  readonly state: "empty" | "error" | "loading" | "offline" | "ready" | "streaming";
}

/** One typed factory per catalog entry. */
export interface ComponentFactories {
  /** List access grants under review, each with every field the host sends, such as access, owner, end date and status. The host decides on and changes the access. */
  readonly AccessReview: ContainerFactory<AccessReviewProps>;
  /** Put long detail behind headings a person opens only when they want it, so a summary stays readable and the depth is still one press away. Use it for reference material — what a permission covers, where files are kept, how something was decided — never for a step someone has to complete, which must not be hidden behind a heading. Set multiple when sections are worth comparing side by side; leave it off when reading one at a time is the point. */
  readonly Accordion: ComponentFactory<AccordionProps>;
  /**
   * Chrome around one action a person decides on, watches run, or sees finish. Put the explanation of the action in its default slot and the confirm/decline controls in its "actions" slot — this card never supplies its own buttons and emits no confirm event, so the controls always belong to the host. Set phase to "offered" while the decision is still the person's to make. Use this instead of ToolCallCard whenever the confirm control is a product safety boundary.
   * Use when: Frame one action a person decides on, watches run, and sees finish. Reach for this whenever the confirm control is a product safety boundary: the controls stay host-owned light DOM in the "actions" slot, so no failure of the element can remove the gate.
   * Do not use when: Do not wait for it to supply buttons or emit a confirm event — the host owns both. Do not use it to narrate a step the person never decides on.
   */
  readonly ActionCard: ContainerFactory<ActionCardProps>;
  /** Say what you are doing right now, in one line, while a person waits — "Reading your intake folder". Use it for the moment between a question and its answer, and prefer it over a ToolCallCard whenever there is nothing to inspect or decide: the card is chrome the wait does not need. Set phase to "succeeded" or "failed" once the step lands, rather than removing the line. It is display-only and emits nothing. */
  readonly ActivityLine: ComponentFactory<ActivityLineProps>;
  /** Wrap host-owned fields in a native form landmark with a label, instructions, validation summary, and conventional submit/cancel controls. AgentForm reports intent only: it does not generate fields from a schema, serialize projected controls, validate, persist, navigate, or perform side effects. The host keeps every field controlled, supplies validationErrors, and decides how to respond to each request. */
  readonly AgentForm: ContainerFactory<AgentFormProps>;
  /**
   * Show plain text with threads of notes on exact passages, and let a person select one and write a note. On NoteRequested, store the anchor unchanged, add the thread to threads and answer in save. Nothing resolves until threads says so.
   * Use when: Use it to review a draft with notes on particular words.
   * Do not use when: Do not use it for a conversation (use MessageThread), changes between two versions (use DiffView), or editing the text (use DocumentBuilder).
   */
  readonly AnchoredComments: ComponentFactory<AnchoredCommentsProps>;
  /**
   * Show one assistant reply: its text, what it actually read, and whether a person found it useful. Always shows the sources disclosure, including the honest zero case ("No sources used") -- an answer that read nothing is a designed, common outcome, never rendered as empty or broken. Project a richer sanitized render into the "body" slot when Markdown or resolved citations are needed; this element itself only ever shows "text" as inert text. The rating control is host-owned: it reports "aui-answer-rated" and never assigns "rating" itself.
   * Use when: Render a completed or streaming assistant reply, with the sources it drew on and, once the host has somewhere durable to store it, a Was this useful? control. Set "feedback" to "offered" only when the host can actually record a rating; leave it "hidden" otherwise rather than showing dead buttons.
   * Do not use when: Do not expect Markdown, tables, or inline citation tokens to be parsed from "text" -- project your own sanitized render into the "body" slot instead. Do not read "rating" as anything this element decided; it only reports a press. Do not omit "sources" to skip the disclosure -- an empty array already renders the honest zero case.
   */
  readonly AnswerCard: ContainerFactory<AnswerCardProps>;
  /**
   * Frame an MCP Apps ui:// resource in a strictly sandboxed iframe under the policy its server declared. Every capability is denied until the host grants it; a request leaves as an event for the host to decide, and every grant, denial and use leaves as an audit event. A crashed app is contained here, not propagated.
   * Use when: Use when a surface must run an app it did not write - an MCP Apps widget, a third-party panel - and the isolation, the access summary and the audit trail have to be visible rather than assumed.
   * Do not use when: Do not use it to render your own trusted markup, and do not use it as a consent surface: it asks, it never decides. For a control a person must act on, use ActionCard, whose controls stay in the host light DOM.
   */
  readonly AppHost: ContainerFactory<AppHostProps>;
  /** Show appointments as cards in columns, one column per status, each card with its own detail, owner and date. The host sets each status and moves an appointment by sending a new one. It does not book or drag. */
  readonly AppointmentBoard: ContainerFactory<AppointmentBoardProps>;
  /**
   * Present an explicit human-consent checkpoint for a proposed operation. The host owns the decision, projects supporting evidence and consent controls, and validates authority. Put controls in the "actions" slot so they remain host-owned light DOM; this surface emits no decision event and never executes, schedules, or persists the described operation. "riskTier" chooses how much attention a checkpoint takes: irreversible blocks inline, medium queues for asynchronous review, reversible reports an operation that already ran and can be undone.
   * Use when: Put one proposed operation in front of a person for explicit consent, with its host-assessed risk and supporting evidence beside it. Project the consent controls into the "actions" slot so they stay host-owned light DOM. Reach for "riskTier" with "hitlMode" set to exception-only when a queue would otherwise stop for operations nobody needs to read.
   * Do not use when: Do not expect it to carry the decision: it emits no decision event and never runs, schedules or records the operation. Do not use it for a plain question with no consequence attached. Do not set "execution" to describe a run the host has not actually started.
   */
  readonly ApprovalCard: ContainerFactory<ApprovalCardProps>;
  /** Show approvals as a table: one row per request and one column per field except id, such as one field per approver with their answer. It only shows answers. Collect consent in controls the host owns. */
  readonly ApprovalMatrix: ContainerFactory<ApprovalMatrixProps>;
  /** Show safe metadata and a host-projected preview for an artifact an agent created. Open and download are request events only; the host decides whether and how to navigate, fetch, or save. All metadata renders as inert plain text. */
  readonly ArtifactPreview: ContainerFactory<ArtifactPreviewProps>;
  /** Reserve a stable proportion for media, generated artifacts or embedded application surfaces before their content arrives. Choose a named ratio instead of supplying CSS: "square" (1:1), "portrait" (3:4), "landscape" (4:3), "wide" (16:9) or "cinema" (21:9). Use fit "cover" for edge-to-edge imagery, "contain" when every pixel must remain visible, and "fill" only when stretching is intentional. Supply label only when the framed content is a meaningful page region; omit it for decorative media. The component reserves geometry and clips overflow but does not fetch, decode or interpret content. */
  readonly AspectRatio: ContainerFactory<AspectRatioProps>;
  /** A receipt for one file riding along with a message: its name, kind, size, and whatever became of it, plus zero or more host-labelled remedies (remove, recover, store a second copy). Never decides what a file is or what should happen to it — every remedy is a request the host honors. Kind "unknown" and a null size are distinct, real values for a file the host has not finished inspecting, never a fallback for an omitted prop. Never fetches, decodes, or navigates; a preview thumbnail is host-projected into the preview slot, already sanitized. */
  readonly AttachmentChip: ContainerFactory<AttachmentChipProps>;
  /**
   * List the few ongoing conditions that need a person, most important first. Each has a plain statement of what is wrong, one sentence saying what to do next, and optionally one safe action such as opening or retrying. The first few show and the rest fold behind "And N more". With no items it draws nothing, so it can stay mounted. It is controlled: ActionRequested and HideRequested carry the item id, and an item leaves only when it leaves items. Hiding a notice does not fix the condition, and the list says so; bring the notice back if it matters again.
   * Use when: Use it at the top of a page that watches several things, when a person must act on some of them.
   * Do not use when: Do not use it for one message about the whole page; use Banner. Do not use it for a note beside content; use Callout. Do not use it for something that just happened; use Toast. Never put an approval in an action; use ActionCard.
   */
  readonly AttentionList: ComponentFactory<AttentionListProps>;
  /** Control a host-owned recording, play or pause audio, seek by time, and follow transcript cues when available. Forward interactions to the host media transport, then reflect the real position and playing state. */
  readonly AudioPlayback: ComponentFactory<AudioPlaybackProps>;
  /** List the steps of one automation run, each with every field the host sends, such as output, date and status. The host runs, stops and retries the automation. */
  readonly AutomationRun: ContainerFactory<AutomationRunProps>;
  /** Show a compact, host-controlled meeting summary and bounded free/busy proposals inside chat. Keep the time zone visible, let a person request a duration or selectable time, and leave provider queries, meeting creation, and confirmation to the host. */
  readonly AvailabilityPicker: ComponentFactory<AvailabilityPickerProps>;
  /** Stand for one person with a small round mark — in a row, beside a message, on an assignment. Always give it the person's full name: the name is the accessible name, and its initials are what shows when there is no picture or the picture fails to load. Pass imageUrl only when you have one; leaving it out is a supported, complete appearance, not a degraded one. Use size to fit the row and shape "square" where the surrounding design is square-cornered. It stands for a person; it is not a control and nothing in it can be pressed. */
  readonly Avatar: ComponentFactory<AvatarProps>;
  /** Classify the thing beside it with one short word — a status, a count, a category. Put the meaning in the label, never in the colour alone: "Overdue" in a danger tone, not a red dot. Use variant for weight ("solid" when the badge is the loudest thing on the row, "subtle" by default, "outline" on a surface that already has a fill). It is a label, not a control — nothing here can be pressed; use a Button for that. */
  readonly Badge: ComponentFactory<BadgeProps>;
  /** Announce one thing across the top of a surface — an update is ready, a save failed, a sync finished. Put the whole point in message; the tone only reinforces what the words already said, and every tone also carries its own glyph and word so the meaning survives greyscale and a screen reader. Add actionLabel when there is exactly one thing to do about it, and set dismissible when a person may reasonably put it away. It announces; a step a person must agree to before it happens belongs in an ActionCard, whose controls the host application owns. */
  readonly Banner: ComponentFactory<BannerProps>;
  /** Give an area its own surface: padding, and optionally a background, a hairline and rounded corners. Use it to wrap a Stack or a Grid when the group needs to sit on something — those two arrange but never paint, and this paints but never arranges, so they are used together. Set surface by role ("raised" for a panel that lifts off the page, "soft" for a quiet tint, "strong" for the firmest, "base" to match the page, "none" for no fill) and never by colour; the theme owns colour. Set pad to a step on the space scale. Reach for Card instead when the area is a titled block a person reads as one thing — a Card has a heading and can be opened; a Box is just a surface. */
  readonly Box: ContainerFactory<BoxProps>;
  /** Show where this surface sits and every place above it, from the outermost place down to where the person is now. Put the current place LAST — it is drawn as plain text, not a link, because it is where they already are. Give a crumb an href when the place has a real address, so it can be opened in a new tab; leave it off otherwise. The element reports plain primary activation so the host decides what in-app navigation means; modified and middle activation remains browser-native. Use it for position in a hierarchy, never for progress through a sequence — that is a Stepper. */
  readonly Breadcrumb: ComponentFactory<BreadcrumbProps>;
  /** List budget lines, each with every field the host sends, such as budget, actual and variance. The host calculates the variance and says whether it matters in status. */
  readonly BudgetVariance: ContainerFactory<BudgetVarianceProps>;
  /** Start one action from one labelled control. Label it with the action itself — "Save", "Open the report" — never "OK", which describes the dialog and not the outcome. Reach for variant to say how much emphasis the action carries, size to fit the surface, and tone to say what KIND of action it is; something destructive takes tone "danger". Set busy while the action runs so the label survives the wait. Set type to "submit" only when this action should submit the nearest form; it defaults to an inert native button. A step a person must agree to before it happens belongs in an ActionCard, whose controls the host application owns. */
  readonly Button: ComponentFactory<ButtonProps>;
  /**
   * Show one month as a grid of days so a person can choose a single date. Pass today as YYYY-MM-DD: the calendar never reads the clock. It is host-controlled: a pressed day arrives as a date-select request and a month change as a month-change request, and nothing moves until you pass value or month back. Days before min, after max or listed in unavailableDates cannot be chosen and say why; markedDates draw a dot with the words it stands for.
   * Use when: A person should see a whole month before choosing a day: a due date, a start date, a day to look at, with closed or busy days visible.
   * Do not use when: Do not use it for a time of day, a range, or a date the person already knows and can type. It chooses one day and books nothing.
   */
  readonly Calendar: ComponentFactory<CalendarProps>;
  /** Set the agent's own commentary apart from the answer it is about: a short read, a neutral note, or something to be careful of. Put the note itself in the default slot and name what it is about in title. Use tone "superseded" to RETIRE a message that has stopped being true — a transcript keeps old messages forever, and a superseded callout is struck through and labelled "No longer current" so nobody acts on it again. It is commentary, never a decision: anything a person must approve belongs in an ActionCard. */
  readonly Callout: ContainerFactory<CalloutProps>;
  /** Give the whole surface over to one piece of work: a chart read at size, a grid with every column visible, a document being written rather than previewed. Open it when a surface reports Expanded, and put that same surface inside it with displayMode "fullscreen". Name what is being worked on in heading. It is CONTROLLED: it never closes itself, it reports Dismissed and the host decides whether open becomes false, so unfinished work on the canvas is never thrown away. Reach for a Drawer instead when the work belongs beside the page, and a Dialog when it is one question to answer. */
  readonly Canvas: ContainerFactory<CanvasProps>;
  /** Show what a setup can do, capability by capability, and the fix for every one that cannot. Give each item a unique id, a name a person understands, a status, and a one-line reason. Every item that is not ready or checking must carry a remedy { action, label } whose label names the fix ("Sign in again", "Ask your admin") — a gap without a remedy is a dead end, and the component shows generic fallback copy and a development warning instead. Use group to list items under headings. Choosing a remedy reports the capability id and action only; the host performs the fix. */
  readonly CapabilityChecklist: ComponentFactory<CapabilityChecklistProps>;
  /** Group related content into one bounded block — a summary, a record, a panel in a list of them. Put the content in the default slot and anything that acts on it in the "footer" slot. Name it with heading; that heading is what a person reads first and, when interactive is set, the control they press to open it. Use variant to say how far the card stands off the surface behind it and padding to fit the density around it. It groups things; a step a person must agree to before it happens belongs in an ActionCard. */
  readonly Card: ContainerFactory<CardProps>;
  /** List the goals and actions of a care plan, each with its own detail, owner, date and status. Shows exactly what the host sends, in the host's order, and judges none of it. The host supplies the plan and saves any change to it. */
  readonly CarePlan: ContainerFactory<CarePlanProps>;
  /** Show filings, hearings and milestones as an ordered timeline, each beside its date. Shows exactly what the host sends, in the host's order, and judges none of it. The host sorts the events and calculates deadlines. An event without a date says so. */
  readonly CaseTimeline: ContainerFactory<CaseTimelineProps>;
  /** Chart inflow, outflow and net for each period, then list every period with all its fields, such as runway. Send one item per period with numeric inflow, outflow or net. It calculates nothing: an amount that is missing is not plotted as 0, and a note names every period or amount the chart leaves out. */
  readonly CashflowChart: ContainerFactory<CashflowChartProps>;
  /** Center content horizontally and vertically without painting a surface. Use it for a single empty-state illustration, spinner, compact control, or panel body that belongs in the middle of known space. Set minHeight by purpose: "control" for a touch-sized row, "panel" for a substantial region, "viewport" for a full-screen state, or "none" when the parent already provides height. Set inline only when the centered item must remain in a line of text or controls. Use Stack when several items need spacing; Center intentionally adds no gap, padding, background, border, or accessibility role. */
  readonly Center: ContainerFactory<CenterProps>;
  /** Review a proposed data change before applying it. text: replacement hunks with before and after and per-hunk accept or skip. columns: map incoming columns to target columns with sample values and unmapped, ambiguous, and required-missing warnings. sheet: a cell grid with changed cells marked. A summary header counts the change. Apply and discard are requests; the host applies nothing until it receives aui-change-preview-apply-requested. */
  readonly ChangePreview: ComponentFactory<ChangePreviewProps>;
  /** Preview a chat or channel post exactly as it will be sent: the destination (team and channel, or chat participants), the author, the body with @mention pills and line breaks, attachments, importance, and the message it replies to. Mentions come from the host as resolved segments and are never detected from text. Edit and Send are request events only; set blockedReason to disable Send and say why. */
  readonly ChannelMessagePreview: ComponentFactory<ChannelMessagePreviewProps>;
  /** Plot values over categories. Use "line" or "area" for change over time, "bar" to rank or compare, "stacked-bar" for composition, or "pie" for nonnegative parts of a whole. Pie renders each series separately and refuses missing values, nonpositive totals, reference lines or overflowing bounds. Give every series a name — the legend and the table view both read it. Never plot two measures of different scale on one chart: use two charts instead. Signed axis charts extend around zero; missing trailing observations are not zero. Use Left/Right for periods, Up/Down for series and Home/End for endpoints with a single Tab stop per view. Six series is the maximum; fold the rest into "Other". */
  readonly Chart: ComponentFactory<ChartProps>;
  /** Ask one independent yes/no question and let a person answer it with a tick. Use it when the answer stands on its own — include archived documents, keep the draft — and reach for a RadioGroup instead when exactly one of several answers must be chosen. Put it in the default slot of a Field, which supplies the hint and the error. Set indeterminate when the box stands for a group only some of whose members are selected. It captures a PREFERENCE, never an approval: anything a person must agree to before it happens belongs in an ActionCard, whose controls the host application owns. Form-associated: inside a form a ticked box submits on under the element name attribute and an unticked one submits nothing at all. */
  readonly Checkbox: ComponentFactory<CheckboxProps>;
  /** Ask one question whose answer is one of a known set, and let a person answer it in a single click instead of composing prose. Use it for every enumerable answer in an interview — a weighting, a category, a named pick from a directory. Set multiple to let them choose several. It captures a PREFERENCE, never an approval: anything a person must approve before it happens belongs in an ActionCard, whose confirm and decline controls are the host application's own projected children. Form-associated: inside a form it submits the chosen value under the element name attribute, one entry per chip when multiple is set. */
  readonly ChoiceRow: ComponentFactory<ChoiceRowProps>;
  /** One inline claim marker — a numbered superscript — placed immediately after the sentence it backs, that names the exact source that sentence stands on. Not the same job as SourceChips: SourceChips is the per-answer index of everything read, shown once below the reply; this is the per-claim receipt, one marker per citation, embedded inline in the answer text. Hovering or focusing the marker opens a panel with the source's title, kind, the exact answer statement it backs, any excerpt actually kept from it, and its provenance. Leave source unset when the assistant marked a claim but named no source — the marker still renders and explains why there is nothing to open. Activating an openable marker reports the ordinal and the source url; the host decides what opening it means, this element never navigates. */
  readonly CitationChip: ComponentFactory<CitationChipProps>;
  /** List the clauses of a contract under review, each with its own detail, owner, date and status. The host supplies the text and the assessment. It does not compare versions: use DiffView for that. */
  readonly ClauseReview: ContainerFactory<ClauseReviewProps>;
  /** Show encounters, tests and treatments as an ordered timeline, each beside its date. Shows exactly what the host sends, in the host's order, and judges none of it. The host sorts the events. An event without a date says so. */
  readonly ClinicalTimeline: ContainerFactory<ClinicalTimelineProps>;
  /** Show a labelled plain-text or code-like value and let a person request that the host copy it. The component never writes to the clipboard itself: the host handles permission and failure, then sets copied only after a successful write. Value renders as inert text, never HTML or Markdown. Loading and streaming retain the value but disable copying until it is settled; offline retains the last value with a warning. Do not put secrets in a declarative payload. */
  readonly Clipboard: ComponentFactory<ClipboardProps>;
  /** Compare two frames of the same moment, before and after a change, and mark the point that matters on the after frame. Use it to show a person what a finding looks like so they can decide on it, e.g. a visual regression between two test runs. Name both frames and give each an alt text. Do not use it for a single picture or for more than two frames. */
  readonly ClipReview: ComponentFactory<ClipReviewProps>;
  /**
   * Presents one detected collision: its classification (exact-duplicate, filename-collision, or concurrent-edit), the evidence for that classification, and a fixed pair of named slots for the host's own resolution controls. Never calls Graph, never classifies from evidence itself, and never resolves anything — classification and evidence come from the host, and this element falls back to an error state rather than rendering ready when the classification lacks proven evidence of its own kind. Every resolution control is the host's own light-DOM child (skip/keep-both for exact-duplicate, a separately-named-copy/replace pair for filename-collision, review-difference/overwrite for concurrent-edit), so a blocked or failed element can never remove the gate on a destructive choice.
   * Use when: Use once a host has already detected a collision and needs to show a person the evidence before they choose. Project the two resolution controls the current classification exposes into their named slots, and for concurrent-edit optionally project a comparison, e.g. aui-diff-view, into the "comparison" slot.
   * Do not use when: Do not use it to perform the classification from raw evidence — that judgment is the host's. Do not expect it to render a resolution slot the current classification does not expose; an unmatched slot name simply has nowhere to render. Do not use it for an ordinary preference with no evidence behind it — that is ChoiceRow.
   */
  readonly CollisionResolver: ContainerFactory<CollisionResolverProps>;
  /** Search a host-provided list and choose one result without leaving the form. Echo the query event requestId in each result. Use Select when all choices are already known. */
  readonly Combobox: ComponentFactory<ComboboxProps>;
  /**
   * Open a keyboard-first search box over host-supplied groups of results and actions, such as projects, people, files and commands. Typing reports Query so the host can supply results (set state to loading meanwhile); choosing reports Select with the item id and group. It is controlled: open is the host's, and Escape or the backdrop only report Dismissed.
   * Use when: Use it for a global jump-to or run-a-command surface a person opens with a shortcut and drives from the keyboard.
   * Do not use when: Do not use it for a form field choosing one value — use Select — or for a short fixed menu of actions — use Menu.
   */
  readonly CommandPalette: ComponentFactory<CommandPaletteProps>;
  /** Decide how wide a page runs and keep it off the screen edge — put one at the top of every page and let everything else size itself inside it. Use width "prose" for anything that is mostly read, which holds the line to a comfortable measure; "sm" through "xl" for application surfaces; "full" only when the content genuinely spans the screen, like a board or a canvas. Use gutter for how far content stays off the edge on a phone. It sets width only: no background, no border, and no vertical spacing — put a Stack inside for that. Do not nest one inside another; the inner one wins and the outer becomes a lie. */
  readonly Container: ContainerFactory<ContainerProps>;
  /**
   * Show one real thing that can be switched on or off, such as a device, a service or a background worker, with its true state in words. It is controlled: a press reports ChangeRequested with the position the person wants, and the switch does not move. Answer by setting condition to pending, then set checked to what the thing itself reports. Never set checked to the requested value before the thing has answered. Use settled for the moment after an answer, then steady. Use unavailable when it does not respond, and attention with a reason when a person should look at it. Set until when it is due to turn itself off; cancelling the timer is reported as TimerCancelRequested and leaves it on.
   * Use when: Use it when switching reaches something outside the page that can be slow, fail or be out of reach.
   * Do not use when: Do not use it for a yes or no answer or a preference saved with a form; use Toggle. Do not use it to show a figure; use StatTile. Do not use it for a step that needs a person to agree first; use ActionCard.
   */
  readonly ControlTile: ComponentFactory<ControlTileProps>;
  /** Oldest-first steps with unique ids, kinds and titles. current marks the active step. aui-jump requests navigation; outputs have a side list. Reversible receiptId points require confirmation for aui-undo. Hosts perform reversal and acknowledge supported runActions; no local execution. */
  readonly ConversationMap: ComponentFactory<ConversationMapProps>;
  /**
   * Show how long is left until a known instant, with the date and time it falls on, and report once when it arrives. Pass target as a date and time with an offset. The element keeps its own time from the clock of the device, so do not send a new target every second. It shows the time left; the host decides what happens at the end and must enforce any deadline itself.
   * Use when: Use it when a person is waiting for, or working against, a moment that is known exactly.
   * Do not use when: Do not use it for work whose end is a guess (Progress or ActivityLine), for a past or planned event with no need to watch the clock (Timeline or Text), or to choose a date or length of time (DateDurationInput).
   */
  readonly Countdown: ComponentFactory<CountdownProps>;
  /**
   * Show a set of records as a sortable table. Use it whenever a tool returns more than about three rows of the same shape. Give every column a kind so numbers align and status values render as badges. Do not use it for a single record — use a Tile.
   * Use when: Show a set of records of the same shape — more than about three — that a person will scan, compare and sort. Give every column a kind so numbers align right and status values render as badges.
   * Do not use when: Do not use it for one record, for a handful of items with no columns worth comparing, or for a headline figure that is the whole answer.
   */
  readonly DataGrid: ComponentFactory<DataGridProps>;
  /** List data checks, each with every field the host sends, such as severity, affected rows and fix. The host runs the checks and decides the severity. */
  readonly DataQualityReport: ContainerFactory<DataQualityReportProps>;
  /** Edit a local start, IANA time zone and elapsed duration. Show the resolved start and end, a skipped time, or two occurrences of a repeated time. Report a proposal so the host can validate and commit the schedule. */
  readonly DateDurationInput: ComponentFactory<DateDurationInputProps>;
  /**
   * The confirm-first gate for a proposed operation: one question, what is proposed, the promise that nothing happens until the host acts, "What will change?" for the detail, then the options. The host owns "decision" and "execution" and projects its confirm/decline controls into the "actions" slot so they remain host-owned light DOM; this element never approves, declines, executes, schedules, or persists the described operation, and emits no event.
   * Use when: Gate one proposed operation behind an explicit human decision, in the order a person already reads it: the question, what changes, the "nothing happens yet" promise, the detail on demand, then the confirm/decline controls. Put the controls in the "actions" slot so they stay host-owned light DOM. Use "execution" once the host starts the work, so a still-running approved decision never has to borrow the decision's own words to describe the run.
   * Do not use when: Do not expect it to carry the decision: it emits no event and never runs, schedules, or records the operation. Do not use it for a risk-assessed checkpoint with tiers and an asynchronous review queue — that is ApprovalCard. Do not use it to narrate a step nobody decides on — that is ToolCallCard.
   */
  readonly DecisionCard: ContainerFactory<DecisionCardProps, "actions">;
  /** Show decisions in time order, grouped by day or by meeting. Each decision shows what was decided, who decided it, its status (proposed, agreed, superseded) in words, what replaced it, and a source link such as a transcript timestamp. Opening a source is a request only; the host navigates. To group by meeting, every decision needs a meetingId. */
  readonly DecisionLog: ComponentFactory<DecisionLogProps>;
  /** List decisions, each with every field the host sends, such as reason, owner and date. The host keeps the record. For grouping and links to evidence, use DecisionLog. */
  readonly DecisionLogPanel: ContainerFactory<DecisionLogPanelProps>;
  /** Preview and customize a proposed PowerPoint deck inside chat as an ordered list of slides, each a heading with bullet lines. Show a live slide preview beside a compact editor for the title, slide order and bullet content. Emit the complete draft for host validation; never generate, save, upload or confirm a file directly. This is a structured deck only — no theming, imagery or layout-design props; a designed presentation is explicitly out of scope. Use the controlled adapter or wire the generated MCP Apps resource to host tools. */
  readonly DeckBuilder: ComponentFactory<DeckBuilderProps>;
  /** List what was recorded at a delivery, such as who received it and when, each with its own detail, owner, date and status. It shows text only: the host stores and opens signatures and photos. */
  readonly DeliveryProof: ContainerFactory<DeliveryProofProps>;
  /** Change a destination, include or exclude individual files and meetings, page through a bounded batch, and keep the exact accepted item count and explicit action visible. The host retains resolved provider objects and re-prepares every request; this surface reports only opaque keys and never treats a displayed row index as an authority-bearing target. */
  readonly DestinationBatchPicker: ComponentFactory<DestinationBatchPickerProps>;
  /**
   * Put one focused question or task in a modal, anchored nonmodal, or alert dialog. Name what it is about in heading — the task itself, "Rename this workspace", not "Notice" — and put the body in the default slot and the host application's own controls in the "actions" slot. It is CONTROLLED: it never closes itself, it reports Dismissed and the host decides whether open becomes false, so an unsaved answer is never thrown away behind the host's back. Set dismissible only when leaving without answering is a real option. Reach for a Drawer instead when the content is a side panel a person works alongside the page rather than one question that blocks it.
   * Use when: Use modal for one task that blocks the page, anchored for a compact panel beside its trigger, and alert for an urgent or destructive decision. Name the task itself in heading and put the host's own controls in the "actions" slot.
   * Do not use when: Do not use it for a full-height side panel, a passing confirmation, or where something must close itself — it is controlled and only reports Dismissed.
   */
  readonly Dialog: ContainerFactory<DialogProps>;
  /** Show a value as it is and as it would become, side by side in monospace. Use it whenever you propose changing something a person already has — file content, a field, a setting — so they see exactly what changes before agreeing. Set editable to compose Textarea with a continuously updated proposed pane. Supply fieldChanges for readable business-field dates, currencies, numbers, and host-controlled accept/revert decisions. The component only requests changes; the host must preserve original-match and live-file revalidation before applying text. */
  readonly DiffView: ComponentFactory<DiffViewProps>;
  /** Reveal one optional block of inline content under a concise summary. Use it for examples, explanations, or secondary settings that a person can open and close in place. */
  readonly Disclosure: ContainerFactory<DisclosureProps, never>;
  /** Preview and customize a purpose-specific Word document or PowerPoint deck inside chat. Show its title, subtitle, purpose, organization and intended audience in a live preview; keep those details progressively disclosed beside simple style, page, section and table editing. Emit the complete draft for host validation; never generate, save, upload or confirm a file directly. Use the controlled adapter or wire the generated MCP Apps resource to host tools. */
  readonly DocumentBuilder: ComponentFactory<DocumentBuilderProps>;
  /** List the findings on a document, each with its own detail, owner, date and status. The host opens the document and records any change to it. */
  readonly DocumentReview: ContainerFactory<DocumentReviewProps>;
  /** Dock a full-height panel to one edge of the surface for work that belongs beside the page rather than on top of it — filters, a detail view, a source list, settings. Name what the panel holds in heading and put its content in the default slot. Use side "end" for a panel a person opens from the content (details, filters) and "start" for one that navigates. It is CONTROLLED: it never closes itself, it reports Dismissed and the host decides whether open becomes false, so a half-filled panel is never thrown away. Reach for a Dialog instead when it is one question that must be answered before anything else. */
  readonly Drawer: ContainerFactory<DrawerProps>;
  /** Say what a surface would show, when it has nothing to show yet. Name the absent thing in the title ("No documents in this workspace yet"), say in the detail why that is expected, and give actionLabel the one thing a person can do about it. Never apologise, never write "nothing to see here", and never use it for a failure — something that broke is the error state, which says what failed and offers a retry. */
  readonly EmptyState: ComponentFactory<EmptyStateProps>;
  /** List pieces of evidence, each with every field the host sends, such as source, date and review status. The host stores the files and keeps the record of who handled them. */
  readonly EvidenceList: ContainerFactory<EvidenceListProps>;
  /** A small kicker line naming what follows, placed above a heading or a section — "Selected file", "Subscription details". Give it text and it draws the original quiet caption treatment; choose variant "compact-accent" for the smaller, heavier, accent-coloured product hierarchy. Not a heading itself: pair it with a real heading immediately after for the section title. */
  readonly Eyebrow: ComponentFactory<EyebrowProps>;
  /** Show a read-only set of label/value facts — plan, billing interval, seats purchased. Give every fact an id, term and value; add note for a short supplementary detail. Not editable: reach for aui-field for that. Not a list of things you open — that is a different component. */
  readonly FactGrid: ComponentFactory<FactGridProps>;
  /** Wrap one form control in the words a person needs to answer it: a label, an optional hint, and an error when the current answer cannot be used. Put the control itself — a TextInput, or any control the host already owns — in the default slot; this wrapper never draws one. Set error only while something is actually wrong with the answer, because it is announced the moment it appears. Use it wherever a person may correct a value rather than only take it or leave it. */
  readonly Field: ContainerFactory<FieldProps>;
  /** Group related form controls under a native fieldset and legend. Add one shared hint or a correction that applies to the whole group. Project existing controls or Field elements. Keep values and validation in the host. */
  readonly FieldGroup: ContainerFactory<FieldGroupProps>;
  /** Offer accessible native file selection and dropping while keeping the host in control. Selection and drop events contain serializable browser-reported metadata only; this component never retains, reads, uploads, fetches, navigates, or serializes File objects. The host validates each request and supplies selectedFiles for display. Form-associated: inside a form it submits the chosen file names under the element name attribute, one entry per file, and never their bytes, because it holds no File object to submit. */
  readonly FileUpload: ComponentFactory<FileUploadProps>;
  /** Choose where an approved document is filed: a location from a host-supplied tree (such as site › library › folder, children loaded on request), the file name with a host-run conflict check and a keep-both or replace choice, host-described metadata fields rendered with the catalog form controls, then a summary and confirm. Confirm stays disabled and names what is missing. Every change is a request; nothing is saved here. */
  readonly FilingDestination: ComponentFactory<FilingDestinationProps>;
  /** Narrow one list to one of a few named subsets. Use it above a list that stays where it is — reach for Tabs when picking swaps a whole panel instead. Give each filter a count when you have one, including zero, so a person can see where the work is before pressing anything. It captures a PREFERENCE, never an approval: anything a person must agree to before it happens belongs in an ActionCard, whose controls the host application owns. */
  readonly FilterBar: ComponentFactory<FilterBarProps>;
  /** Arrange self-sized children with a constrained flex layout. Flex defaults to a row and paints no surface. Choose direction, alignment and distribution from the closed values; use wrap when a row must remain safe in a narrow host, and gap for token-scaled spacing. Use Stack for the simpler vertical-content default and Grid when rows must share aligned columns. The component accepts no raw CSS lengths or flexbox escape hatches. */
  readonly Flex: ContainerFactory<FlexProps>;
  /** Guide a person through an ordered, host-controlled process. Provide the current step and project that step's form, interview, or content into the default slot. Flow only reports Back, Continue, or Complete requests; the host validates, persists, and decides whether to accept them. Set canAdvance false with a blockedReason when the current answer is incomplete. Use Stepper instead when the agent moves the sequence and the person should not navigate it. */
  readonly Flow: ContainerFactory<FlowProps>;
  /** List the fields planned for a form, each with every property the host sends, such as type and whether it is required. It shows the outline and builds nothing: use AgentForm for a form people fill in. */
  readonly FormBuilder: ContainerFactory<FormBuilderProps>;
  /** Lay items out in columns that line up with each other — cards, stat tiles, a settings list. Leave columns at "auto" unless you have a reason not to: tracks stay at least min wide and the count follows the container, so the same markup works in a sidebar and on a full page with no breakpoints. Set min to say how narrow a track may get ("sm" 160px through "xl" 420px). Use a fixed count ("2", "3", "4", "6", "12") only when the layout genuinely must not reflow. Set gap to a step on the space scale; it is the only spacing control, so do not put margins on the children. It arranges only — no background, border or padding. Reach for Stack when items flow along one line rather than into aligned columns, and for DataGrid when the point is comparing values down a column of records. */
  readonly Grid: ContainerFactory<GridProps>;
  /**
   * Lead a person through an ordered set of named stops, one at a time, with the list of stops, Previous and Next, and "Stop 2 of 5". Pressing a stop reports StopRequested; the page turns when the host sets currentId, and focus then moves to the new heading only if the reader asked for it and has not gone elsewhere. Write each stop's text as Markdown in body, starting below its title, which the reader shows as the heading. Set locked with a lockedReason for a stop that cannot be opened yet: it stays listed, and Next does not jump over it. Send the body of at least the current stop; the others may arrive later.
   * Use when: Use it when text is meant to be read in order and in parts, such as an onboarding guide, a walk through a report, or a lesson.
   * Do not use when: Do not use it to show how far a process has come (use Stepper), to switch between views in any order (use Tabs), or for one piece of text (use Markdown).
   */
  readonly GuidedReader: ComponentFactory<GuidedReaderProps>;
  /** List what the next person, team or agent needs to take over, each with its own detail, owner, date and status. The host sends the handoff and records who accepted it. */
  readonly HandoffBrief: ContainerFactory<HandoffBriefProps>;
  /** Name the content that follows with a native heading. Set headingLevel for the surrounding document outline, and rank for the visual hierarchy. Use PageHeader for a full page header with supporting information. */
  readonly Heading: ComponentFactory<HeadingProps>;
  /** Report one reading, and say the honest thing when there is no reading to report. Set status to "measured" ONLY when a source actually answered with this figure — that is the only status that draws a number, and a zero shown for any other reason is the defect this component exists to prevent. Use "empty" when the source answered and held nothing, "unavailable" when the source exists and could not be read, and "unwired" when nothing is connected to this reading yet. They are four different facts and they read differently: only "unavailable" interrupts, because only it means something broke. */
  readonly HonestState: ComponentFactory<HonestStateProps>;
  /**
   * Show one short value as text that a person can edit in place: a title to rename, a label to change. The value is read-only text beside an edit button; activating the button, or pressing F2 on it, swaps the text for an input holding the value. Enter commits, Escape cancels, and leaving the input commits. CommitRequested carries value and previousValue and is a request, not a saved change: keep showing the accepted text by setting value yourself, set busy while saving, and set errorMessage to refuse the edit and keep the editor open on what was typed. Clear errorMessage when the edit is accepted or cancelled. An unchanged commit reports nothing, and with required an empty one shows "Required" instead of reporting. Give label the name of the value, not an instruction: it names the editor and the button ("Edit Project name"). Use readOnly when the value may be read but not changed.
   * Use when: One short value sits in a heading, a row or a card and the person should be able to rename it without opening a form.
   * Do not use when: The value is part of a form that is submitted together (use TextInput in a Field), it runs to several lines (use Textarea), or it is one of a fixed set of choices (use Select).
   */
  readonly InlineEdit: ComponentFactory<InlineEditProps>;
  /** Show the result of a bounded, local read of one Word, PowerPoint, CSV, workbook, or PDF file: worksheet names, headers, sample rows, and counts. Set readOutcome to "complete" when the whole file was read, "bounded" when the read hit a cap (a row limit, a byte limit) and stopped, or "unreadable" when nothing could be read at all — e.g. an unsupported format or a protected file — and give unreadableReason in that case. A "bounded" read is a correct, designed result, never an error: always say what was NOT read (a null count means this format did not measure that figure, never zero; a worksheet with more totalRows than sampled rows renders as "Showing 20 of 4,812 rows"). This component never calls Microsoft Graph and never re-reads the file — it renders a result the host already produced. */
  readonly InspectionSummary: ComponentFactory<InspectionSummaryProps>;
  /** List connections to other systems, each with every field the host sends, such as last sync and status. The host checks the connections. The panel runs no check itself. */
  readonly IntegrationHealth: ContainerFactory<IntegrationHealthProps>;
  /**
   * Pause an agent run for one explicit human answer. The host controls the selected id, validates any projected free-text input, and decides whether submit is available. This surface only reports choice, submit, and cancel requests; it never resumes, cancels, persists, or invokes agent work itself. Every request includes promptId so delayed host work can reject a request after the surface advances.
   * Use when: Stop a run for one explicit human answer the agent cannot supply — a choice between host-supplied options, with free text projected in when the answer is open-ended. Carry promptId through so a late answer can be rejected.
   * Do not use when: Do not use it for consent to an operation with consequences, and do not expect it to resume, cancel or persist the run itself: it reports choice, submit and cancel requests only.
   */
  readonly InterruptPrompt: ContainerFactory<InterruptPromptProps>;
  /** Show stock as a grid: one row per item, one column per location, with the count as text in every cell. A darker tint means a larger count among the cells shown, never good or bad. Send label, location and value. */
  readonly InventoryHeatmap: ContainerFactory<InventoryHeatmapProps>;
  /** List the checks and exceptions on one invoice, each with its own detail, owner, date and status. The host matches the invoice and records any approval. */
  readonly InvoiceReview: ContainerFactory<InvoiceReviewProps>;
  /** Choose among a bounded, host-offered list of opaque-keyed items by checkbox, with select-all and clear shortcuts and an exact selected count. Reports every interaction as a request — toggle one item, select all, or clear — and never mutates selectedKeys itself; the host recomputes the next selection, including any rule about retaining disabled items through a clear. Distinct from destination-batch-picker (which requires a destination and pagination) and choice-row (single value): this is the bare bounded multi-select primitive. */
  readonly ItemSelector: ComponentFactory<ItemSelectorProps>;
  /** List the entries of a construction site's daily log, such as weather, labor and notes, each with its own detail, owner, date and status. The host records and stores the entries. */
  readonly JobsiteDailyLog: ContainerFactory<JobsiteDailyLogProps>;
  /**
   * Show work as columns of cards, such as tasks grouped by bucket or status, and let a person move cards by keyboard or pointer. It is controlled: a move is reported as CardMove and the board does not change until the host sends the updated columns back. Give columns a wipLimit to flag overload.
   * Use when: Use it when items move through stages or buckets and a person rearranges them, such as a task board.
   * Do not use when: Do not use it for a read-only list of items with no stages — use RecordList or TaskList — or for one item — use WorkItemCard.
   */
  readonly Kanban: ComponentFactory<KanbanProps>;
  /** Show one key, a simultaneous chord, or an ordered keyboard sequence. Supply the binding for the active platform and a spoken name for each key. */
  readonly KeyChord: ComponentFactory<KeyChordProps>;
  /** List knowledge results the host already found, each with every field it sends, such as source and date. It has no search box or filters: pair it with TextInput or FilterBar. */
  readonly KnowledgeSearch: ContainerFactory<KnowledgeSearchProps>;
  /** Show ledger entries as a table: one row per entry and one column per field except id, such as date, account, amount and status. Amounts appear exactly as sent. It adds no totals, sorting or paging: use DataGrid for those. */
  readonly LedgerTable: ContainerFactory<LedgerTableProps>;
  /** Draw one thing in a list a person acts on — a conversation, a document waiting to be reviewed, a message waiting to be triaged. Give it a title and the row is openable; add time, snippet and meta to make the list scannable without opening anything. Use rowState for where that one thing has got to, and tone to colour it — the word is always shown, so the colour only repeats it. Put the two or three actions worth reaching for in actions, and everything else in menuItems: the row draws a menu button and reports WHERE to open it, and the host owns the menu itself. Reach for a DataGrid instead when the point is comparing values down a column rather than opening one thing. Set href only when native link semantics are useful; the component still reports activation to the host. */
  readonly ListRow: ComponentFactory<ListRowProps>;
  /**
   * Show the latest frame of a screen, browser or desktop session an agent is driving, with whether the session is live, paused or ended, what the agent is doing, when the frame was captured and who is in control. The host owns capture and transport: pass each new frame as frameUrl with frameAlt, and width and height so the box is reserved. The element never fetches on a timer, opens a connection or sends input. Take over, Hand back control, Pause, Resume and the canvas control each report a request and change nothing until the host updates the props.
   * Use when: Use it to let a person watch a session an agent is driving and ask to step in, pause it or see it larger. Use variant "tile" to show several sessions in a grid.
   * Do not use when: Do not use it for a finished document or export — use RenderedPageViewer or ArtifactPreview — or for a line of progress with no picture — use ActivityLine.
   */
  readonly LiveFrame: ComponentFactory<LiveFrameProps>;
  /**
   * Render Markdown as formatted content: headings, emphasis, inline code, links, code blocks labelled with their language, quotes, nested and task lists, rules and tables. Supply the complete text received so far and use state "streaming" until it ends. Set headingLevel so headings nest under the one above. Raw HTML is shown as literal text. Only http, https and mailto links become links, and they open outside the surface. Images are never loaded: each becomes a link carrying its alt text. Code is not highlighted.
   * Use when: A model or a document supplies Markdown that the person should read formatted.
   * Do not use when: The text must stay exactly as written (use StreamingText), is command output (use TerminalOutput), or carries sources and feedback controls (use AnswerCard).
   */
  readonly Markdown: ComponentFactory<MarkdownProps>;
  /** List what matters about one legal matter, such as parties and deadlines, each with its own detail, owner, date and status. The host supplies every fact and tracks the deadlines. */
  readonly MatterOverview: ContainerFactory<MatterOverviewProps>;
  /**
   * Show a set of images as a grid and be honest about each one: ready to view, asked for but not made yet, or on record with its file missing. Each image can carry its source, date, rights and other facts, which open on demand and stay readable when the image itself cannot be shown. Pressing an image reports OpenRequested; the larger view opens when the host sets openId and closes when it clears it. Write alt as a sentence about what the image shows. Never pass a stand-in picture for an image that does not exist: set status to "pending" or "unavailable" and say why in note.
   * Use when: Use it when a person needs to look through several images and know where each came from, such as project photos, illustrations or captured screens.
   * Do not use when: Do not use it for one generated file with a download (use ArtifactPreview), a file attached to a message (use AttachmentChip), the pages of a document (use RenderedPageViewer), or a live screen (use LiveFrame).
   */
  readonly MediaGallery: ComponentFactory<MediaGalleryProps>;
  /** List medications, each with every field the host sends, such as dose, route, date and status. Shows exactly what the host sends, in the host's order, and judges none of it. It does not check doses or interactions. */
  readonly MedicationList: ContainerFactory<MedicationListProps>;
  /** List agenda items in order, each with every field the host sends, such as owner, length and decision. It is not editable: the host saves changes and decisions. */
  readonly MeetingAgenda: ContainerFactory<MeetingAgendaProps>;
  /** Show a pre-meeting brief: title, time and location, agenda items, attendees with their response, related mail, files and links as chips, and follow-ups with owners and due dates. Send the whole brief at once with stable ids. Opening an item and toggling a follow-up are requests only; the host opens, records, and sends the updated brief. */
  readonly MeetingBrief: ComponentFactory<MeetingBriefProps>;
  /** Show the meetings found in a requested date range BEFORE any of them are acted on. Give every meeting an opaque key, a subject, a start and end as ISO 8601 instants with an offset, and isOrganizer so the row can offer the right verb: an organised meeting offers Cancel, an invited meeting offers Decline. Never calls Graph or any network, and never cancels or declines anything itself — activating a row requests against its key, and the host resolves, confirms, and acts. Set a meeting’s outcome once the host has completed the request. Always states the searched range, including when no meetings matched it. */
  readonly MeetingList: ComponentFactory<MeetingListProps>;
  /** List everyone with access to something and what each may do -- the block for a members, sharing or permissions screen. Pass members, each with an id and a name; add email where two people could share one, role in your own product words ("Owner", "Can edit"), and standing when access is not simply active. It reports MenuRequested and nothing more: the host owns the menu, because who may remove whom is its decision. Reach for DataGrid when the point is comparing values down a column, and a Stack of ListRows when the things listed are not people. */
  readonly MembersTable: ComponentFactory<MembersTableProps>;
  /** Offer a short list of actions beside the thing they act on. Place the element right after whatever opens it; placement says which side of that anchor the list falls on. Label each action with what it does — "Rename", "Export as CSV" — never "More", and mark one destructive when it destroys something or cannot be undone. It is CONTROLLED: it reports which action was picked and reports Dismissed for Escape, Tab, Shift+Tab or a press outside, and the host decides when open becomes false. Reach for a Popover when the panel holds content rather than a list of actions, and for a Toolbar or Buttons when the actions should be visible without opening anything. */
  readonly Menu: ComponentFactory<MenuProps>;
  /** Edit and preview a message inside chat while keeping the host authoritative. Shows unresolved recipient text, subject, plain or formatted body source, and host-owned attachment metadata. Emits distinct change, save-draft and send requests. It never resolves recipients, sanitizes or interprets HTML, reads attachments, chooses attachment policy, saves through a provider, or sends a message. */
  readonly MessageComposer: ComponentFactory<MessageComposerProps>;
  /** Show an email-style conversation: each message collapsed to sender, snippet and time except the latest, with expand all, folded quoted history, recipients, attachments, and a draft reply. When the draft carries originalText it renders as a before/after comparison. Recipient warnings are rule results the host already evaluated and render as caution or info notes. Bodies render as plain text and are never parsed as markup; a host that wants formatting sanitizes it itself and projects it into slot "body-<index>" (quoted history: "quoted-<index>"). Reply, reply all, forward, edit draft and send draft are request events only; nothing is sent. */
  readonly MessageThread: ContainerFactory<MessageThreadProps, never>;
  /** Show a measured quantity against a known upper limit, such as storage used. The track stops at the limit and the reading retains the measured value. */
  readonly Meter: ComponentFactory<MeterProps>;
  /** Offer one place to go in a sidebar, and show whether the reader is already there. Set level "rail" for the narrow icon column and "panel" for the wider titled list beside it — the two draw their active row differently on purpose, so a reader can tell the levels apart. Set active on the one row that matches what is on screen, never on more than one. Use count for how many things are behind the row; it is drawn as a plain number, so if the number needs a noun to make sense ("3 unread") reach for an UnreadDot instead. It reports that a row was chosen and nothing more — the host application decides what choosing it does. Set href only when native link semantics are useful; the component still prevents navigation and reports the activation to the host. Controlled web and Blazor hosts may provide bounded monochrome static SVG through iconSvg; declarative surfaces use the decorative icon string. Both keep the label as the accessible name. */
  readonly NavItem: ComponentFactory<NavItemProps>;
  /** List notification settings, each with every field the host sends, such as channel and urgency. It shows the current choice and changes nothing: use Toggle or Select for the controls. */
  readonly NotificationPreferences: ContainerFactory<NotificationPreferencesProps>;
  /** Ask for a quantity with a native number field and optional decrement and increment controls. The host owns the value: typing or pressing a step control only requests a clamped next value, and the component never treats that request as accepted. Use help for guidance and error for a rejected value; both are associated with the native input. Form-associated: inside a form it submits its number as a string under the element name attribute, and a value outside min or max is reported as a range error. */
  readonly NumberInput: ComponentFactory<NumberInputProps>;
  /**
   * Let a person choose one option from cards shown side by side, each with a small preview of what it does, such as a theme, a page layout or a plan. A preview is typed data: one to five colours, a named page arrangement to sketch, or an image. Use the same kind on every card so they can be compared. The cards report what was asked for and change only when the host sets value. Choosing a plan here is a preference; paying for it or agreeing to it belongs in an ActionCard.
   * Use when: Use it when seeing the options side by side helps a person choose more than reading their names does.
   * Do not use when: Do not use it when words are enough (ChoiceRow for a quick question, RadioGroup for a form answer, SegmentedControl for one or two words each), or to pick several items (ItemSelector).
   */
  readonly OptionCards: ComponentFactory<OptionCardsProps>;
  /** List people and teams, each with every field the host sends, such as role, team and phone. It has no search: the host filters the list. */
  readonly OrgDirectory: ContainerFactory<OrgDirectoryProps>;
  /** Show every file the current run has created so far, as a row of chips a person opens. Give every item a unique opaque key, a title, and an artifactType; add createdLabel and note (e.g. a caution that a file was built from prose) to make each chip more useful. The set only grows across a run — items already shown stay visible while more arrive. Opening a chip reports the item’s key and nothing else; the host application decides what opening a file means. This is the accumulation counterpart to aui-source-chips, which shows what an answer read rather than what it produced. */
  readonly OutputTray: ComponentFactory<OutputTrayProps>;
  /** Open a page or a section with one band: what it is called, what qualifies it, the identifiers behind it, and the controls that act on the whole of it. Give title the name a person would use. Put short neutral words in badges — "Draft", "Archived", "Read only" — they sit on the title's own baseline and carry no colour, so anything needing a tone belongs in a Badge or a StatusPill beside the thing it describes. Put machine identifiers in meta (repository, branch, run number, id); they are rendered monospace because people copy and compare them character by character. Put the page-level controls in the "actions" slot; they trail at the end of the same band. Choose headingLevel to fit the outline of the page you are already on — it changes the tag and never the size, and it defaults to h2 because whether this page already has an h1 is yours to know, not this component's. It draws no card; the page is the card. */
  readonly PageHeader: ContainerFactory<PageHeaderProps>;
  /** Request another page from a host-controlled result set without owning its URL, data, or accepted page. The compact sequence keeps the first, last, current, and nearby pages visible and replaces larger gaps with inert ellipses. Use this only when the total page count is known; use a continuation control when results are cursor-based. */
  readonly Pagination: ComponentFactory<PaginationProps>;
  /** List the facts a care team needs about one patient, each with its own detail, owner, date and status. Shows exactly what the host sends, in the host's order, and judges none of it. The host supplies and checks every fact. */
  readonly PatientSummary: ContainerFactory<PatientSummaryProps>;
  /**
   * Search a host-provided directory and choose one or several people, shown as removable chips before the input. The host performs every search: answer each query event by passing results with the same requestId as resultsRequestId, or the answer is ignored as stale. It is host-controlled: choosing a result and removing a chip are requests, and the chips change only when you pass selected back.
   * Use when: A person picks people out of a directory too large to list: reviewers, assignees, attendees, who to share with.
   * Do not use when: Do not use it for choices that are not people, or when every candidate fits on screen and can simply be ticked.
   */
  readonly PeoplePicker: ComponentFactory<PeoplePickerProps>;
  /** Show one person from a directory: portrait with presence, name, job title, department, and the ways to reach them. Use variant "compact" for a row in a people list (its name opens the full profile) and "expanded" for a detail panel, which adds the manager chain as a breadcrumb up the organization, group and team membership with a "+N" overflow, and recently shared items with their source. Give managers nearest-first. Every control reports opaque ids only — the host opens people and items and starts a chat, call, or email. */
  readonly PersonProfile: ComponentFactory<PersonProfileProps>;
  /** List policies and whether each was acknowledged, with its own detail, owner, date and status. It does not collect an acknowledgment: put that control in host-owned content. */
  readonly PolicyAcknowledgment: ContainerFactory<PolicyAcknowledgmentProps>;
  /** Hang a small panel off the thing it belongs to — a detail card, a filter pad, a short form — without blocking the page behind it. Put the contents in the default slot and place the element right after whatever it points at; placement says which side of that anchor it opens on. It is CONTROLLED: it never closes itself, it reports Dismissed and the host decides whether open becomes false, so a half-filled panel is never thrown away behind the host's back. Set dismissible so Escape and a press outside can ask. Reach for a Dialog instead when the question must block everything else, and for a Menu when the panel is a list of actions to pick from. */
  readonly Popover: ContainerFactory<PopoverProps>;
  /** List initiatives, each with every field the host sends, such as investment, outcome, owner and status. The host supplies and totals the figures. */
  readonly PortfolioOverview: ContainerFactory<PortfolioOverviewProps>;
  /**
   * Show who is here right now, such as the people with this page or document open, as a small stack of overlapping avatars. After the first few it says "+N". Pressing it opens a list with every name and, if given, what each person is doing. Send a new people list whenever someone joins or leaves; changes are not announced. With nobody here it draws nothing. A remote picture loads only after the host approves it, exactly as in Avatar.
   * Use when: Use it in the header of something several people can have open at once.
   * Do not use when: Do not use it for one person; use Avatar or UserCard. Do not use it for everyone who has access or to change roles; use MembersTable. Do not use it to choose people; use PeoplePicker.
   */
  readonly PresenceStack: ComponentFactory<PresenceStackProps>;
  /** Mark material as privileged with a notice that stands apart from lists. Put the exact marking in status. Without one it reads "Privileged and confidential". The marking stays visible in every state. Items name what it covers. It only informs: the host restricts access. */
  readonly PrivilegeBanner: ContainerFactory<PrivilegeBannerProps>;
  /** Show an ordered process as a compact diagram that becomes a readable outline in a narrow pane. Attach a source label per step and enable source requests only when the host can open them. The component never navigates or executes steps. */
  readonly ProcessMap: ComponentFactory<ProcessMapProps>;
  /** Show batches and work as cards in columns, one column per status, each card with its own detail, owner and date. The host sets each status and moves work by sending a new one. For dragging, use Kanban. */
  readonly ProductionBoard: ContainerFactory<ProductionBoardProps>;
  /** Say how far along one piece of work is, and name the work. Set value to the amount done and max to what counts as finished; leave value null when the work is running but nobody can say how much is left — the bar then reports itself as indeterminate instead of claiming zero, which is the most common way a progress bar lies. Always give it a label describing the work — "Copying your SharePoint files", not "Loading" — because a progress bar takes its name only from that label. Turn showValue on when the exact figure matters, and use tone "warning" or "danger" when the number itself is bad news. If nothing is being counted at all, use a Spinner instead. */
  readonly Progress: ComponentFactory<ProgressProps>;
  /** List the risks, milestones and next steps of a project, each with its own detail, owner, date and status. The host decides the status of the project and of each entry. */
  readonly ProjectStatus: ContainerFactory<ProjectStatusProps>;
  /**
   * Take what a person writes, however many lines it runs to, and report it when they are done. Enter reports it; Shift+Enter starts a new line; the box grows with the text and then scrolls rather than pushing the conversation off the screen. Set busy while the last thing submitted is still being worked on — the control keeps its words and stays reachable. Put host affordances such as knowledge or model pickers in the "toolbar" slot, attachment chips in "attachments", and a decorative noninteractive icon in "send-glyph"; they sit on the same object as the text. Controlled hosts may forward stable test IDs to the actual textarea and send button. Use disclaimer for the one quiet line a reader has to be told. It reports text and nothing else: a step a person must agree to before it happens belongs in an ActionCard.
   * Use when: Give a person the place they write the next message, however many lines it runs to. Set busy while the last submission is still being worked on, and put attach, knowledge or model pickers in the "toolbar" slot.
   * Do not use when: Do not use it as a consent control — it reports text and nothing else. Do not use it for one short answer inside a form.
   */
  readonly PromptComposer: ContainerFactory<PromptComposerProps, "toolbar" | "attachments" | "send-glyph">;
  /** List defects to fix before handover, each with its own detail, owner, date and status. The host assigns the work and records when it is done. */
  readonly PunchList: ContainerFactory<PunchListProps>;
  /** Offer one-tap starting points for a conversation as a row of pill chips. Each chip names either a single prompt or the entry point to an ordered recipe of several — set "steps" to one entry for a plain chip, or several for a recipe the host drives one prompt at a time. Set max to keep a long row to one line; the rest collapse into "+N more". Activating a chip reports its key, label and ordered steps and starts nothing itself — the host decides whether, and how, to begin that conversation. */
  readonly QuickPromptChips: ComponentFactory<QuickPromptChipsProps>;
  /** Ask one question whose answer is exactly one of a few, and show every answer at once so a person can compare them. Give each option a description when the label alone would be ambiguous. Put it in the default slot of a Field, which supplies the hint and the error. Reach for a Select when the set is long enough that showing it all would bury the question, and for a Checkbox when the answers are independent rather than mutually exclusive. It captures a PREFERENCE, never an approval: anything a person must agree to before it happens belongs in an ActionCard, whose controls the host application owns. Form-associated: inside a form it submits the picked option value under the element name attribute, which is separate from the name prop that groups the inner radios. */
  readonly RadioGroup: ComponentFactory<RadioGroupProps>;
  /** Explain why an agent result follows without exposing private internal reasoning. Keep summary concise and visible; put optional shareable assumptions, evidence, and trade-offs in detail. Never pass hidden tokens, encrypted reasoning, raw traces, protocol events, secrets, or private chain-of-thought. Both fields render as inert plain text. Use state "streaming" while the rationale is still being written; known content remains readable, fresh updates are announced politely, and bounded previews name omitted middle content. The host owns open state and responds to Toggled requests. When there is no detail, the summary is static rather than a disclosure control that opens nothing. */
  readonly ReasoningPanel: ComponentFactory<ReasoningPanelProps>;
  /** Preview a bounded business record while editing one field at a time. Show changed fields and propose the complete record for host validation. The component never calls a provider API, saves a record, or treats a proposal as accepted. */
  readonly RecordEditor: ComponentFactory<RecordEditorProps>;
  /** Show the header for the one record a list opened into a detail pane: an eyebrow label, a title, and optional leading mark, status word, byline and trailing action. Give it title; add label for an eyebrow, leading/leadingLabel for a mark, meta for a byline, statusLabel for a short state word, and actionLabel for a trailing button — drawn only when set. Set actionDisabled while that action cannot run. Choose headingLevel "2" or "3" when the title belongs in the document outline; omitting it preserves the original span. Not the list itself — that is a different component. */
  readonly RecordHeader: ComponentFactory<RecordHeaderProps>;
  /** Render an array of read results as rows a person opens — calendar hits, an intake queue, search results, a message list. Give every record an id and a title; add meta and note to make the list scannable, and kind/tone to mark what it is. Set selectable so opening a record also highlights it as the one selected. Not a data grid: reach for one of those instead when the point is comparing values down a column rather than opening one thing. */
  readonly RecordList: ComponentFactory<RecordListProps>;
  /**
   * Show one record in the middle with its direct links: what points to it on one side and what it points to on the other, each link named by what it means. A person can switch to a plain list that reads every link as a sentence. Pressing a neighbour reports CenterRequested; the map moves when the host sets centerId to that id and sends the links of the new record. Write each link label so that "start title, label, end title" reads as a sentence, such as "Pump house, supplies, North tank". Only links that touch the middle record are drawn, so sending more is harmless. A link to a record that is not in records is shown by its id as not available.
   * Use when: Use it when a person needs to see how one record relates to others and move from one to the next, such as a supplier and its parts, or a decision and what depends on it.
   * Do not use when: Do not use it for steps in an order (use ProcessMap), the branches of a conversation (use ConversationMap), or records that sit inside one another (use TreeView).
   */
  readonly RelationshipMap: ComponentFactory<RelationshipMapProps>;
  /** Review bounded host-rendered document pages, slides, or images in a compact chat surface. Start with an overview, inspect one readable render, and request another accepted page by button or keyboard. The host owns rendering, revision acceptance, and every image URL; the component never fetches data or edits an artifact. */
  readonly RenderedPageViewer: ComponentFactory<RenderedPageViewerProps>;
  /** List the findings, sources and open questions of a research brief, each with its own detail, owner, date and status. The host supplies and checks the sources. */
  readonly ResearchBrief: ContainerFactory<ResearchBriefProps>;
  /** Put a draggable seam between two panes so a person can decide how the space is split. Give it the pane's current width in value, the range it may move through in min and max, and a label naming what it resizes — "Resize the sidebar", not "Resize". Use edge "leading" when the pane it resizes comes before it and grows rightward, "trailing" when the pane follows it and grows leftward. It reports Resized with the width a person asked for and stores nothing: the host decides whether that becomes the new value and whether it is remembered. A double-click reports Reset, meaning "put it back to your default" — the handle does not know what that is. Reach for SplitShell instead when you want the two panes and the seam together rather than the seam alone. */
  readonly ResizeHandle: ComponentFactory<ResizeHandleProps>;
  /**
   * Take a formatted draft a person is writing — bold, italic, underline, a bulleted list, a link — and report it as sanitized HTML, live as they edit and again when they finish. Ctrl+Enter (or Cmd+Enter) reports the finished draft; plain Enter starts a new paragraph, because a formatted document needs paragraph breaks the way a single-line chat message never does. Pasting or dropping content always carries plain text into the draft, never markup, so nothing unsanitized can enter through this component. The host supplies the initial draft already sanitized and stays authoritative for anything past that boundary: this reports text and never sends, saves, or interprets a link as approved. Put a visible send control in the "toolbar" slot; a step a person must agree to before it happens belongs in an ActionCard.
   * Use when: Give a person a place to write a short formatted document — bold, italic, underline, a list, a link — inside chat or a review surface. Use "html" as a controlled value the host owns between edits, and set busy while the last submission is still being worked on.
   * Do not use when: Do not use it for a single plain-text line or chat message — use TextInput or PromptComposer, which submit on Enter rather than Ctrl+Enter. Do not use it as a consent control; it reports text and nothing else.
   */
  readonly RichComposer: ContainerFactory<RichComposerProps, "toolbar">;
  /** Show one risk level as a labelled badge, with its reasons below. Put the level in status, in the words to show, such as "High". The host decides the level. The badge never colors it. */
  readonly RiskBadge: ContainerFactory<RiskBadgeProps>;
  /** List the stops of a route in the host's order, each with every field the host sends, such as delivery window and status. The host plans the route. It draws no map. */
  readonly RoutePlan: ContainerFactory<RoutePlanProps>;
  /** List safety checks, each with its own detail, owner, date and status. It shows results and is not a form: people cannot tick or sign here. The host records the inspection and any sign-off. */
  readonly SafetyChecklist: ContainerFactory<SafetyChecklistProps>;
  /** Show free/busy for several attendees across a day or range as a grid: one row per person, one column per slot, busy, tentative, out of office and unknown in words and patterns, with working hours shaded. Show host-ranked suggested times above as chips with conflict count and confidence. Picking a suggestion or a slot is a request only; the host checks and books. Every availability row must have the same length. */
  readonly ScheduleGrid: ComponentFactory<ScheduleGridProps>;
  /**
   * Say that a long, indeterminate stage is running, and name it — "Searching Microsoft 365", not "Loading". Use it for a wait with no measurable extent, most often the 10-30 second band a Microsoft 365 search most commonly falls in. Set "outcome" to "completed", "failed", "timed_out" or "cancelled" once the stage ends, rather than removing the element — the four render with distinct shapes and distinct words, never by colour alone. There is no progress fraction: leave it indeterminate rather than inventing one.
   * Use when: Show a single named stage of indeterminate length — most often a Microsoft 365 search — while a person waits, and report how it ended. Offer "cancellable" only while it is still running.
   * Do not use when: Do not invent a percentage: there is no "value" prop, and a host with no per-step progress event should stay indeterminate. Do not use it once real, incremental progress exists — reach for ActivityLine or Progress instead. It never calls anything itself: "cancel" only reports that a person asked to stop, and the host decides whether "outcome" moves to "cancelled".
   */
  readonly SearchProgress: ComponentFactory<SearchProgressProps>;
  /** Group related catalog components in a native section. Include a Heading to name the content. Give the section a label when it should be a landmark. */
  readonly Section: ContainerFactory<SectionProps, never>;
  /**
   * List the sections of one long page, such as a settings page or a report, grouped under short headings, with an optional count on each and a marker on the section being read. The host watches the scroll position and passes currentId, and scrolls the page when a section is asked for. The element never scrolls, navigates or changes its marker by itself.
   * Use when: Use it beside content long enough that a person needs to see what is on the page and jump within it.
   * Do not use when: Do not use it for places in the application (NavItem), to swap one view for another (Tabs), for the steps of a sequence (Stepper), for nested files or folders (TreeView), or for turns of a conversation (ConversationMap).
   */
  readonly SectionIndex: ComponentFactory<SectionIndexProps>;
  /**
   * Let a person choose one value from up to six short options in one compact strip, such as a time range, a unit or a density. Keep each label to one or two words and pass the chosen value. The strip reports what was asked for and changes only when the host sets value. It chooses a VALUE: to switch between views of the same thing use Tabs, whose "pill" variant looks similar, and for longer options, descriptions or a form answer use RadioGroup.
   * Use when: Use it for a small setting that applies at once, where every option is worth seeing and fits on one line.
   * Do not use when: Do not use it to switch views (Tabs), for more than six options (Select), for options that need explaining (RadioGroup) or a preview (OptionCards), for on and off (Toggle), or to approve anything (ActionCard).
   */
  readonly SegmentedControl: ComponentFactory<SegmentedControlProps>;
  /** Pick one of a long, known set — a team, a folder, a document type — or several at once with multiple. Put it in the default slot of a Field, which supplies the visible label, hint and error, and give this control the same words as that label, because a control has to carry its own accessible name. Reach for a ChoiceRow instead when the set is short enough that every option should be visible at once. It reports each pick and acts on none of them: the host decides what a new value means. Form-associated: inside a form it submits the picked value under the element name attribute, one entry per pick when multiple is set. */
  readonly Select: ComponentFactory<SelectProps>;
  /**
   * The confirm-and-send gate for one Outlook or Teams message: resolved recipients, subject or Teams target, an editable body, read-only attachments and a banner. It never sends and never calls a provider API — it only proposes edits for host validation. Put the Send control in the "actions" slot so it stays host-owned light DOM even if this element is blocked or fails to upgrade.
   * Use when: Show this immediately before an irreversible Outlook or Teams send, once recipients and body are ready for a person to read and edit one last time. Set "replyOrigin" for a reply so its recipients and subject render locked. Keep "channel" accurate: Teams hides Cc, Bcc, subject and attachments.
   * Do not use when: Do not use it to compose a message from nothing — reach for MessageComposer for that draft. Do not render its own Send button: project the host's into "actions". Never treat any event it emits as permission to send; it only reports an edit for the host to validate.
   */
  readonly SendCard: ContainerFactory<SendCardProps, "actions">;
  /** Draw the break between two sections of a surface. Leave the label off for a plain rule; give it one — "or", "Earlier today" — when the break itself names what comes next, and the words are drawn into the line. Use orientation "vertical" between items sitting side by side in a row, "horizontal" between stacked sections. It is a break, not a heading: if the words below it are a section title a person navigates by, write a heading instead. */
  readonly Separator: ComponentFactory<SeparatorProps>;
  /** List the milestones and exceptions of a shipment, each with its own detail, owner, date and status. The host supplies tracking updates. It draws no map. */
  readonly ShipmentTracker: ContainerFactory<ShipmentTrackerProps>;
  /** Arrange repeatable cards, tiles, or fields in a small responsive grid. Use "auto-fit" for a layout that follows its container, including narrow embedded hosts, or choose a fixed count from "1" through "4" when the composition requires it. SimpleGrid only arranges content: slotted children retain their own appearance and semantics. */
  readonly SimpleGrid: ContainerFactory<SimpleGridProps>;
  /** Hold open the space content is about to fill, at the size it will be, so the page does not jump when it lands. Use shape "text" for prose, "block" for a card or image, "circle" for an avatar, and set lines to the number of rows the real content will take. It is deliberately silent to a screen reader — the surface around it announces the wait — so use a Spinner instead when nothing is known about what arrives, and never leave a Skeleton on screen as a substitute for saying that something failed. */
  readonly Skeleton: ComponentFactory<SkeletonProps>;
  /** Let a person propose one numeric value from a bounded range. Slider is strictly host-controlled: it emits continuous InputRequested events while the native thumb moves and one ChangeRequested event when the gesture commits, but never changes its value prop. The host accepts, validates or rejects each proposal. Use valueText when the number needs human words, such as "About 30 minutes". Use a TextInput or Select when exact entry or a short set of named options matters more than position. Form-associated: inside a form it submits the position on screen as a string under the element name attribute. */
  readonly Slider: ComponentFactory<SliderProps>;
  /**
   * Show one ordered list and let a person change the order, such as priorities, the steps of a plan or a queue. Each item has a drag handle that also works from the keyboard, and Move up and Move down buttons. It is controlled: a move is reported as ReorderRequested with the item id, the index it came from and the index it should end at, and the list does not change until the host sends the reordered items back. Mark an item locked, with lockedReason, when a person may not move it.
   * Use when: Use it when the order of one list is the thing a person decides, such as ranking priorities or sequencing steps.
   * Do not use when: Do not use it to move items between stages or buckets — use Kanban — or for a list nobody reorders — use TaskList or RecordList.
   */
  readonly SortableList: ComponentFactory<SortableListProps>;
  /** Show the files and trails an answer actually read, so a person can check a grounded claim instead of taking it on faith. Put it directly under the answer it belongs to, and list only what was really used. Set max to keep a long list to one line; the rest collapse into "+N more". Activating a chip reports the source id and nothing else — the host application decides what opening a source means. */
  readonly SourceChips: ComponentFactory<SourceChipsProps>;
  /** Reserve or absorb empty room between items in Flex, Stack, or another flex layout without adding visual or accessibility semantics. Leave grow on to push later items to the far edge; turn it off for a fixed token-sized gap. Set axis to "inline" in a row and "block" in a column. Size is constrained to the shared space scale, so use Stack gap for repeated even spacing and Spacer only when one deliberate stretch or break is needed. */
  readonly Spacer: ComponentFactory<SpacerProps>;
  /** Say that something is running and name what it is. Always give it a label describing the work — "Checking your Microsoft 365 connection", not "Loading" — because the label is the only part a screen reader hears and the only part that tells a person whether the wait is theirs to worry about. Use size "sm" beside a line of text, "md" inside a card, "lg" for a whole surface. If the wait replaces content that will arrive in a known shape, use a Skeleton instead so the layout does not jump. */
  readonly Spinner: ComponentFactory<SpinnerProps>;
  /** Split a surface into two panes with a draggable seam between them — a sidebar beside a conversation, a list beside the item it selects. Put the resizable pane in the primary slot and the one that takes the remaining space in the secondary slot, and give primaryWidth its current width in pixels. Use handleEdge "leading" when the resizable pane is on the left and "trailing" when it is on the right. Set collapsed to show that pane as a fixed icon rail instead; the rail is deliberately not draggable. It is CONTROLLED: it reports Resized and CollapsedChanged and never changes its own layout, so what is on screen can never disagree with what the host stored. Reach for ResizeHandle alone when the panes are already laid out and only the seam is missing. */
  readonly SplitShell: ContainerFactory<SplitShellProps, "primary" | "secondary">;
  /** Place things along one axis with even space between them — the layout primitive to reach for before writing any CSS of your own. Use direction "column" for things stacked down the page and "row" for things side by side. Set gap to a step on the space scale ("1" tightest through "6" loosest, or "none"); it is the ONLY spacing control here, so do not put margins on the children. Use align for where items sit across the other axis and justify for how spare room along the running axis is shared out. Set wrap on a row that should continue onto another line rather than squeeze. It arranges only: it draws no background, border or padding, so put it inside a Card or a Box when the group needs a surface of its own. Reach for Grid instead when items belong in aligned columns rather than one flowing line. */
  readonly Stack: ContainerFactory<StackProps>;
  /**
   * Show the shared state an agent and a person are both looking at, as a record of path/value rows with what changed. Send fields in the order a person should read them, each with a stable id and the value already rendered as text. Set change per row so the row states its own movement in words — the tint alone is never the message. Set conflict on a row, and pass the panel-level conflict copy, when a change was refused against a stale base. Send changes for the recent history, newest first, each with a human-visible time; it renders behind a disclosure. Use state "streaming" while deltas are arriving: the record is retained and only fresh paths are announced politely. This component is read-only and never writes to the state it shows.
   * Use when: Use when a run keeps shared state a person must be able to inspect while it changes — an approvals map, a working document, a form the agent is filling in.
   * Do not use when: Do not use for a run's chronological record, or for a list of steps with progress.
   */
  readonly StatePanel: ComponentFactory<StatePanelProps>;
  /** Show one headline figure with its change against the prior period. Use it for the numbers a person came to the screen for — revenue, backlog, margin, days outstanding — and put several in a row above the detail. Always set polarity, so a rise in a bad measure is not coloured as good news. Do not use it for a value nobody tracks over time. */
  readonly StatTile: ComponentFactory<StatTileProps>;
  /** Say what state one thing is in, in a word or two. Give label the words a person would use — "Needs attention", "Sent", "Overdue" — never a code or a raw enum value, because the word is the status: the colour and the glyph only repeat it faster. Leave tone at "neutral" unless the status genuinely is good, urgent or wrong; a screen where every pill is coloured says nothing. It reports a status and is not a control. */
  readonly StatusPill: ComponentFactory<StatusPillProps>;
  /** Show where a person is in an ordered set of questions: what is answered, what is being asked now, and what is still to come. Use it beside a one-question-per-turn interview so the length of the conversation is visible from the first turn. It is display only — it emits nothing and owns no control, because the agent, not this element, moves the conversation on. */
  readonly Stepper: ComponentFactory<StepperProps>;
  /** Render a generated response as safe plain text while it grows. Supply the complete text received so far and use state "streaming" until it is complete. Appended words appear immediately but are announced at sentence boundaries or in bounded chunks, rather than interrupting a screen reader for every token. Initial text is not announced as new. HTML and Markdown are intentionally not parsed; use a separately audited rich-text renderer when formatting is essential. Offline retains the last text received and says that it may be incomplete. The host text value is preserved, while the live DOM renders only its most recent bounded portion and identifies omitted earlier text. */
  readonly StreamingText: ComponentFactory<StreamingTextProps>;
  /**
   * Offer up to four pressable next-message suggestions under a reply. Pressing one only REPORTS its prompt for the host to send as the person's own next message — this element never sends, executes, or completes anything itself. A suggestion whose "alternativeFor" is set is the honest nearest-shipped alternative to a request the host just declined, and renders with a distinguishing "closest available" prefix rather than looking identical to an ordinary suggestion. Reserves its box while streaming, so the strip never pops into existence at full height, and draws a real invitation rather than nothing when there is nothing to suggest.
   * Use when: Offer a short list of things the person could naturally do or ask next, right after a reply. Include an "alternativeFor" suggestion whenever the reply just declined a request, so the refusal hands back a real next step instead of only a signpost out of the product.
   * Do not use when: Do not suggest anything the host cannot genuinely do or answer — this element has no way to check that itself, so the caller composing "suggestions" owns the false-promise rule. Do not use it to execute or confirm an action: it only ever reports a prompt for the ordinary send path, never a decision or a completed operation.
   */
  readonly SuggestedActions: ComponentFactory<SuggestedActionsProps>;
  /**
   * The outermost container for an agent surface. Wrap other components in it; do not nest one Surface inside another. It owns display mode and host theming.
   * Use when: Wrap the whole agent surface in exactly one of these, outermost. It owns display mode, host theming, and the designed state the entire surface shows.
   * Do not use when: Do not nest one inside another, and do not reach for it as a section container within a page — it is the boundary, not a box.
   */
  readonly SurfaceShell: ContainerFactory<SurfaceShellProps>;
  /** Offer several views of the SAME thing and let a person switch between them without losing their place. Put the content of the selected view in the default slot and change it when a switch is reported; the strip owns the switching, never the content. Use variant "line" for a page-level nav strip and "pill" for a compact segmented group inside a card. Do not use it to walk someone through a sequence — that is a Stepper — and never put a step a person must agree to on a tab. */
  readonly Tabs: ContainerFactory<TabsProps>;
  /** File the thing beside it under one static word — a skill, a category, a topic, a keyword. Use it for content that does not change while a person looks at it: "Excel", "Q3", "Onboarding". It has no tone and no glyph on purpose. If the word reports a state something is currently in, use a StatusPill; if it is a status worth reading as good, urgent or wrong, use a Badge. Tags are meant to be shown many at a time in a wrapping row, and they stay top-aligned so a row wrapping to three lines never drags the label beside it down. Use variant for weight and size for the density around it. It is a label, not a control — nothing here can be pressed; wrap one in a Button if the tag has to be removable. */
  readonly Tag: ComponentFactory<TagProps>;
  /** Edit host-controlled business tasks before a provider mutation. Keep the selected task visible while adjusting its workflow status, owner, due date and checklist. A compact status-grouped task board supports pointer and keyboard selection without drag-and-drop. This is a business record editor; use TaskList for read-only agent execution plans. The host validates every request and owns all provider calls, saving and confirmation. */
  readonly TaskEditor: ComponentFactory<TaskEditorProps>;
  /** Show a host-controlled, read-only list of agent tasks with stable identity, ownership, status, and optional known progress. Set current to the single active task id; it wins over stale task-level current statuses. Large plans retain the host array and order while rendering a bounded window around the active task, with omitted context named. Streaming announces fresh changes after mount, including changes outside that window, in bounded batches. This component never starts work or emits actions. */
  readonly TaskList: ComponentFactory<TaskListProps>;
  /** Show a numbered excerpt of plain-text command output. Wrap long lines and mark failures. The host owns fetching, following, copying, and any command execution. */
  readonly TerminalOutput: ComponentFactory<TerminalOutputProps>;
  /** Present a short paragraph of plain text in a composed surface, such as a scope note or an explanation under a reading. */
  readonly Text: ComponentFactory<TextProps>;
  /** Collect a longer plain-text response with a visible label, guidance, and host-owned validation message. The native textarea supplies familiar keyboard, selection, optional resize, and assistive-technology behavior. The host remains authoritative: input and change are requests, and this component never accepts, persists, submits, renders as markup, or otherwise acts on the proposed value. Form-associated: inside a form it submits its text under the element name attribute, and required makes an empty box valueMissing. */
  readonly Textarea: ComponentFactory<TextareaProps>;
  /** Take one line of text from a person. Put it in the default slot of a Field, which supplies the visible label, hint and error, and give this control the same words as that label — a control has to carry its own accessible name. It reports each change through InputChanged for live search. Use CommitRequested for inline rename or other edits that need native change/blur or Enter, and CancelRequested for Escape. Requests carry value and reason; they do not accept, save or revert host state. Ignore commit requests until the host validates the draft. InputId, DescribedBy, Autocomplete and Spellcheck target the actual input; description IDs must belong to the host tree. Use readOnly for a value worth showing and copying but not changing. Put an icon, a unit or a clear control in the "leading" or "trailing" slot and it sits inside the box rather than beside it; reach for variant "filled" on a search field in chrome that is already busy, where the fill alone is affordance enough. Form-associated: inside a form it submits its text under the element name attribute, and required on the element makes an empty box valueMissing. */
  readonly TextInput: ContainerFactory<TextInputProps>;
  /** Show a read-only chronological record of what happened, when, and who or what caused it. Send entries in the exact order a person should read them — normally newest-first for live agent work, so the newest event appears at the top. Every entry needs stable id, title, and at values. Make title say the event in words; tone is only a secondary visual signal. Use state "streaming" while events are arriving: new entries are announced politely one at a time, while initial history is not. Rendering stays at the newest bounded window and names how much earlier history remains outside the view. It is display-only and emits no actions. */
  readonly Timeline: ComponentFactory<TimelineProps>;
  /**
   * Say in one line what just happened, and have it announced to a screen reader as it arrives. Put what happened in message — "Report saved to your workspace", never "Done" — because the words are the only signal that survives greyscale and a screen reader; tone only colours it. Use tone "danger" for something that failed, which is the one tone that interrupts. Offer at most one actionLabel, for the one thing worth doing about it. It never dismisses itself and holds no timer: how long the message stays is the host's call. It reports a press and nothing more — a step a person must agree to before it happens belongs in an ActionCard, not in something that disappears.
   * Use when: Say in one line what just happened, in words that carry the whole signal without their colour, and offer at most one action worth taking about it.
   * Do not use when: Do not use it for a step a person must agree to before it happens, for anything they will need to read again later, or for a message that must persist — the host decides when it goes.
   */
  readonly Toast: ComponentFactory<ToastProps>;
  /** Ask one either/or question and let a person propose an answer with a single press. The checked position is host-controlled: each press reports the opposite position without changing it locally, and the host confirms or rejects that proposal. Use it when the answer has exactly two positions and both deserve a name — "broad context" against "only actionable items". Give onLabel and offLabel the words a person would use, not "true" and "false". It captures a PREFERENCE, never an approval: anything a person must approve before it happens belongs in an ActionCard, whose confirm and decline controls are the host application's own projected children. Form-associated: inside a form an on switch submits on under the element name attribute and an off switch submits nothing at all. */
  readonly Toggle: ComponentFactory<ToggleProps>;
  /** Group related Button actions in a wrapping row or vertical rail with one Tab stop. Move among available buttons with the arrows on that axis, Home, and End. Place text inputs and selects beside the toolbar so they keep their own keyboard controls. */
  readonly Toolbar: ContainerFactory<ToolbarProps, never>;
  /**
   * Show one step you took: what you called, what you gave it, and what came back. Use it whenever a step is worth a person seeing rather than only its result. Its awaiting-approval controls live inside the widget shadow DOM, so use that phase only when the widget itself owns consent. For a product safety control, use ActionCard and project host-owned confirm and decline controls through its actions slot.
   * Use when: Show one step you took when the step itself is worth seeing: what you called, what you gave it, and what came back. Use awaiting-approval only inside an embedded widget whose own boundary already owns consent.
   * Do not use when: Do not gate a product safety decision with it in an ordinary page: its approve and decline controls live in shadow DOM, so a failure to upgrade takes the gate with it. Do not use one card per step to narrate a long run.
   */
  readonly ToolCallCard: ComponentFactory<ToolCallCardProps>;
  /** Explain one control in one sentence, attached to the control itself. Project the words or the glyph being explained as the child; the tooltip supplies the tab stop and the description, so it reaches a keyboard and a screen reader rather than a mouse alone — which is the whole reason not to use a title attribute. Put the explanation in text, as a phrase a person would say out loud, and never anything they cannot afford to miss: a tooltip is hidden most of the time, so a warning, an error or a step someone must take belongs in a Callout, a Field hint or an ActionCard instead. Project content, not a control — a button inside a tooltip is a control whose description cannot reach it. */
  readonly Tooltip: ContainerFactory<TooltipProps>;
  /**
   * Show a read-only conversation transcript in host-supplied reading order, normally oldest-first. Each turn needs a stable id, semantic user/agent/system speaker, human-visible time, and plain-text content. Use status for sending, streaming, complete, or failed delivery. At most one turn may be streaming; while the surface state is streaming, bounded excerpts of only newly appended text are announced politely. Rendering retains the newest bounded window and names how much earlier history is omitted without changing the host array. Never pass HTML, Markdown syntax trees, protocol events, tool payloads, secrets, or private reasoning.
   * Use when: Show a conversation back as a read-only record in host reading order: stable ids, user/agent/system speakers, human-visible times, plain text, and at most one streaming turn.
   * Do not use when: Do not compose into it — it takes no input. Do not pass HTML, Markdown syntax trees, protocol events, tool payloads, secrets or private reasoning through it.
   */
  readonly Transcript: ComponentFactory<TranscriptProps>;
  /** Show a meeting transcript as speaker turns with avatars and timestamps. Highlight the turn playing at currentTime, search inside the transcript with next and previous match, and let a person select a passage and apply a host action such as Create task. The host owns the media: seeking, selecting and actions are requests only. Send turns ordered by start time with unique ids. */
  readonly TranscriptViewer: ComponentFactory<TranscriptViewerProps>;
  /**
   * Show what a whole is made of by area, one level at a time, such as disk use by folder or spending by team. Bigger means more. Mark a part hasParts when it can be opened: pressing it reports OpenRequested, and you answer with that level's items and path. path runs from the top level to the one shown, and going up reports LevelRequested. Set total when the parts given do not cover everything; the rest is drawn as "Other". Past 40 parts the smallest join "Other" on the map and stay in the table, which is always one press away.
   * Use when: Use it when a person looks for what takes the most of something with many parts, or parts inside parts.
   * Do not use when: Use Chart instead for up to about seven parts at one level, for exact comparison, for change over time, or when any value is negative. Use Meter for one amount against its limit, and TreeView when structure matters and size does not.
   */
  readonly Treemap: ComponentFactory<TreemapProps>;
  /** A keyboard-navigable WAI-ARIA tree of host-supplied nodes with lazy children, single or multiple selection, type-ahead, per-kind icons, and disabled nodes that say why. Opening a branch with unknown children emits aui-tree-view-expand-changed; the host appends children (flat, naming parentKey) or sets a per-branch loading or error status. It never fetches. */
  readonly TreeView: ComponentFactory<TreeViewProps>;
  /**
   * State a completed action and offer its reversal for exactly as long as the reversal is genuinely available. Put actionSummary in the action's own words — "Moved 3 files into Contracts", never "Action completed" — and keep it on screen in every phase; only the offer to undo changes, never the fact that it happened. Set phase to "reversible" only while the host still holds a working reversal handle, and project the undo control into the "actions" slot, which renders only in that phase. This element never calls Graph or any network, never reverses anything itself, and owns no timer: it never expires its own receipt, because availability is host-declared state, not a clock this element keeps.
   * Use when: Report a completed, durable action whose reversal may or may not still be open, and let a person request it while it is. Use this instead of Toast the moment "it can still be undone" is a fact worth keeping on screen rather than a message that may be dismissed.
   * Do not use when: Do not use it for a transient notice with nothing to reverse — that is Toast. Do not wait for it to supply an undo control or emit a request-to-reverse event: the host projects the control and wires it to its own reversal handle. Do not drive "phase" from a countdown; set it from the host's own knowledge of whether the reversal handle is still good.
   */
  readonly UndoReceipt: ContainerFactory<UndoReceiptProps>;
  /** Mark that something here has not been seen yet. Always write the label as the whole meaning in words — "3 unread", "unread messages" — because that is what a screen reader says and what survives a greyscale print; the coloured mark alone says nothing. Pass count to draw the number inside it, or leave it out for a bare dot, which is a complete appearance rather than a degraded one. Over nine it draws "9+", so keep the true number in the label. It sits over the top corner of whatever it marks, which must be position: relative; it never takes up room of its own. */
  readonly UnreadDot: ComponentFactory<UnreadDotProps>;
  /** Show who is signed in, usually at the floor of a sidebar. Always give it the full name: it is what the reader sees and what the avatar reduces to initials when there is no picture. Pass email when knowing the account matters — two people with the same name is exactly when it does. Pass menuLabel to offer a control that opens account options, and name that control for what it opens; leave it out and no control is drawn. The card reports that the menu was asked for and reflects menuOpen for assistive technology — the host application owns both that controlled value and the menu itself, and nothing here signs anyone in or out. */
  readonly UserCard: ComponentFactory<UserCardProps>;
  /** List vital-sign readings, each with every field the host sends, such as reading, unit and time. Shows exactly what the host sends, in the host's order, and judges none of it. It marks no reading as normal or abnormal and draws no trend. */
  readonly VitalsPanel: ContainerFactory<VitalsPanelProps>;
  /** Let a person adjust an Excel dashboard before creating it. Open with KPI cards and a grid of clickable chart previews; inspect one chart at a readable size when selected. Keep chat compact with paged overviews and focused Look, Chart or More customization panels. Emit a host-controlled workbook change request for every edit. The host validates edits and owns file generation, saving and confirmation. Use the controlled adapter or connect the generated MCP Apps ui:// resource to host tools with the same workbook contract. */
  readonly WorkbookBuilder: ComponentFactory<WorkbookBuilderProps>;
  /** Show one external work item returned by a connected work system, including its source, title, status, retrieved facts, note, unavailable fields and verified open action. Use it for read results such as a Planner task. Use TaskEditor for proposed changes and ToolCallCard for call diagnostics. */
  readonly WorkItemCard: ComponentFactory<WorkItemCardProps>;
  /** Show work as cards in columns, one column per owner, each card with its own detail, date and status. The host assigns the work. It calculates no capacity and does not drag: use Kanban for dragging. */
  readonly WorkloadBoard: ContainerFactory<WorkloadBoardProps>;
  /** Show one work order with its steps, each with its own detail, owner, date and status. The host assigns the order and records progress. */
  readonly WorkOrderCard: ContainerFactory<WorkOrderCardProps>;
  /** Arrange intrinsic-width items in a row that continues onto new lines when space runs out. Use it for chips, tags, compact actions, or cards that should pack naturally. Wrap paints nothing and adds no semantic role; the slotted items keep their own appearance and meaning. Use Stack for a single axis that may not wrap, and Grid when columns must line up. */
  readonly Wrap: ContainerFactory<WrapProps>;
}

export type ComponentName = keyof ComponentFactories;

export const COMPONENT_NAMES: readonly ComponentName[] = [
  'AccessReview',
  'Accordion',
  'ActionCard',
  'ActivityLine',
  'AgentForm',
  'AnchoredComments',
  'AnswerCard',
  'AppHost',
  'AppointmentBoard',
  'ApprovalCard',
  'ApprovalMatrix',
  'ArtifactPreview',
  'AspectRatio',
  'AttachmentChip',
  'AttentionList',
  'AudioPlayback',
  'AutomationRun',
  'AvailabilityPicker',
  'Avatar',
  'Badge',
  'Banner',
  'Box',
  'Breadcrumb',
  'BudgetVariance',
  'Button',
  'Calendar',
  'Callout',
  'Canvas',
  'CapabilityChecklist',
  'Card',
  'CarePlan',
  'CaseTimeline',
  'CashflowChart',
  'Center',
  'ChangePreview',
  'ChannelMessagePreview',
  'Chart',
  'Checkbox',
  'ChoiceRow',
  'CitationChip',
  'ClauseReview',
  'ClinicalTimeline',
  'Clipboard',
  'ClipReview',
  'CollisionResolver',
  'Combobox',
  'CommandPalette',
  'Container',
  'ControlTile',
  'ConversationMap',
  'Countdown',
  'DataGrid',
  'DataQualityReport',
  'DateDurationInput',
  'DecisionCard',
  'DecisionLog',
  'DecisionLogPanel',
  'DeckBuilder',
  'DeliveryProof',
  'DestinationBatchPicker',
  'Dialog',
  'DiffView',
  'Disclosure',
  'DocumentBuilder',
  'DocumentReview',
  'Drawer',
  'EmptyState',
  'EvidenceList',
  'Eyebrow',
  'FactGrid',
  'Field',
  'FieldGroup',
  'FileUpload',
  'FilingDestination',
  'FilterBar',
  'Flex',
  'Flow',
  'FormBuilder',
  'Grid',
  'GuidedReader',
  'HandoffBrief',
  'Heading',
  'HonestState',
  'InlineEdit',
  'InspectionSummary',
  'IntegrationHealth',
  'InterruptPrompt',
  'InventoryHeatmap',
  'InvoiceReview',
  'ItemSelector',
  'JobsiteDailyLog',
  'Kanban',
  'KeyChord',
  'KnowledgeSearch',
  'LedgerTable',
  'ListRow',
  'LiveFrame',
  'Markdown',
  'MatterOverview',
  'MediaGallery',
  'MedicationList',
  'MeetingAgenda',
  'MeetingBrief',
  'MeetingList',
  'MembersTable',
  'Menu',
  'MessageComposer',
  'MessageThread',
  'Meter',
  'NavItem',
  'NotificationPreferences',
  'NumberInput',
  'OptionCards',
  'OrgDirectory',
  'OutputTray',
  'PageHeader',
  'Pagination',
  'PatientSummary',
  'PeoplePicker',
  'PersonProfile',
  'PolicyAcknowledgment',
  'Popover',
  'PortfolioOverview',
  'PresenceStack',
  'PrivilegeBanner',
  'ProcessMap',
  'ProductionBoard',
  'Progress',
  'ProjectStatus',
  'PromptComposer',
  'PunchList',
  'QuickPromptChips',
  'RadioGroup',
  'ReasoningPanel',
  'RecordEditor',
  'RecordHeader',
  'RecordList',
  'RelationshipMap',
  'RenderedPageViewer',
  'ResearchBrief',
  'ResizeHandle',
  'RichComposer',
  'RiskBadge',
  'RoutePlan',
  'SafetyChecklist',
  'ScheduleGrid',
  'SearchProgress',
  'Section',
  'SectionIndex',
  'SegmentedControl',
  'Select',
  'SendCard',
  'Separator',
  'ShipmentTracker',
  'SimpleGrid',
  'Skeleton',
  'Slider',
  'SortableList',
  'SourceChips',
  'Spacer',
  'Spinner',
  'SplitShell',
  'Stack',
  'StatePanel',
  'StatTile',
  'StatusPill',
  'Stepper',
  'StreamingText',
  'SuggestedActions',
  'SurfaceShell',
  'Tabs',
  'Tag',
  'TaskEditor',
  'TaskList',
  'TerminalOutput',
  'Text',
  'Textarea',
  'TextInput',
  'Timeline',
  'Toast',
  'Toggle',
  'Toolbar',
  'ToolCallCard',
  'Tooltip',
  'Transcript',
  'TranscriptViewer',
  'Treemap',
  'TreeView',
  'UndoReceipt',
  'UnreadDot',
  'UserCard',
  'VitalsPanel',
  'WorkbookBuilder',
  'WorkItemCard',
  'WorkloadBoard',
  'WorkOrderCard',
  'Wrap',
];
