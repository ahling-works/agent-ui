# Working examples

Start with the [working examples](../../catalog/recipes/) when you have a task to build. Each example uses fictional data and the same catalog components available to installed consumers.

1. Find an example that matches the task, such as reviewing a change, editing a record, or opening a source.
2. Use the component catalog to inspect the relevant props, events, and variants. Copy the example from the playground if you want a standalone component.
3. Connect events to your own data and permission checks. The samples show where selection, filters, drafts, and approval live in the host.
4. Try the narrow layout and failure path. Check that the user can recover their selection or draft after a rejected action.

| Task | Start here |
| --- | --- |
| Find a workflow for a profession | [Industry workflows](../../catalog/industries/). Search for a role, withhold a source, edit the finding and download the resulting Studio recipe. |
| Build a narrow editor action bar | [Editor controls](editor-controls.md). Combine a toolbar, formatting toggles, a style picker, and an inline disclosure. |
| Choose a component and run a copied example | [Installation and imports](using-components.md), then [the usage system](usage-system.md) |
| Answer a decision request | [Decision inbox](../../catalog/decision-inbox/). Switch status filters, compare consequences, and return to the request after answering. |
| Review evidence, a plan, or a cited question | Open **Review and approve** in the working examples. Try keeping one hunk, changing the assembly delivery service, or reopening a saved question. |
| Inspect a saved assembly run | Open [Assembly run history](../../catalog/assembly-review/history.html). Filter by decision, inspect a step and its log, and see which checks contribute to the evidence score. |
| Write a handoff with a prompt, file, or mention | [Compose a shift handoff](../../catalog/conversation-handoff/). Change the work area to see the prompt text change, try a rejected file, then insert a mention at the cursor. |
| Compare reply revisions and inspect a handoff | [Review an agent handoff](../../catalog/conversation-review/). Compare two revisions, create a follow-up branch, and open the tool activity and subagent results. |
| Review an audio draft and resume a run | [Capture a voice note](../../catalog/conversation-media/). Play a sample recording, seek to a transcript line, and answer a question to continue the same run. |
| Move between work surfaces | [Dispatch workspace](../../catalog/workspace-review/). Switch projects, open a pane, and check the worktree before opening it. |
| Prepare a discovery interview | [Discovery intake](../../catalog/discovery-intake/). Choose services, import or enter meeting details, and review the brief. |
| Run a discovery interview | [Live Discovery](../../catalog/discovery-live/). Follow questions, the transcript, and timestamped mentions. |
| Find a discovery meeting | [Discovery meetings](../../catalog/discovery-meetings/). Filter the directory, prepare the agenda, and replay the evidence. |
| Work across sample accounts | [Dispatch workday](../../catalog/dispatch-workday/). Review work, conflicts, agreements, connection permissions, or the destination for unfiled evidence. |
| Investigate service health | [Service operations console](../../catalog/service-health/). Read pool capacity and account load, review timed evidence, and confirm a recovery limited to the affected sample operation. |
| Check a device or share its view | [Device dashboard](../../catalog/device-dashboard/). Switch priorities, inspect a local or linked sample, run a status check, and reopen the same selection with a browser handoff link. |
| Set a local start and duration | [Handoff date and duration](../../catalog/dispatch-date-duration/). Compare overnight handoffs and clock changes. The host records the sample only after the start resolves. |
| Review a file edit or rendered preview | [Artifact workbench](../../catalog/artifact-workbench/). Compare a cell or paragraph with its draft, reorder slides, inspect report pages, and download accepted workbook JSON, report text, speaker notes, or a process outline. |
| Hand off an agent run | [Agent run workspace](../../catalog/agent-run-workspace/). Replay fixture events through AG-UI, SSE frames or simulated IPC receipts. Inspect the tool result and evidence, answer the inline decision, then use the Board and ownership views. |
| Set up an agent run | [Run setup](../../catalog/agent-run-setup/). Choose an available environment and model, review the proposed role and instructions, and open the local sample workspace with that configuration. |
| Review and schedule a publication | [Editorial queue](../../catalog/editorial-queue/). Compare channel drafts, correct invalid content, approve a revision, and read its sample publication receipt. The host handles scheduling and publishing. |
| Reuse the visual system | Open **Theme colors** on the [tokens page](../../catalog/tokens.html). Copy the CSS after you check ordinary borders, focus, and warning states. |
| Find a demo or its source | Open **Watch or open a demo**. Filter by format to find the live example, captioned video, stills, comparison, architecture, or starter. |
| Run the same task through two kinds of host | [Review queue in A2UI and Effect](../effect/review-queue-hosts.md) |
| Keep document selections across pages and retry failed items | [Bulk review across pages](bulk-review.md) |
| Deliver a sandboxed, interactive app to an MCP host | [MCP Apps quick start](../mcp-apps/quick-start.md) |

