export default {

  ActionBar: [
    { name: 'with-actions', label: 'With actions', description: 'Show a host-owned action strip with its configured actions.', props: { title: 'Review actions', state: 'ready' } },
    { name: 'empty-actions', label: 'Empty actions', description: 'Show the action strip while it has no projected controls.', props: { title: 'No actions', state: 'empty' } },
  ],
  ChatPanel: [
    { name: 'ready-chat', label: 'Ready conversation', description: 'Show the conversation surface with transcript and composer slots.', props: { title: 'Support chat', state: 'ready' } },
    { name: 'offline-chat', label: 'Offline conversation', description: 'Show the last available conversation while disconnected.', props: { title: 'Support chat', state: 'offline' } },
  ],
  CitationList: [
    { name: 'with-citations', label: 'With citations', description: 'Show retrieved citations in a compact list.', props: { title: 'Sources', state: 'ready' } },
    { name: 'loading-citations', label: 'Loading citations', description: 'Show the citation list while retrieval is in progress.', props: { title: 'Sources', state: 'loading' } },
  ],
  CodeBlock: [
    { name: 'javascript-code', label: 'JavaScript code', description: 'Show a JavaScript code block.', props: { title: 'Example', code: 'const answer = 42;', language: 'javascript', state: 'ready' } },
    { name: 'loading-code', label: 'Loading code', description: 'Show the code surface while content is loading.', props: { title: 'Example', state: 'loading' } },
  ],
  DateRange: [
    { name: 'selected-range', label: 'Selected range', description: 'Show an editable selected date range.', props: { title: 'Date range', start: '2026-01-01', end: '2026-01-31', state: 'ready' } },
    { name: 'empty-range', label: 'Empty range', description: 'Show a date range control with no selection.', props: { title: 'Date range', state: 'empty' } },
  ],
  DetailPanel: [
    { name: 'with-detail', label: 'With detail', description: 'Show a detail panel with supporting copy.', props: { title: 'Details', detail: 'Additional information', state: 'ready' } },
    { name: 'loading-detail', label: 'Loading detail', description: 'Show the detail panel while content is loading.', props: { title: 'Details', state: 'loading' } },
  ],
  MessageViewer: [
    { name: 'message', label: 'Message', description: 'Show a message with supporting detail.', props: { title: 'Assistant', detail: 'Here is the result.', state: 'ready' } },
    { name: 'offline-message', label: 'Offline message', description: 'Show the last available message while disconnected.', props: { title: 'Assistant', detail: 'Last known result', state: 'offline' } },
  ],
  NotificationCenter: [
    { name: 'notifications', label: 'Notifications', description: 'Show the notification center with its current items.', props: { title: 'Notifications', items: [{ label: 'Ready' }], state: 'ready' } },
    { name: 'empty-notifications', label: 'Empty notifications', description: 'Show the notification center with no notifications.', props: { title: 'Notifications', state: 'empty' } },
  ],
  PermissionGrant: [
    { name: 'grant-request', label: 'Grant request', description: 'Ask the person to grant access.', props: { title: 'Access needed', detail: 'Allow access to continue', state: 'ready' } },
    { name: 'grant-loading', label: 'Loading request', description: 'Show the permission request while it loads.', props: { title: 'Access needed', state: 'loading' } },
  ],
  PreflightReport: [
    { name: 'passing-checks', label: 'Passing checks', description: 'Show a completed preflight report.', props: { title: 'Preflight', items: [{ label: 'Policy', status: 'passed' }], state: 'ready' } },
    { name: 'failed-checks', label: 'Failed checks', description: 'Show a preflight report with a failed check.', props: { title: 'Preflight', items: [{ label: 'Policy', status: 'failed' }], state: 'ready' } },
  ],
  ProgressGauge: [
    { name: 'half-complete', label: 'Half complete', description: 'Show progress at fifty percent.', props: { title: 'Progress', value: 50, max: 100, state: 'ready' } },
    { name: 'complete', label: 'Complete', description: 'Show completed progress.', props: { title: 'Progress', value: 100, max: 100, state: 'ready' } },
  ],
  SearchResultList: [
    { name: 'results', label: 'Results', description: 'Show search results.', props: { title: 'Search', items: [{ label: 'Result' }], state: 'ready' } },
    { name: 'no-results', label: 'No results', description: 'Show an empty search result list.', props: { title: 'Search', state: 'empty' } },
  ],
  Sparkline: [
    { name: 'upward-trend', label: 'Upward trend', description: 'Show an upward trend.', props: { title: 'Trend', values: [1, 3, 5], state: 'ready' } },
    { name: 'downward-trend', label: 'Downward trend', description: 'Show a downward trend.', props: { title: 'Trend', values: [5, 3, 1], state: 'ready' } },
  ],
  TagsInput: [
    { name: 'with-tags', label: 'With tags', description: 'Show editable tags.', props: { title: 'Tags', tags: ['one'], placeholder: 'Add a tag', state: 'ready' } },
    { name: 'empty-tags', label: 'Empty tags', description: 'Show the tag editor with no tags.', props: { title: 'Tags', placeholder: 'Add a tag', state: 'ready' } },
  ],
  ThreadList: [
    { name: 'threads', label: 'Threads', description: 'Show a list of threads.', props: { title: 'Threads', items: [{ label: 'First thread' }], state: 'ready' } },
    { name: 'empty-threads', label: 'Empty threads', description: 'Show an empty thread list.', props: { title: 'Threads', state: 'empty' } },
  ],
  TriageQueue: [
    { name: 'queue', label: 'Queue', description: 'Show triage items.', props: { title: 'Triage', items: [{ label: 'Review item' }], state: 'ready' } },
    { name: 'empty-queue', label: 'Empty queue', description: 'Show an empty triage queue.', props: { title: 'Triage', state: 'empty' } },
  ],
  Badge: [{
    name: 'verified-revision',
    label: 'Verified revision',
    description: 'Mark a revision with successful checks.',
    props: { label: 'Verified', tone: 'success', variant: 'outline' },
  }, {
    name: 'blocked-import',
    label: 'Blocked import',
    description: 'Flag a result that needs correction before it can be used.',
    props: { label: 'Import blocked', tone: 'danger', variant: 'solid' },
  }],
  Button: [{
    name: 'mobile-action',
    label: 'Full-width mobile action',
    description: 'Give a primary action the full width of a narrow footer.',
    props: { label: 'Review changes', block: true, size: 'lg' },
  }, {
    name: 'pending-save',
    label: 'Save in progress',
    description: 'Show that a save has started and prevent duplicate activation.',
    props: { label: 'Saving draft', busy: true },
  }],
  Canvas: [{
    name: 'guided-reading',
    label: 'Guided reading',
    description: 'Use a centered reading measure for a focused review that the host closes when finished.',
    props: { heading: 'Revenue review', subheading: 'Read the three-month summary', measure: 'centred', dismissible: false },
  }],
  DecisionCard: [{
    name: 'cancellation-recorded',
    label: 'Cancellation recorded',
    description: 'Show the host’s receipt after a meeting cancellation succeeds.',
    props: { decision: 'approved', execution: 'succeeded', statusCopy: 'Canceled and attendees notified' },
  }],
  DecisionLog: [{
    name: 'latest-decisions-first',
    label: 'Latest decisions first',
    description: 'Lead with the most recent meeting when catching up on changes to a decision.',
    props: { newestFirst: true },
  }],
  Eyebrow: [{
    name: 'section-context',
    label: 'Section context',
    description: 'Use the quiet treatment above a heading to identify the part of an application it belongs to.',
    props: { text: 'Workspace settings', variant: 'default' },
  }],
  FilterBar: [{
    name: 'filters-unavailable',
    label: 'Filters unavailable',
    description: 'Keep the selected filter and counts readable while the host refreshes the queue.',
    props: { disabled: true },
  }],
  Meter: [{
    name: 'unused-capacity',
    label: 'Unused capacity',
    description: 'Show a measured zero on a known scale.',
    props: { value: 0, reading: '0 of 100 GB used' },
  }, {
    name: 'at-limit',
    label: 'At the limit',
    description: 'Show that all of the available capacity is in use.',
    props: { value: 100, reading: '100 of 100 GB used' },
  }, {
    name: 'over-limit',
    label: 'Over the limit',
    description: 'Show the measured overage with a full track and the actual reading.',
    props: { value: 112, reading: '112 of 100 GB used · 12 GB over limit' },
  }],
  Heading: [{
    name: 'page-title',
    label: 'Page title',
    description: 'Name the whole surface with the page rank.',
    props: { text: 'Document review', headingLevel: 'h1', rank: 'page' },
  }, {
    name: 'compact-title',
    label: 'Compact title',
    description: 'Name a small group without changing its place in the document outline.',
    props: { text: 'Review queue', headingLevel: 'h3', rank: 'subsection' },
  }],
  Section: [{
    name: 'named-queue',
    label: 'Named region',
    description: 'Give a review queue an accessible region name.',
    props: { label: 'Review queue' },
  }, {
    name: 'unnamed-group',
    label: 'Unnamed group',
    description: 'Group related content without adding a landmark.',
    props: { label: undefined },
  }],
  NavItem: [{
    name: 'rail-destination',
    label: 'Rail destination',
    description: 'Use the icon rail when the parent navigation keeps category names in a second pane.',
    props: { level: 'rail', chevron: false },
  }],
  PersonProfile: [{
    name: 'directory-without-photo',
    label: 'Directory without a photo',
    description: 'Use an initials fallback when the directory has identity details but no image.',
    props: { imageUrl: undefined, contactActions: [{ action: 'email', label: 'Email' }] },
  }],
  Progress: [{
    name: 'work-without-a-total',
    label: 'Work without a total',
    description: 'Show background work when the number of items is still unknown.',
    props: { label: 'Checking uploaded files', value: null, showValue: false, size: 'sm' },
  }, {
    name: 'completed-with-a-count',
    label: 'Completed with a count',
    description: 'Show a finished run with a known number of items.',
    props: { label: '24 files copied', value: 24, max: 24, tone: 'success' },
  }],
  SegmentedControl: [{
    name: 'small-toolbar-range',
    label: 'Small strip for a toolbar',
    description: 'Pick a time range beside a chart, with one range not available yet.',
    props: {
      label: 'Time range', size: 'sm', value: 'week',
      options: [
        { value: 'day', label: 'Day' }, { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' }, { value: 'year', label: 'Year', disabled: true },
      ],
    },
  }, {
    name: 'full-width-units',
    label: 'Full width',
    description: 'Share the width of a narrow panel between two units.',
    props: { label: 'Units', stretch: true, value: 'metric', options: [{ value: 'metric', label: 'Metric' }, { value: 'imperial', label: 'Imperial' }] },
  }],
  OptionCards: [{
    name: 'theme-swatches',
    label: 'Theme with colour swatches',
    description: 'Compare themes by the colours they use.',
    props: {
      label: 'Theme', value: 'harbour',
      options: [
        { value: 'harbour', label: 'Harbour', description: 'Cool greys with a teal accent.', preview: { kind: 'swatch', colors: [{ red: 16, green: 32, blue: 43 }, { red: 61, green: 214, blue: 208 }, { red: 233, green: 241, blue: 244 }] } },
        { value: 'orchard', label: 'Orchard', description: 'Warm paper with a leaf green accent.', preview: { kind: 'swatch', colors: [{ red: 250, green: 246, blue: 239 }, { red: 62, green: 124, blue: 70 }, { red: 58, green: 46, blue: 36 }] } },
        { value: 'dusk', label: 'Dusk', description: 'Deep violet with a soft coral accent.', preview: { kind: 'swatch', colors: [{ red: 38, green: 28, blue: 58 }, { red: 240, green: 138, blue: 120 }, { red: 244, green: 236, blue: 246 }] } },
      ],
    },
  }, {
    name: 'plans-without-pictures',
    label: 'Plans compared in words',
    description: 'Compare plans by price and what each includes, with one that cannot be chosen.',
    props: {
      label: 'Plan', value: 'team',
      options: [
        { value: 'solo', label: 'Solo', meta: '$8 a month', description: 'One person and five projects.' },
        { value: 'team', label: 'Team', meta: '$24 a month', description: 'Up to ten people and shared projects.' },
        { value: 'large', label: 'Organisation', meta: 'Priced on request', description: 'Not available until your address is verified.', disabled: true },
      ],
    },
  }],
  SectionIndex: [{
    name: 'settings-page',
    label: 'Settings page',
    description: 'List the parts of one settings page without group headings or counts.',
    props: {
      label: 'Settings on this page', currentId: 'notifications',
      groups: [{ sections: [
        { id: 'profile', label: 'Profile' }, { id: 'notifications', label: 'Notifications' },
        { id: 'privacy', label: 'Privacy' }, { id: 'export', label: 'Export your data' },
      ] }],
    },
  }, {
    name: 'review-with-counts',
    label: 'Review with counts',
    description: 'Show how much is left to read in each part of a long review.',
    props: {
      label: 'In this review', currentId: 'changes',
      groups: [
        { label: 'To read', sections: [{ id: 'changes', label: 'Changed clauses', count: 14 }, { id: 'questions', label: 'Open questions', count: 5 }] },
        { label: 'For reference', sections: [{ id: 'unchanged', label: 'Unchanged clauses', count: 62 }, { id: 'definitions', label: 'Definitions', count: 0 }] },
      ],
    },
  }],
  Countdown: [{
    name: 'one-line',
    label: 'On one line',
    description: 'Fit a finished countdown into a row of text.',
    props: { label: 'Draft review', elapsedLabel: 'Review has closed', variant: 'inline' },
  }],
  RadioGroup: [{
    name: 'record-density',
    label: 'Choose a record density',
    description: 'Compare a few short display choices in a horizontal group with room for each label.',
    props: {
      name: 'record-density', label: 'Display density', orientation: 'horizontal', value: 'comfortable',
      options: [{ value: 'compact', label: 'Compact' }, { value: 'comfortable', label: 'Comfortable' }],
    },
  }],
  Separator: [{
    name: 'unlabeled-section-break',
    label: 'Unlabeled section break',
    description: 'Separate two already titled sections with a plain horizontal rule.',
    props: { label: '' },
  }],
  SplitShell: [{
    name: 'collapsed-navigation',
    label: 'Collapsed navigation',
    description: 'Keep the navigation rail visible while leaving more room for the main workspace.',
    props: { collapsed: true },
  }, {
    name: 'trailing-inspector',
    label: 'Trailing inspector',
    description: 'Put a resizable details pane after the work area.',
    props: { primaryWidth: 320, min: 240, max: 460, handleEdge: 'trailing', handleLabel: 'Resize the inspector' },
  }],
  Stack: [{
    name: 'compact-action-row',
    label: 'Compact action row',
    description: 'Keep related actions close and wrap when the available width runs out.',
    props: { gap: '1', justify: 'end', wrap: true },
  }, {
    name: 'section-stack',
    label: 'Section stack',
    description: 'Give consecutive sections room and align their inline edges.',
    props: { direction: 'column', gap: '6', align: 'stretch' },
  }],
  StatusPill: [{
    name: 'ready-for-review',
    label: 'Ready for review',
    description: 'Identify an item that can move to review.',
    props: { label: 'Ready for review', tone: 'success' },
  }, {
    name: 'waiting-for-sync',
    label: 'Waiting for sync',
    description: 'Keep a pending synchronization state visible beside the record.',
    props: { label: 'Waiting for sync', tone: 'info' },
  }],
  Tabs: [{
    name: 'unread-activity',
    label: 'Unread activity',
    description: 'Use a compact set of views with a count where people need to catch up.',
    props: {
      tabs: [{ id: 'all', label: 'All activity' }, { id: 'unread', label: 'Unread', badge: '4' }],
      current: 'unread', variant: 'pill',
    },
  }],
  Text: [{
    name: 'recovery-instructions',
    label: 'Recovery instructions',
    description: 'Tell the reader how to recover records rejected by an import.',
    props: { text: 'Add email addresses to the four rejected rows, then import those rows again.' },
  }, {
    name: 'scope-note',
    label: 'Scope note',
    description: 'Set a quiet supporting paragraph below a result.',
    props: { text: 'The count covers this workspace and excludes archived projects.', tone: 'muted' },
  }],
  Textarea: [{
    name: 'review-submitted-note',
    label: 'Review a submitted note',
    description: 'Let readers select and copy a recorded note while keeping edits unavailable.',
    props: { label: 'Submitted handoff', help: '', required: false, rows: 3, readOnly: true },
  }],
  TextInput: [{
    name: 'workspace-search',
    label: 'Workspace search',
    description: 'Use a filled search field on a sidebar and give it a descriptive label.',
    props: { label: 'Search documents', value: '', type: 'search', placeholder: 'Search by title or owner', variant: 'filled' },
  }],
  InlineEdit: [{
    name: 'unnamed-value',
    label: 'Unnamed value',
    description: 'Show the placeholder in place of a value nobody has set, with the edit button beside it.',
    props: { label: 'Board name', value: '', placeholder: 'Untitled board', required: false },
  }, {
    name: 'saving',
    label: 'Saving a rename',
    description: 'Keep the accepted value on screen and block further edits while the host saves.',
    props: { busy: true },
  }, {
    name: 'refused-rename',
    label: 'Refused rename',
    description: 'Keep the editor open on what was typed and say why the host refused it.',
    props: { errorMessage: 'A project with this name already exists.' },
  }, {
    name: 'read-only-value',
    label: 'Read-only value',
    description: 'Show a value people can read and copy when they may not rename it.',
    props: { readOnly: true },
  }],
  Timeline: [{
    name: 'latest-milestone',
    label: 'Latest milestone',
    description: 'Use a one-item window to show the current milestone in a narrow sidebar.',
    props: { label: 'Latest briefing milestone', windowSize: 1 },
  }],
  PresenceStack: [
    {
      name: 'two-people',
      label: 'Two people, small',
      description: 'A quiet header mark for two people with the same document open.',
      props: { size: 'sm', people: [{ id: 'amara', name: 'Amara Okafor', detail: 'Editing' }, { id: 'mei', name: 'Mei Tanaka' }] },
    },
    {
      name: 'busy-room',
      label: 'A busy room, large',
      description: 'Five avatars and a count for everyone else in a shared workspace.',
      props: {
        size: 'lg', visibleCount: 5,
        people: [
          { id: 'amara', name: 'Amara Okafor', detail: 'Presenting' }, { id: 'jonas', name: 'Jonas Lindqvist' }, { id: 'mei', name: 'Mei Tanaka' },
          { id: 'rafael', name: 'Rafael Souza' }, { id: 'priya', name: 'Priya Nair' }, { id: 'tomas', name: 'Tomas Novak' },
          { id: 'leila', name: 'Leila Haddad' }, { id: 'oskar', name: 'Oskar Berg' }, { id: 'nia', name: 'Nia Campbell' },
        ],
      },
    },
  ],
};
