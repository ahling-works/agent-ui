import { transcriptHandoff } from './transcript-handoff.mts';
import { interviewTurns } from '../../examples/mcp-workspace/discovery-session.mjs';

export default {
  RadialMap: [
    {
      name: 'selectable-cycle',
      label: 'A cycle with one point chosen',
      description: 'Use when position around a cycle carries the meaning and each point opens more detail.',
      props: { label: 'Tides through one day', divisions: 24, selectable: true, selected: 'high-1',
        points: [{ id: 'low-1', label: 'Low tide', angle: 40, size: 1 }, { id: 'high-1', label: 'High tide', angle: 132, size: 3 }, { id: 'low-2', label: 'Low tide', angle: 226, size: 1 }, { id: 'high-2', label: 'High tide', angle: 318, size: 2 }] },
    },
    {
      name: 'highlighted-span',
      label: 'One span of the ring lit',
      description: 'Use to say where in a repeating cycle something falls.',
      props: { label: 'Where we are in the year', divisions: 12, points: [], highlight: { from: 330, to: 360, label: 'December' } },
    },
    {
      name: 'chosen-artwork',
      label: 'Artwork on the ring, one chosen',
      description: 'Use when each point has its own picture. The chosen one moves to the middle and a mark keeps its place.',
      props: { label: 'Four seasons', divisions: 4, selectable: true, selected: 'summer', highlight: undefined, backdropSrc: './ring-preview.svg',
        points: [{ id: 'spring', label: 'Spring', angle: 45, imageSrc: './avatar-preview.png' }, { id: 'summer', label: 'Summer', angle: 135, imageSrc: './avatar-preview.png' }, { id: 'autumn', label: 'Autumn', angle: 225, imageSrc: './avatar-preview.png' }, { id: 'winter', label: 'Winter', angle: 315, imageSrc: './avatar-preview.png' }] },
    },
  ],
  QuoteCard: [
    {
      name: 'quote-with-views',
      label: 'Quotation with other ways to read it',
      description: 'Use to ground a reply in exact words and keep interpretation behind one press.',
      props: { quoteKey: 'epictetus-1', quote: 'Of things some are in our power, and others are not.', source: 'Epictetus, Encheiridion', note: 'Sort the week into those two piles.',
        views: [{ label: 'In plain words', text: 'You steer your choices, not the outcome.' }, { label: 'A critic', text: 'It can excuse giving up too early.' }], savable: true, saved: false },
    },
    {
      name: 'saved-quote',
      label: 'Saved quotation',
      description: 'Use when the person already kept these words.',
      props: { quoteKey: 'tao-1', quote: 'The highest excellence is like that of water.', source: 'Tao Te Ching, chapter 8', savable: true, saved: true },
    },
  ],
  MemoryPrompt: [
    {
      name: 'asking',
      label: 'Ask before remembering',
      description: 'Use when the agent noticed something worth keeping and the person has not agreed yet.',
      props: { noteKey: 'n-1', note: 'You decide faster after a walk.', status: 'asking' },
    },
    {
      name: 'kept',
      label: 'Remembered with permission',
      description: 'Use after the host has stored the note.',
      props: { noteKey: 'n-1', note: 'You decide faster after a walk.', status: 'kept' },
    },
  ],
  FlipCard: [
    {
      name: 'face-down',
      label: 'Waiting to be turned',
      description: 'Use when the pause before seeing the answer is part of the experience.',
      props: { heading: 'Today’s card', text: 'Finish the smallest thing first.', turned: false },
    },
    {
      name: 'turned',
      label: 'Turned over',
      description: 'Use once the host accepts the request to turn the card.',
      props: { heading: 'Today’s card', text: 'Finish the smallest thing first.', turned: true },
    },
  ],
  AudioPlayback: [
    {
      name: 'voice-note-transcript',
      label: 'Voice note with transcript',
      description: 'Show elapsed time and let listeners seek to a line of the recording.',
      props: { label: 'West dock voice note', durationSeconds: 9.4, positionSeconds: 2.8,
        cues: [{ startSeconds: 0, text: 'The west ramp needs a safety check.' }, { startSeconds: 2.8, text: 'Ask Casey to post the inspection result.' }] },
    },
    {
      name: 'audio-without-transcript',
      label: 'Audio without transcript',
      description: 'Keep playback controls available when the host has audio only.',
      props: { label: 'Local voice note', durationSeconds: 28, positionSeconds: 4.3, cues: [] },
    },
  ],
  KeyChord: [
    {
      name: 'mac-search',
      label: 'Command key shortcut',
      description: 'Show a host-supplied Mac binding with a spoken modifier name.',
      props: { keys: [{ label: '⌘', spoken: 'Command' }, { label: 'K', spoken: 'K' }] },
    },
    {
      name: 'go-to-queue',
      label: 'Two-key sequence',
      description: 'Show an ordered shortcut for opening the review queue.',
      props: { kind: 'sequence', keys: [{ label: 'G', spoken: 'G' }, { label: 'Q', spoken: 'Q' }] },
    },
  ],
  TerminalOutput: [
    {
      name: 'running-check',
      label: 'Running check',
      description: 'Show the latest loaded command output while the host waits for more.',
      props: { firstLine: 1, lines: [
        { text: 'Checking the dispatch manifest' },
        { text: 'Read 24 checkpoints' },
      ] },
    },
    {
      name: 'paused-output',
      label: 'Paused output',
      description: 'Report that the host cannot currently read additional output.',
      props: { state: 'offline' },
    },
  ],
  ActivityLine: [
    {
      name: 'indexing-complete',
      label: 'Indexing complete',
      description: 'Use for a host-reported completion when the number of indexed files matters.',
      props: {
        activity: 'Indexed the policy folder',
        phase: 'succeeded',
        detail: '12 files are ready to search.',
      },
    },
    {
      name: 'source-unreachable',
      label: 'Source unreachable',
      description: 'Use for a host-reported failure when the source must be reachable before a retry.',
      props: {
        activity: 'Could not open the policy folder',
        phase: 'failed',
        detail: 'Reconnect the policy library, then try again.',
      },
    },
  ],
  AgentForm: [
    {
      name: 'submitting-draft',
      label: 'Submitting a draft',
      description: 'Use while the host is saving a draft and has temporarily locked the form.',
      props: {
        label: 'Save briefing preferences',
        description: 'These preferences will be used for your next briefing.',
        validationErrors: [],
        submitting: true,
        submitLabel: 'Save preferences',
        cancelLabel: 'Cancel',
        showCancel: true,
      },
    },
    {
      name: 'single-action-setup',
      label: 'Single-action setup',
      description: 'Use when a required setup step has one next action and offers no cancel button.',
      props: {
        label: 'Choose a time zone',
        description: 'Your time zone determines when daily briefings arrive.',
        validationErrors: [],
        submitting: false,
        submitLabel: 'Save time zone',
        showCancel: false,
      },
    },
  ],
  AppHost: [
    {
      name: 'no-access-fallback',
      label: 'Structured fallback with no access',
      description: 'Use for a passive local app identity when no capability is requested or granted.',
      props: {
        resourceUri: 'ui://aui/samples/reading-list',
        appName: 'Reading list',
        appSource: 'Local catalog sample',
        mode: 'structured',
        sandbox: 'strict',
        allowedCapabilities: [],
        requestedCapabilities: [],
      },
    },
    {
      name: 'limited-access-fallback',
      label: 'Structured fallback with blocked access',
      description: 'Use to show a host-reported access boundary in a passive local sample.',
      props: {
        resourceUri: 'ui://aui/samples/reading-room',
        appName: 'Reading room',
        appSource: 'Local catalog sample',
        mode: 'structured',
        sandbox: 'strict',
        allowedCapabilities: [],
        requestedCapabilities: ['read-selected-files'],
        capabilityLabels: { 'read-selected-files': 'Read the selected files' },
      },
    },
  ],
  ApprovalCard: [
    {
      name: 'queued-for-review',
      label: 'Queued for human review',
      description: 'Use when the host reports that a request is in a reviewer’s queue and execution is idle.',
      props: {
        checkpointId: 'sample-revise-reading-list',
        title: 'Replace the shared reading list',
        description: 'Use the revised collection for the next workshop.',
        risk: 'moderate',
        riskTier: 'medium',
        hitlMode: 'exception-only',
        effects: ['Replace the workshop reading list', 'Retain the previous list in version history'],
        decision: 'pending',
        execution: 'idle',
        rationale: 'The revised list reflects the shorter workshop format.',
        evidence: [{ label: 'Change size', value: '3 links replaced' }],
      },
    },
    {
      name: 'review-returned',
      label: 'Returned by a reviewer',
      description: 'Use when the host reports that a reviewer has returned a request for revision.',
      props: {
        checkpointId: 'sample-share-workshop-notes',
        title: 'Share the workshop notes',
        description: 'The reviewer returned this request so the attendee list can be checked.',
        risk: 'high',
        riskTier: 'irreversible',
        hitlMode: 'always-review',
        effects: ['Make the workshop notes visible to the proposed recipients'],
        decision: 'denied',
        execution: 'idle',
        handoff: 'returned',
        reviewReason: 'The proposed recipient list includes a guest.',
        evidence: [{ label: 'Audience', value: '7 members and 1 guest' }],
      },
    },
  ],
  CapabilityChecklist: [
    {
      name: 'checks-in-progress',
      label: 'Checks in progress',
      description: 'Use when connection checks are still pending and access is undetermined.',
      props: {
        label: 'Checking workshop connections',
        items: [
          { id: 'handbook', name: 'Read the handbook', status: 'ready' },
          { id: 'minutes', name: 'Read workshop minutes', status: 'checking', reason: 'Checking the selected workspace.' },
        ],
      },
    },
    {
      name: 'access-needs-attention',
      label: 'Access needs attention',
      description: 'Use when the host distinguishes a capability with a next step from one blocked by policy.',
      props: {
        label: 'Workshop library access',
        items: [
          {
            id: 'notes', name: 'Read workshop notes', status: 'needs-your-consent', group: 'Your access',
            reason: 'The workspace needs your permission first.',
            remedy: { action: 'request-permission', label: 'Review access request' },
          },
          {
            id: 'archive', name: 'Search the private archive', status: 'blocked', group: 'Workspace policy',
            reason: 'The archive is limited to records staff.',
          },
        ],
      },
    },
  ],
  CitationChip: [
    {
      name: 'attachment-excerpt',
      label: 'Attachment excerpt',
      description: 'Use to tie a claim to an excerpt in a file supplied with the request.',
      props: {
        ordinal: 2,
        claim: 'Workshop feedback is due by Friday.',
        source: {
          title: 'Workshop schedule.pdf',
          kind: 'attachment',
          evidence: { supportLabel: 'Direct quote', excerpt: 'Send workshop feedback by 5 p.m. Friday.' },
          descriptor: { itemType: 'PDF', workspaceLocation: 'Conversation attachments' },
        },
      },
    },
    {
      name: 'generated-reference',
      label: 'Generated reference',
      description: 'Use to point to another output produced in the conversation and make its origin visible.',
      props: {
        ordinal: 3,
        claim: 'The proposed agenda reserves 20 minutes for questions.',
        source: {
          title: 'Draft workshop agenda',
          kind: 'generated',
          evidence: { supportLabel: 'From the draft', excerpt: '11:40–12:00 · Open questions' },
        },
      },
    },
  ],
  CommandPalette: [
    {
      name: 'recent-destinations',
      label: 'Recent destinations',
      description: 'Use when an empty query should give quick access to recently opened places.',
      props: {
        label: 'Find a workshop workspace',
        placeholder: 'Search workspaces',
        query: '',
        filtering: 'local',
        recentLabel: 'Recently opened',
        recent: [{ id: 'workshop-notes', label: 'Workshop notes', description: 'Local workspace' }],
        groups: [{
          id: 'workspaces', label: 'Workspaces', items: [
            { id: 'reading-room', label: 'Reading room', description: 'Reference workspace' },
            { id: 'facilitator-kit', label: 'Facilitator kit', description: 'Shared workspace' },
          ],
        }],
      },
    },
    {
      name: 'host-ranked-results',
      label: 'Host-ranked results',
      description: 'Use when results arrive already ranked by the host, including semantic matches.',
      props: {
        label: 'Find workshop material',
        placeholder: 'Search workshop material',
        query: 'agenda',
        filtering: 'host',
        recent: [],
        groups: [{
          id: 'material', label: 'Matching material', items: [
            { id: 'run-of-show', label: 'Facilitator run of show', description: 'Sequenced workshop plan' },
            { id: 'old-agenda', label: 'Previous workshop agenda', description: 'Archived', disabled: true },
          ],
        }],
      },
    },
  ],
  ConversationMap: [
    {
      name: 'outputs-only',
      label: 'Outputs only',
      description: 'Use when a reader wants to jump to outputs in a long conversation.',
      props: {
        label: 'Workshop outputs',
        turns: [
          { id: 'ask', kind: 'question', title: 'What should participants read beforehand?', at: '10:01' },
          { id: 'reading-list', kind: 'output-produced', title: 'Workshop reading list', at: '10:02' },
          { id: 'one-page', kind: 'output-produced', title: 'Participant briefing', at: '10:04' },
        ],
        current: 'one-page',
        runActions: [],
        filter: 'output-produced',
      },
    },
    {
      name: 'resume-request-pending',
      label: 'Resume request pending',
      description: 'Use when the host exposes a checkpoint and has yet to acknowledge a resume request.',
      props: {
        label: 'Workshop preparation',
        turns: [
          { id: 'question', kind: 'question', title: 'Can you compare the two agenda drafts?', at: '10:06' },
          { id: 'partial', kind: 'answer', title: 'Compared the opening sessions', at: '10:07', detail: 'The saved checkpoint includes the first two sessions.' },
        ],
        current: 'partial',
        filter: 'all',
        runActions: [{
          action: 'resume', requestId: 'sample-resume', runId: 'sample-agenda-run',
          checkpointId: 'sample-session-checkpoint', phase: 'pending',
        }],
      },
    },
  ],
  EmptyState: [
    {
      name: 'filtered-results',
      label: 'Filtered results are empty',
      description: 'Use when resetting filters can bring existing records back into view.',
      props: {
        title: 'No requests match these filters',
        detail: 'Clear the filters to see all requests.',
        actionLabel: 'Clear filters',
      },
    },
    {
      name: 'intake-paused',
      label: 'Intake paused',
      description: 'Use when the host has paused submissions and the empty queue’s usual action is unavailable.',
      props: {
        title: 'No requests in this review queue',
        detail: 'Submissions reopen Monday at 9 a.m.',
        actionLabel: 'Submit a request',
        disabled: true,
      },
    },
  ],
  Flow: [
    {
      name: 'conditional-step',
      label: 'Conditional step',
      description: 'Use to show a step that applies only when the host selected the recurring path.',
      props: {
        label: 'Set up workshop reminders',
        steps: [
          { id: 'schedule', label: 'Schedule', status: 'completed' },
          { id: 'cadence', label: 'Cadence', status: 'current', branch: 'For recurring workshops', description: 'Remind participants one day before each workshop.' },
          { id: 'review', label: 'Review', status: 'pending' },
        ],
        current: 'cadence',
        canAdvance: true,
        blockedReason: '',
        allowBack: true,
      },
    },
    {
      name: 'ready-to-finish',
      label: 'Ready to finish',
      description: 'Use when host validation passed and the final step can be completed.',
      props: {
        label: 'Set up workshop reminders',
        steps: [
          { id: 'schedule', label: 'Schedule', status: 'completed' },
          { id: 'cadence', label: 'Cadence', status: 'completed', branch: 'For recurring workshops' },
          { id: 'review', label: 'Review', status: 'current', description: 'Check the schedule and reminder timing.' },
        ],
        current: 'review',
        canAdvance: true,
        blockedReason: '',
        allowBack: true,
      },
    },
  ],
  HonestState: [
    {
      name: 'verified-zero',
      label: 'Verified zero',
      description: 'Use once the host checked the queue and confirmed it contains no open requests.',
      props: {
        status: 'empty',
        value: '',
        label: 'Files waiting in intake',
        actionLabel: '',
      },
    },
    {
      name: 'source-not-connected',
      label: 'Source not connected',
      description: 'Use before a source is connected so an unmeasured count is never shown as zero.',
      props: {
        status: 'unwired',
        value: '',
        label: 'Files waiting in intake',
        unwiredCopy: 'Connect the workspace to see how many files are waiting.',
        actionLabel: 'Connect workspace',
      },
    },
  ],
  InspectionSummary: [
    {
      name: 'bounded-document',
      label: 'Bounded document inspection',
      description: 'Use when the host read only part of a document and can show a sample from that portion.',
      props: {
        label: 'Workshop facilitator guide.pdf',
        kind: 'pdf',
        readOutcome: 'bounded',
        unreadableReason: 'Only the first 4 pages were available for inspection.',
        counts: [
          { id: 'pages', label: 'Pages read', value: 4 },
          { id: 'links', label: 'Total links', value: null },
        ],
        previewLines: ['Workshop facilitator guide', 'Start with a ten-minute introduction.'],
        warnings: ['previewTruncated'],
        worksheets: [],
      },
    },
    {
      name: 'encrypted-document',
      label: 'Encrypted document',
      description: 'Use when the host could identify the file but could not inspect its contents.',
      props: {
        label: 'Workshop accessibility notes.pdf',
        kind: 'pdf',
        readOutcome: 'unreadable',
        unreadableReason: 'This file is encrypted. Provide an unlocked copy to inspect it.',
        counts: [],
        previewLines: [],
        warnings: [],
        worksheets: [],
      },
    },
  ],
  InterruptPrompt: [
    {
      name: 'choice-required',
      label: 'Choice required',
      description: 'Use when a run needs a choice from a fixed list before the host can continue.',
      props: {
        promptId: 'sample-briefing-audience',
        question: 'Who is the briefing for?',
        context: 'The audience determines how much background to include.',
        choices: [
          { id: 'attendees', label: 'Attendees', description: 'Include background and next steps.' },
          { id: 'facilitators', label: 'Facilitators', description: 'Include materials and session timing.' },
        ],
        selected: '',
        allowFreeText: false,
        canSubmit: false,
        busy: false,
        responsePhase: 'idle',
        submitLabel: 'Continue',
      },
    },
    {
      name: 'response-awaiting-acknowledgment',
      label: 'Response awaiting acknowledgment',
      description: 'Use when the host reports a submitted response is awaiting acknowledgment.',
      props: {
        promptId: 'sample-briefing-audience',
        question: 'Who is the briefing for?',
        context: 'You chose facilitators.',
        choices: [
          { id: 'attendees', label: 'Attendees' },
          { id: 'facilitators', label: 'Facilitators' },
        ],
        selected: 'facilitators',
        allowFreeText: false,
        canSubmit: false,
        busy: true,
        responsePhase: 'pending',
        submitLabel: 'Continue',
      },
    },
  ],
  ReasoningPanel: [
    {
      name: 'summary-first',
      label: 'Summary first',
      description: 'Use for a recommendation in a dense list when readers can open the details on demand.',
      props: {
        label: 'Why start with the shorter guide?',
        summary: 'It covers the two decisions participants need to make during the session.',
        detail: 'The longer guide adds background on scheduling. Keep it as an optional reference.',
        open: false,
      },
    },
    {
      name: 'summary-only',
      label: 'Summary only',
      description: 'Use when the shareable rationale fits in one sentence and there is no detail to open.',
      props: {
        label: 'Why use two shorter sessions?',
        summary: 'Two 45-minute sessions fit every participant’s stated availability.',
        detail: '',
        open: false,
      },
    },
  ],
  SearchProgress: [
    {
      name: 'completed-with-results',
      label: 'Completed with results',
      description: 'Use when the host reports a completed search and knows the number of matches.',
      props: {
        activity: 'Searched workshop materials',
        outcome: 'completed',
        detail: '8 matching documents',
        elapsedSeconds: 6,
        cancellable: false,
      },
    },
    {
      name: 'source-timed-out',
      label: 'Source timed out',
      description: 'Use when the host reports that a source did not finish before the search deadline.',
      props: {
        activity: 'Searched the workshop archive',
        outcome: 'timed_out',
        detail: 'The archive did not respond. Narrow the date range and search again.',
        elapsedSeconds: 30,
        cancellable: false,
      },
    },
  ],
  StatePanel: [
    {
      name: 'clean-revision',
      label: 'Clean revision',
      description: 'Use to review a committed revision when there are no competing patches.',
      props: {
        label: 'Workshop brief · revision 4',
        fields: [
          { id: '/revision', path: '/revision', value: '4', change: 'changed' },
          { id: '/brief/audience', path: '/brief/audience', value: 'Facilitators', change: 'unchanged' },
          { id: '/brief/duration', path: '/brief/duration', value: '45 minutes', change: 'added' },
        ],
        changes: [
          { id: 'rev-4', path: '/revision', change: 'changed', at: '10:22', summary: '3 to 4' },
          { id: 'duration', path: '/brief/duration', change: 'added', at: '10:22', summary: 'Set to 45 minutes' },
        ],
        conflict: '',
      },
    },
    {
      name: 'receiving-patches',
      label: 'Receiving patches',
      description: 'Use when the host is streaming changes and the current fields should remain visible.',
      props: {
        label: 'Workshop brief · sync in progress',
        fields: [
          { id: '/brief/title', path: '/brief/title', value: 'Facilitator briefing', change: 'changed' },
          { id: '/brief/audience', path: '/brief/audience', value: 'Facilitators', change: 'unchanged' },
        ],
        changes: [
          { id: 'title', path: '/brief/title', change: 'changed', at: '10:25', summary: 'Updated the brief title' },
        ],
        conflict: '',
        state: 'streaming',
      },
    },
  ],
  StreamingText: [
    {
      name: 'partial-response',
      label: 'Partial response',
      description: 'Use when the host is still receiving a response and has text to show already.',
      props: {
        label: 'Workshop preparation summary',
        text: 'The venue and facilitator are confirmed. I’m checking which materials participants should read before the session.',
        state: 'streaming',
      },
    },
    {
      name: 'offline-with-draft',
      label: 'Offline with draft',
      description: 'Use when the connection drops after some text arrived and the reader should keep that text.',
      props: {
        label: 'Workshop preparation summary',
        text: 'The venue and facilitator are confirmed.\n\nThe participant materials are still being checked.',
        state: 'offline',
      },
    },
  ],
  SuggestedActions: [
    {
      name: 'research-followups',
      label: 'Research follow-ups',
      description: 'Use after a response when a reader can ask for sources, a comparison, or open questions.',
      props: {
        suggestions: [
          { key: 'sources', label: 'Show the sources', prompt: 'Show the sources for the main claims.' },
          { key: 'compare', label: 'Compare the options', prompt: 'Compare the options by participant effort and preparation time.' },
          { key: 'questions', label: 'List open questions', prompt: 'List the open questions for the facilitator.' },
        ],
        disabled: false,
      },
    },
    {
      name: 'followups-paused',
      label: 'Follow-ups paused',
      description: 'Use when the host is busy and wants to keep possible next prompts visible without accepting one yet.',
      props: {
        suggestions: [
          { key: 'outline', label: 'Draft an outline', prompt: 'Draft a facilitator outline from these notes.' },
          { key: 'shorten', label: 'Make a one-page brief', prompt: 'Condense these notes to a one-page brief.' },
        ],
        disabled: true,
      },
    },
  ],
  ToolCallCard: [
    {
      name: 'read-in-progress',
      label: 'Read in progress',
      description: 'Use when the host reports an active read and can supply elapsed time.',
      props: {
        toolName: 'list_sample_documents',
        phase: 'running',
        summary: 'Listing documents in the workshop folder.',
        input: { folder: 'workshop' },
        output: null,
        errorText: '',
        durationMs: 420,
      },
    },
    {
      name: 'read-failed',
      label: 'Read failed',
      description: 'Use when the host reports that a read failed and the user can recover by reconnecting the source.',
      props: {
        toolName: 'list_sample_documents',
        phase: 'failed',
        summary: 'The workshop folder could not be opened.',
        input: { folder: 'workshop' },
        output: null,
        errorText: 'Reconnect the workshop library and repeat the lookup.',
        durationMs: 980,
      },
    },
  ],
  Transcript: [
    {
      name: 'speaker-handoff',
      label: 'Speaker handoff',
      description: 'Label the person, agent, subagent, and character through one handoff.',
      props: { label: 'West dock handoff', entries: transcriptHandoff },
    },
    {
      name: 'reply-streaming',
      label: 'Reply streaming',
      description: 'Use to show an in-progress reply alongside entries that have already settled.',
      props: {
        label: 'Workshop preparation',
        entries: [
          { id: 'request', speaker: 'user', content: 'What should facilitators prepare?', at: '10:12', status: 'complete' },
          { id: 'scope', speaker: 'system', content: 'The workshop guide was added to the conversation.', at: '10:12', status: 'complete' },
          { id: 'reply', speaker: 'agent', content: 'Bring the participant list and leave time to check the room setup.', at: '10:13', status: 'streaming' },
        ],
        state: 'streaming',
      },
    },
    {
      name: 'message-send-failed',
      label: 'Message failed to send',
      description: 'Use when the host reports that a message failed and the reader still needs its text.',
      props: {
        label: 'Workshop preparation',
        entries: [
          { id: 'reply', speaker: 'agent', content: 'The facilitator guide is ready for review.', at: '10:16', status: 'complete' },
          { id: 'follow-up', speaker: 'user', content: 'Can you list the outstanding accessibility checks?', at: '10:17', status: 'error' },
        ],
      },
    },
  ],
  TranscriptViewer: [
    {
      name: 'live-attribution',
      label: 'Live attribution',
      description: 'Keep the latest speaker and timestamp visible as the sample interview gains turns.',
      props: {
        label: 'Returns interview · Sample transcript',
        currentTime: 12,
        followPlayback: true,
        turns: interviewTurns.slice(0, 3),
      },
    },
    {
      name: 'follow-playback',
      label: 'Follow playback',
      description: 'Use alongside a recording when the current turn should stay visible as playback moves.',
      props: {
        currentTime: 48,
        query: '',
        followPlayback: true,
        actions: [],
      },
    },
    {
      name: 'search-without-matches',
      label: 'Search without matches',
      description: 'Use to show how transcript search reports that a term has no matches.',
      props: {
        query: 'legal review',
        followPlayback: false,
        actions: [],
      },
    },
  ],
  UndoReceipt: [
    {
      name: 'reversal-complete',
      label: 'Reversal complete',
      description: 'Use once the host reports a reversal succeeded and can confirm what was restored.',
      props: {
        actionSummary: 'Moved 3 draft notes into the workshop folder',
        completedAt: 'Moved at 3:14 PM',
        phase: 'reversed',
        statusCopy: 'The 3 drafts are back in their original folders.',
      },
    },
    {
      name: 'reversal-failed',
      label: 'Reversal failed',
      description: 'Use when the host reports that a reversal failed and gives a recovery step.',
      props: {
        actionSummary: 'Moved 3 draft notes into the workshop folder',
        completedAt: 'Moved at 3:14 PM',
        phase: 'reversal-failed',
        statusCopy: 'The original folder is unavailable. Restore access before trying again.',
      },
    },
  ],
};