Any approval or send receipt you see in these examples belongs to a fixture. A consumer owns its actual authorization, send, execute, and persistence paths.

## Compose a shift handoff

Use the `Transcript` **Speaker handoff** variant to identify the user, the
agent, the subagent, and the shift lead character. Set each turn's
`speakerLabel` and keep `speaker` set to its semantic role.

Give `QuickPromptChips` the resolved prompt text for the selected work area.
The activation event carries one prompt or an ordered list of steps. The
example inserts a step only when you choose **Insert prompt** or **Insert next
step**, leaving the current draft alone until then.

Use `FileUpload` for selection and drop requests. The event supplies metadata.
The host validates it and controls the `AttachmentChip` state, including
inspection, rejection, replacement, and removal. The example checks the name
and size and sends no file bytes.

Capture the `RichComposer` insertion point before opening `CommandPalette`.
When the palette closes, call the captured function with plain text to insert a
selection, or call it without text after Escape to restore the caret. The
capture returns `false` if the draft changed, the editor detached, or the
insertion could not be made. Take a fresh capture before retrying.

## Review an agent handoff

Use `ConversationMap` to let people jump to a turn or handoff, and use
`Tabs` for the revisions of the current branch. Keep the selected revision
on each branch in the host. The sample keeps the original reply available
when it generates another one or forks a follow-up. Copy link records
the branch and revision, and feedback applies to that revision only.

Group tool work by task, show the count and elapsed time in its disclosure,
and use `ActivityLine`, `Timeline`, and `ReasoningPanel` for the steps and
decision summary. A handoff names both agents, the reason, the context, and
where work continues. The subagent section pairs assignment and state with
each tool result, and Replay shows their progress through the same two checks.

## Capture a voice note

The host owns the recording, draft, and media transport.
`AudioPlayback` takes the duration, position, playing state, and optional
timed text. Apply play, pause, and seek requests to the host audio element,
then reflect its media events. Time updates highlight the current cue, and
activating a cue seeks to its timestamp.

The fictional sample replays prerecorded audio and displays transcription
progress and a recoverable interruption. Microphone mode records audio
locally and accepts a typed transcript. Use the sample to test transcription
states without granting microphone access. To complete the example, save the
draft and start a handoff. The host keeps its completed work on screen while
`InterruptPrompt` waits for the assignment. It resumes the same run after
the choice. `SuggestedActions` offers the next local step.

## Answer a decision request

The decision inbox uses `FilterBar` to show status counts and `RecordList`
to open a request. The host keeps each request’s identity and its last
choice as it moves through the statuses. The `ChoiceRow` compares the
consequences before an `InterruptPrompt` records the answer in a drawer.
Escape leaves the request in progress. Recording the answer moves that
same request to Resolved. The host retains authority over any execution.

The evidence review shows the original, current, and superseded proposal.
Open the downloadable comparison while reviewing a frame, or open the
images and replay together before deciding. The rubric separates the
verified checks from the scope that needs more evidence. Keep or discard
changes to update the affected-resource preview.

## Navigate a workspace

Open **Dispatch workspace** from Working examples. Use **Switch workspace**
to change the active project. The repository rail shows which
repositories have a decision waiting. Stage, Board, Activity, Commits, and
Evidence show the selected repository. Browser Back restores the previous
selection. Open Stage to move, save, or restore the handoff layout.

Open **Choose a worktree** to read its ref, state, and current owner before
opening the sample. Dirty worktrees show a warning. Held and archived
worktrees stay available for inspection. Connect the sample selection to
your own worktree permissions and native open command.

Use **Search workspace** to jump to a pane or find a tool from the sample
review host. The shortcut appears beside the search button. In **Activity**,
receive the sample completion and jump to the new output. In **Commits**,
open a row and copy its revision. In **Evidence**, filter the agent checks,
open a source capture at its exact revision, and copy the review summary.

Open **Review connection** to try waiting, denied, connected, and expired
sample sessions. Use **Notifications** to receive a review update, follow
its action, or dismiss it. In **Favorites**, pin a pane for the current
repository. Pinned shortcuts reopen that pane and stay available after
reload when browser storage is available.

## Prepare a discovery interview

Choose a model, audio mode, calendar source, and methodology independently
in **Setup**. The local sample gives you a calendar event and suggested
questions. The manual path accepts the same meeting details.

In **Engagement brief**, import the sample calendar details or enter your
own. Existing edits take precedence when you import. Add the meeting goal,
context, and questions, then select **Review brief**. The MeetingBrief shows
the participants and agenda. Use **Back** to resume editing. **Complete**
keeps the brief for the sample session.

Use **Simulate unavailable services** to try the model, audio, calendar, and
transcription failures. Each notice gives an available way to continue with
the same draft. Consumers connect their own calendar, model, and audio
services to the corresponding host controls.

## Run a discovery interview

In [Live Discovery](../../catalog/discovery-live/), select **Start sample**
to follow the scripted returns interview. The status and elapsed time appear
beside the named source. Select a question to keep it in view while new
turns arrive, or follow a mention to the speaker and timestamp that support it.

**Pause** keeps the transcript and question selection. **Simulate audio loss**
stops new turns and links to **Operator notes**. **Restore sample audio** resumes
from the same point.

- **Meeting outcomes** lets you review the exact source turns before starting
  the sample synthesis. After it finishes, open the process map, agreements
  and proposals, and assignments. Select a citation to focus its timestamp
  in the source transcript.
- **Voice enrollment** checks readiness, walks through two scripted prompts, and
  lets you retry a failed prompt. The microphone stays off throughout.
- **Audio and transcript** accepts MP3 or WAV audio and UTF-8 TXT or WebVTT text.
  The files are read in the browser and cleared on reload. Load the West Dock
  sample pair to try transcription progress and recovery with a playable file
  and readable transcript.
- **Operator notes** keeps an unsaved draft while you use the interview tools.
  Select **Save notes** to restore that version when you reload this tab.

## Find a discovery meeting

In [Discovery meetings](../../catalog/discovery-meetings/), search by title
or participant. Refine results by date or status, then open a record. **Back
to meetings** keeps your filters and returns focus to the result.

The returns interview offers a local sample room and its transcript. The
West Dock review has a playable recording. Its transcript stays available
if the recording fails. Joining the sample room requests no device access.

## Browse and open exhibits

Open the [Demo library](../../catalog/demo-exhibits/) and choose a format.
Each result names its format before you open it. Choose **Images**, open
**Discovery and Assembly stills**, and select a thumbnail. Use Left and Right
Arrow to inspect each image, read its caption, or open the original at full
size. **Overview** returns focus to the last selected thumbnail.

The gallery uses `RenderedPageViewer` with image records and a host-owned
full-size link. The host validates each page request against the current
image ID and revision. The same fixture supplies the directory and still
captions in `list_kit_exhibits` and `read_kit_exhibit_captions`.

In the image inspection view, pin a review note to the selected still.
**History** opens the capture's origin and **Source revision** shows the
exact revision and image digest without leaving the gallery. **Attachment**
lets you prepare a standalone HTML review file, then download it from
**Review files**. The file contains the original image, the source reference,
and the note as it stood when you prepared it. It opens offline and its
source record remains selectable with scripts disabled. Notes stay on the
current page. The `read_kit_exhibit_provenance` MCP app reads the public
sample provenance.

## Review captures in sequence

Open [Review storyboards](../../catalog/evidence-review/storyboard.html)
from the Demo library or Evidence Review. Choose a browser, native app
prototype, or game HUD prototype. Select a storyboard step and compare
the matched frames side by side. **Wipe** uses the keyboard-operable
comparison slider. **Back to steps** returns focus to the selected
storyboard item.

Below the stage, read the observation, the acceptance note and the
review decision. **Capture sources** exposes the frame sizes and exact
fixture revisions or image digests. The prototype images were rendered
in Chromium. The review decisions identify what still needs a real
native-host check or playtest. A text-capable MCP client can read the
same records with `list_evidence_storyboards` and `read_game_storyboard_finding`.

## Trace and export usage

Open [Usage review](../../catalog/usage-review/). Select a chart point or
table value to read the matching event. **Observed** runs come from the
sample logs. **Estimated** runs come from the sample plan. December 10 has
an estimate only.

Filter the review queue and select rows individually or with **Select all
visible**. Changing filters clears selections that leave the view. Review
the exact rows before moving them to **Archive** or deleting them from the
sample queue. These tab-local actions leave the usage history intact.

Choose **Export selected** or **Export visible**, review the rows, and
prepare CSV or plain text. The file keeps the scope it had at preparation.
Use **Read or copy export** to see the contents without downloading. The MCP
views `read_sample_usage_chart` and `read_sample_usage_events` use the same
sample data.
