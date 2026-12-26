import { workdayRangeExamples, workdayTimeZones } from '../../examples/mcp-workspace/date-duration-views.mjs';

export default {
  Combobox: [{
    name: 'search-projects',
    label: 'Search projects',
    description: 'Choose a project from a host-provided result list.',
    props: { label: 'Project', query: 'des', result: { kind: 'ready', requestId: 0, query: 'des', options: [{ value: 'design', label: 'Design review' }] } },
  }, {
    name: 'no-matches',
    label: 'No matches',
    description: 'Keep the query available when the host finds no matches.',
    props: { query: 'unmatched', result: { kind: 'ready', requestId: 0, query: 'unmatched', options: [] } },
  }],
  Toolbar: [{
    name: 'paragraph-actions',
    label: 'Paragraph actions',
    description: 'Keep formatting buttons together while a sibling paragraph-style picker keeps its own keyboard controls.',
    props: { label: 'Paragraph formatting' },
  }],
  Disclosure: [{
    name: 'expanded-example',
    label: 'Expanded example',
    description: 'Start with the inline example visible when the reader is following a walkthrough.',
    props: { label: 'Example draft', open: true },
  }, {
    name: 'collapsed-formatting-notes',
    label: 'Collapsed formatting notes',
    description: 'Keep notes available while leaving the draft in focus.',
    props: { label: 'Formatting notes', open: false },
  }],
  DateDurationInput: [
    {
      name: 'overnight-handoff',
      label: 'Overnight handoff',
      description: 'Show how a short elapsed duration can finish on the next date.',
      props: { label: 'West Dock handoff', value: workdayRangeExamples[0].value, timeZones: workdayTimeZones },
    },
    {
      name: 'skipped-local-time',
      label: 'Skipped local time',
      description: 'Explain why the start has no valid instant when the clock jumps ahead.',
      props: { label: 'West Dock handoff', value: workdayRangeExamples[1].value, timeZones: workdayTimeZones },
    },
    {
      name: 'repeated-local-time',
      label: 'Repeated local time',
      description: 'Show both offsets when a wall-clock time occurs twice.',
      props: { label: 'West Dock handoff', value: workdayRangeExamples[2].value, timeZones: workdayTimeZones },
    },
  ],
  Calendar: [
    {
      name: 'open-on-today',
      label: 'Open on today',
      description: 'Start with nothing selected and no month named, so the calendar opens on the month of today.',
      props: { label: 'Due date', value: '', month: undefined, min: undefined, max: undefined, unavailableDates: [], markedDates: [] },
    },
    {
      name: 'sunday-first-closures',
      label: 'Sunday first with closures',
      description: 'Start the week on Sunday and strike through the days a site is closed, each with its reason.',
      props: {
        label: 'Delivery date', value: '2026-12-09', month: '2026-12', today: '2026-12-03', min: '2026-12-03', max: '2027-01-15', weekStartsOn: 0,
        unavailableDates: [{ date: '2026-12-24', reason: 'Site closed' }, { date: '2026-12-25', reason: 'Site closed' }, { date: '2026-12-31', reason: 'Stocktake' }],
        markedDates: [{ date: '2026-12-11', label: '3 deliveries booked' }, { date: '2026-12-18', label: '1 delivery booked' }],
      },
    },
    {
      name: 'locked-while-saving',
      label: 'Locked while saving',
      description: 'Keep the requested day readable and every control inert while the host saves it.',
      props: { disabled: true },
    },
  ],
  Accordion: [
    {
      name: 'compare-support-plans',
      label: 'Compare support plans',
      description: 'Let readers keep both plans open while they compare coverage.',
      props: {
        items: [
          { id: 'standard', heading: 'Standard support', detail: 'Email support during business hours. First response within one business day.' },
          { id: 'priority', heading: 'Priority support', detail: 'Email and phone support during business hours. First response within four business hours.' },
          { id: 'escalation', heading: 'Escalations', detail: 'Open a support request and include the incident reference.' },
        ],
        open: ['standard', 'priority'],
        multiple: true,
      },
    },
    {
      name: 'troubleshooting-index',
      label: 'Troubleshooting index',
      description: 'Start with all answers collapsed so readers can scan the issues and open one fix at a time.',
      props: {
        items: [
          { id: 'sign-in', heading: 'I cannot sign in', detail: 'Check the address on your invitation and use your work account.' },
          { id: 'access', heading: 'A shared folder is missing', detail: 'Ask the folder owner to check who has access.' },
          { id: 'updates', heading: 'My changes are missing', detail: 'Reconnect and refresh the page to load the latest version.' },
        ],
        open: [],
        multiple: false,
      },
    },
  ],
  AvailabilityPicker: [
    {
      name: 'handoff-with-conflicts',
      label: 'Handoff with conflicts',
      description: 'Compare a time outside working hours, an overlapping invitation, and a free time for the same attendees.',
      props: {
        proposal: {
          title: 'Reschedule West Dock handoff', attendeeSummary: 'Casey Rivera and Jamie Chen', timeZone: 'America/Los_Angeles',
          durationMinutes: 30, durationOptions: [30, 60],
          slots: [
            { id: 'early', start: '2026-12-09T16:30:00.000Z', end: '2026-12-09T17:00:00.000Z', status: 'conflict', statusDetail: 'Outside working hours' },
            { id: 'overlap', start: '2026-12-09T17:30:00.000Z', end: '2026-12-09T18:00:00.000Z', status: 'busy', statusDetail: 'Casey Rivera and Jamie Chen already booked' },
            { id: 'free', start: '2026-12-09T18:00:00.000Z', end: '2026-12-09T18:30:00.000Z', status: 'free' },
          ],
        },
      },
    },
    {
      name: 'browse-appointment-times',
      label: 'Browse appointment times',
      description: 'Page through a host-calculated shortlist, including unavailable times that explain scheduling gaps.',
      props: {
        proposal: {
          title: 'Implementation office hours', attendeeSummary: '2 attendees', timeZone: 'Europe/London',
          durationMinutes: 15, durationOptions: [15, 30],
          slots: [
            { id: 'mon-am', start: '2026-12-07T09:00:00Z', end: '2026-12-07T09:15:00Z', status: 'free' },
            { id: 'mon-pm', start: '2026-12-07T15:00:00Z', end: '2026-12-07T15:15:00Z', status: 'busy', statusDetail: 'Host is in another meeting' },
            { id: 'tue-am', start: '2026-12-08T10:00:00Z', end: '2026-12-08T10:15:00Z', status: 'free' },
            { id: 'wed-am', start: '2026-12-09T11:00:00Z', end: '2026-12-09T11:15:00Z', status: 'tentative', statusDetail: 'One attendee is tentative' },
            { id: 'thu-pm', start: '2026-12-10T14:30:00Z', end: '2026-12-10T14:45:00Z', status: 'free' },
          ],
        },
      },
    },
    {
      name: 'selected-time-review',
      label: 'Selected time under review',
      description: 'Keep the accepted slot visible and lock changes while the host handles the scheduling request. The selection represents a proposed time.',
      props: {
        disabled: true,
        proposal: {
          title: 'Project handoff', attendeeSummary: '3 attendees', timeZone: 'America/New_York',
          durationMinutes: 45, durationOptions: [45], selectedSlotId: 'thu-am',
          slots: [
            { id: 'wed-am', start: '2026-12-09T15:00:00Z', end: '2026-12-09T15:45:00Z', status: 'conflict', statusDetail: 'Two attendees have conflicts' },
            { id: 'thu-am', start: '2026-12-10T16:00:00Z', end: '2026-12-10T16:45:00Z', status: 'free' },
          ],
        },
      },
    },
  ],
  Breadcrumb: [
    {
      name: 'deep-folder-trail',
      label: 'Deep folder trail',
      description: 'Give people a direct route back through several levels of a document library.',
      props: {
        items: [
          { id: 'workspace', label: 'Workspace', href: '/workspace' },
          { id: 'projects', label: 'Projects', href: '/workspace/projects' },
          { id: 'launch', label: 'Spring launch', href: '/workspace/projects/spring-launch' },
          { id: 'review', label: 'Design review', href: '/workspace/projects/spring-launch/design-review' },
          { id: 'notes', label: 'Notes' },
        ],
      },
    },
    {
      name: 'settings-panel-trail',
      label: 'Trail with a settings panel',
      description: 'Let an in-app settings panel open on request while the workspace remains a link with its own URL.',
      props: {
        items: [
          { id: 'workspace', label: 'Workspace', href: '/workspace' },
          { id: 'settings', label: 'Settings' },
          { id: 'notifications', label: 'Notifications' },
        ],
      },
    },
  ],
  Checkbox: [
    {
      name: 'partial-group-selection',
      label: 'Partially selected group',
      description: 'Show a mixed state on the group checkbox when only some files are selected. Derive it from the host’s accepted selection.',
      props: { label: 'Select all files in this folder', checked: false, indeterminate: true },
    },
    {
      name: 'locked-export-setting',
      label: 'Read-only export setting',
      description: 'Let a person inspect the confirmed setting while reviewing an export configured by the workspace.',
      props: { label: 'Include column headers in the export', checked: false, readOnly: true },
    },
  ],
  ChoiceRow: [
    {
      name: 'combine-result-sources',
      label: 'Multiple search sources',
      description: 'Offer independent filters when search can include several sources at once.',
      props: {
        label: 'Search in', multiple: true, value: ['documents', 'messages'],
        options: [
          { value: 'documents', label: 'Documents', description: 'Shared files and notes' },
          { value: 'messages', label: 'Messages', description: 'Team conversations' },
          { value: 'meetings', label: 'Meetings', description: 'Calendar events' },
        ],
      },
    },
    {
      name: 'locked-format-choice',
      label: 'Export format while preparing',
      description: 'Keep the accepted format visible and disable the choices while the host prepares the export.',
      props: {
        label: 'Export format', multiple: false, value: 'csv', disabled: true,
        options: [{ value: 'csv', label: 'CSV' }, { value: 'xlsx', label: 'Excel' }, { value: 'pdf', label: 'PDF' }],
      },
    },
  ],
  Clipboard: [
    {
      name: 'multiline-config',
      label: 'Copy a configuration snippet',
      description: 'Keep the indentation of a shared configuration sample when a single copy request should include every line.',
      props: { label: 'Export configuration', value: 'export:\n  format: csv\n  includeHeaders: true' },
    },
    {
      name: 'copy-confirmed',
      label: 'Clipboard write confirmed',
      description: 'Show Copied after the host confirms a successful clipboard write.',
      props: { label: 'Support reference', value: 'REF-2048', copied: true },
    },
  ],
  DestinationBatchPicker: [
    {
      name: 'all-items-across-pages',
      label: 'Include the whole batch',
      description: 'Show the exact count across all pages when the host has accepted every prepared item.',
      props: {
        label: 'Move month-end records',
        destinations: [{ key: 'archive', title: 'November close', detail: 'Finance archive' }],
        destinationKey: 'archive', path: [{ id: 'finance', label: 'Finance' }, { id: 'archive', label: 'November close' }],
        items: [
          { key: 'checklist', title: 'Close checklist.pdf', kind: 'file', detail: 'Completed Tuesday' },
          { key: 'review', title: 'Close review', kind: 'meeting', detail: 'Wednesday at 10:00 AM' },
        ],
        selectedKeys: ['checklist', 'review'], selectedItemCount: 4, totalItemCount: 4,
        selectionMode: 'all', page: 2, pageCount: 2, actionLabel: 'Move all items',
      },
    },
    {
      name: 'destination-required',
      label: 'Choose a destination before moving',
      description: 'Keep the prepared selection editable while the host waits for a destination. The move stays unavailable until it is accepted.',
      props: {
        label: 'Sort handoff records',
        destinations: [{ key: 'handoffs', title: 'Project handoffs' }, { key: 'archive', title: 'Closed projects' }],
        destinationKey: '', path: [],
        items: [
          { key: 'handoff', title: 'Handoff notes.docx', kind: 'file', detail: 'Reviewed this morning' },
          { key: 'kickoff', title: 'Kickoff notes.docx', kind: 'file', detail: 'Still in use' },
        ],
        selectedKeys: ['handoff'], selectedItemCount: 1, totalItemCount: 2,
        selectionMode: 'review', page: 1, pageCount: 1, actionLabel: 'Move selected items',
      },
    },
  ],
  Field: [
    {
      name: 'optional-contact-email',
      label: 'Optional contact email',
      description: 'Give the person a reason to supply an email address that they can leave blank.',
      props: { label: 'Work email', required: false, hint: 'Leave blank if you do not need a copy of the report.', error: '' },
    },
    {
      name: 'required-email-before-invite',
      label: 'Required email before inviting',
      description: 'Mark the address as required and explain who receives the invitation before validation runs.',
      props: { label: 'Work email', required: true, hint: 'The invitation goes to this address.', error: '' },
    },
  ],
  FieldGroup: [
    {
      name: 'contact-details',
      label: 'Contact details',
      description: 'Name the group and explain how the host uses the contact information.',
      props: { legend: 'Contact details', hint: 'We use these details to coordinate deliveries.' },
    },
    {
      name: 'delivery-window',
      label: 'Delivery window',
      description: 'Identify a shared constraint across the start and end times.',
      props: { legend: 'Delivery window', hint: 'Use local times at the delivery address.', error: 'Choose an end time after the start.' },
    },
  ],
  FileUpload: [
    {
      name: 'request-local-audio',
      label: 'Request a recording',
      description: 'Use a dedicated audio picker. The host reads and validates the file if playback is offered.',
      props: {
        label: 'Audio file', help: 'MP3 or WAV, up to 10 MB.', accept: '.mp3,.wav,audio/mpeg,audio/wav',
        selectedFiles: [{ id: 'audio', name: 'west-dock-note.mp3', mediaType: 'audio/mpeg', status: 'complete' }],
      },
    },
    {
      name: 'replace-invalid-transcript',
      label: 'Recover a transcript import',
      description: 'Keep a readable transcript while the person replaces a file with an invalid header.',
      props: {
        label: 'Transcript file', help: 'UTF-8 TXT or WebVTT, up to 160 KB.', accept: '.txt,.vtt,text/plain,text/vtt',
        errorMessage: 'The replacement needs a WEBVTT header. The previous transcript is still available.',
        selectedFiles: [{ id: 'transcript', name: 'west-dock-note.txt', mediaType: 'text/plain', status: 'complete' }],
      },
    },
    {
      name: 'single-pdf-request',
      label: 'Request one PDF',
      description: 'Start with an empty picker for one required document. The host validates file type and size.',
      props: {
        label: 'Attach the signed agreement', help: 'One PDF up to 10 MB.', accept: 'application/pdf,.pdf',
        multiple: false, selectedFiles: [],
      },
    },
    {
      name: 'replace-failed-attachment',
      label: 'Replace a failed attachment',
      description: 'Keep successful files visible alongside a file that needs replacing. The host supplies upload results.',
      props: {
        label: 'Attach expense receipts', help: 'PDF or JPEG up to 5 MB per file.', accept: 'application/pdf,.pdf,image/jpeg',
        multiple: true,
        selectedFiles: [
          { id: 'train', name: 'train-receipt.pdf', sizeLabel: '245 KB', mediaType: 'PDF', status: 'complete' },
          { id: 'hotel', name: 'hotel-receipt.jpg', sizeLabel: '8.2 MB', mediaType: 'JPEG', status: 'error', error: 'This file is over 5 MB. Remove it and attach a smaller copy.' },
        ],
      },
    },
  ],
  FilingDestination: [
    {
      name: 'ready-to-file-with-metadata',
      label: 'Ready to file with metadata',
      description: 'Let the person review the destination and required metadata after the host has checked the filename.',
      props: {
        label: 'File meeting minutes',
        locations: [
          { key: 'team', label: 'Team workspace', kind: 'site' },
          { key: 'minutes', parentKey: 'team', label: 'Meeting minutes', kind: 'folder' },
        ],
        expandedKeys: ['team'], locationKey: 'minutes',
        name: 'December planning minutes.pdf', nameStatus: 'available', suggestedName: '',
        allowOverwrite: false, conflictResolution: '',
        fields: [
          { key: 'meeting-date', label: 'Meeting date', kind: 'date', required: true },
          { key: 'meeting-type', label: 'Meeting type', kind: 'choice', required: true, options: [{ value: 'planning', label: 'Planning' }, { value: 'review', label: 'Review' }] },
        ],
        values: { 'meeting-date': '2026-12-04', 'meeting-type': 'planning' },
        confirmLabel: 'File minutes',
      },
    },
    {
      name: 'resolve-name-conflict',
      label: 'Choose how to resolve a duplicate',
      description: 'Wait for an explicit choice when a file already exists. Offer replacement only when the host allows it.',
      props: {
        label: 'Update shared reference',
        locations: [
          { key: 'team', label: 'Team workspace', kind: 'site' },
          { key: 'reference', parentKey: 'team', label: 'Reference files', kind: 'library' },
        ],
        expandedKeys: ['team'], locationKey: 'reference',
        name: 'Team handbook.pdf', nameStatus: 'exists', suggestedName: 'Team handbook (2).pdf',
        allowOverwrite: true, conflictResolution: '', fields: [], values: {}, confirmLabel: 'File handbook',
      },
    },
  ],
  ItemSelector: [
    {
      name: 'nothing-selected-yet',
      label: 'Start with no files selected',
      description: 'Leave inclusion explicit for a handoff that can contain any subset of the available files.',
      props: {
        label: 'Choose files for the handoff', itemSingular: 'file', itemPlural: 'files', actionLabel: 'will be included',
        items: [
          { key: 'plan', label: 'Project plan.pdf', detail: 'Approved version' },
          { key: 'notes', label: 'Handoff notes.docx', detail: 'Updated today' },
          { key: 'contacts', label: 'Project contacts.csv' },
        ],
        selectedKeys: [],
      },
    },
    {
      name: 'review-locked-selection',
      label: 'Review a locked selection',
      description: 'Keep the selected rows and their count readable while the host prepares the requested handoff.',
      props: {
        label: 'Files for the handoff', itemSingular: 'file', itemPlural: 'files', actionLabel: 'will be included',
        items: [
          { key: 'plan', label: 'Project plan.pdf', detail: 'Approved version' },
          { key: 'notes', label: 'Handoff notes.docx', detail: 'Updated today' },
          { key: 'draft', label: 'Planning draft.docx', detail: 'Excluded from this handoff' },
        ],
        selectedKeys: ['plan', 'notes'], disabled: true,
      },
    },
  ],
  PeoplePicker: [
    {
      name: 'nobody-chosen-yet',
      label: 'Nobody chosen yet',
      description: 'Start from an empty field with suggested people ready before anything is typed.',
      props: { label: 'Share with', selected: [] },
    },
    {
      name: 'single-owner',
      label: 'Single owner',
      description: 'Hold one person at a time; choosing someone else asks the host to replace them.',
      props: {
        label: 'Owner', multiple: false, max: undefined, placeholder: 'Search for a new owner',
        selected: [{ id: 'u-marcus', name: 'Marcus Wright', detail: 'Design lead' }],
      },
    },
    {
      name: 'limit-reached',
      label: 'Limit reached',
      description: 'Explain why no one else can be added once the most people allowed are chosen.',
      props: {
        label: 'Approvers', max: 2,
        selected: [{ id: 'u-maria', name: 'Maria Santos' }, { id: 'u-mei', name: 'Mei Tanaka' }],
      },
    },
  ],
  NumberInput: [
    {
      name: 'quarter-hour-estimate',
      label: 'Quarter-hour estimate',
      description: 'Use fractional increments for estimates entered in hours.',
      props: { label: 'Estimated hours', help: 'Adjust in 15-minute steps, up to 8 hours.', value: 1.5, min: 0.25, max: 8, step: 0.25 },
    },
    {
      name: 'quantity-over-limit',
      label: 'Quantity above the limit',
      description: 'Show the rejected number alongside the permitted range so the person can correct it.',
      props: { label: 'Tickets per order', help: 'Choose between 1 and 6 tickets.', error: 'The limit for one order is 6 tickets.', value: 8, min: 1, max: 6, step: 1 },
    },
  ],
  OutputTray: [
    {
      name: 'expand-report-bundle',
      label: 'Expandable report bundle',
      description: 'Lead with the primary report and let readers reveal the supporting files when needed.',
      props: {
        label: 'Report bundle', max: 1,
        items: [
          { key: 'report', title: 'November operating report.pdf', artifactType: 'PDF', note: 'Review before sharing' },
          { key: 'workbook', title: 'November figures.xlsx', artifactType: 'XLSX' },
          { key: 'sources', title: 'Source index.csv', artifactType: 'CSV' },
          { key: 'notes', title: 'Calculation notes.docx', artifactType: 'DOCX' },
        ],
      },
    },
    {
      name: 'show-all-exports',
      label: 'All export formats visible',
      description: 'Show every format immediately when a run returns a short set of interchangeable outputs.',
      props: {
        label: 'Downloads', max: 0,
        items: [
          { key: 'csv', title: 'Open issues.csv', artifactType: 'CSV', note: 'For importing into another tool' },
          { key: 'xlsx', title: 'Open issues.xlsx', artifactType: 'XLSX', note: 'For reviewing in a spreadsheet' },
        ],
      },
    },
  ],
  Pagination: [
    {
      name: 'short-results',
      label: 'Short results list',
      description: 'Make every page directly available when the complete set fits in the navigation row.',
      props: { page: 1, pageCount: 3, siblingCount: 1 },
    },
    {
      name: 'compact-long-results',
      label: 'Compact navigation for many results',
      description: 'Keep the current page, endpoints, and previous and next controls visible in a narrow results panel.',
      props: { page: 48, pageCount: 96, siblingCount: 0 },
    },
  ],
  PromptComposer: [
    {
      name: 'short-search-question',
      label: 'Short search question',
      description: 'Start with an empty composer and an explicit Search action for a short question about shared files.',
      props: {
        label: 'Search question', value: '', placeholder: 'Which contracts renew next month?',
        maxlength: 240, sendLabel: 'Search', disclaimer: '',
      },
    },
    {
      name: 'draft-during-response',
      label: 'Draft during a response',
      description: 'Let a person prepare the next question while the host is still working on the previous one.',
      props: {
        label: 'Follow-up question', value: 'Compare those totals with last quarter.',
        placeholder: 'Ask a follow-up', busy: true,
      },
    },
  ],
  QuickPromptChips: [
    {
      name: 'frequent-one-step-prompts',
      label: 'Frequent one-step prompts',
      description: 'Keep the two most frequent shortcuts visible in a narrow composer and let people reveal the rest.',
      props: {
        label: 'Drafting shortcuts', max: 2,
        chips: [
          { key: 'shorten', label: 'Shorten', steps: [{ label: 'Shorten the draft', prompt: 'Shorten this draft to one paragraph and keep the main request.' }] },
          { key: 'actions', label: 'Find action items', steps: [{ label: 'Find action items', prompt: 'List the action items and any owners already named in this draft.' }] },
          { key: 'subject', label: 'Suggest a subject', steps: [{ label: 'Suggest a subject line', prompt: 'Suggest a short subject line that makes the next action clear.' }] },
        ],
      },
    },
    {
      name: 'multi-step-handoff',
      label: 'Multi-step handoff',
      description: 'Offer a sequence that the host runs in order, with the step count shown on its shortcut.',
      props: {
        label: 'Handoff shortcuts', max: 0,
        chips: [
          {
            key: 'prepare-handoff', label: 'Prepare a handoff',
            steps: [
              { label: 'Collect open work', prompt: 'Summarize the open work and its owners from the project notes.' },
              { label: 'Identify blockers', prompt: 'List blockers and decisions that still need an owner.' },
              { label: 'Draft the update', prompt: 'Draft a handoff update that groups next actions by owner.' },
            ],
          },
          { key: 'review-risks', label: 'Review risks', steps: [{ label: 'Review risks', prompt: 'List the risks that could change the handoff date.' }] },
        ],
      },
    },
  ],
  RecordList: [
    {
      name: 'open-incidents',
      label: 'Open an incident record',
      description: 'Use the list as navigation when opening a row takes the person to a separate record page.',
      props: {
        label: 'Recent incidents', selectable: false,
        records: [
          { id: 'sync', title: 'Delayed file sync', kind: 'Investigating', tone: 'warning', meta: 'Updated 12 minutes ago', note: 'New uploads are taking longer to appear.' },
          { id: 'export', title: 'Report export failures', kind: 'Resolved', tone: 'success', meta: 'Updated yesterday' },
        ],
      },
    },
    {
      name: 'no-matching-records',
      label: 'No records match the filters',
      description: 'Explain which filter produced no results and give the person a way to broaden the search.',
      props: {
        label: 'Open incidents assigned to me', records: [], selectable: false,
        emptyNote: 'No open incidents are assigned to you. Clear the assignee filter to see the full queue.',
      },
    },
  ],
  ResizeHandle: [
    {
      name: 'leading-navigation-pane',
      label: 'Leading pane at minimum width',
      description: 'Show a navigation pane before the separator at its minimum usable width, with narrowing unavailable.',
      props: { label: 'Resize the navigation pane', edge: 'leading', value: 180, min: 180, max: 280 },
    },
    {
      name: 'trailing-inspector-pane',
      label: 'Trailing inspector pane',
      description: 'Resize the inspector after the separator. Keyboard and drag direction follow the trailing edge.',
      props: { label: 'Resize the inspector', edge: 'trailing', value: 360, min: 280, max: 520 },
    },
  ],
  RichComposer: [
    {
      name: 'formatted-meeting-notes',
      label: 'Formatted meeting notes',
      description: 'Keep rich headings, lists, and emphasis in a draft supplied as sanitized HTML by the host.',
      props: {
        label: 'Meeting notes', maxVisibleLength: 0, countCopy: '',
        html: '<h2>Decisions</h2><ul><li>Publish the draft on Friday.</li><li>Ask <strong>Finance</strong> to review totals.</li></ul>',
      },
    },
    {
      name: 'short-formatted-reply',
      label: 'Short formatted reply',
      description: 'Show a host-supplied character count and limit pasted or dropped content in a short reply. The host enforces the limit at submission.',
      props: {
        label: 'Reply', html: '<p>Please review the <strong>attached summary</strong> by Friday.</p>',
        maxVisibleLength: 160, countCopy: '45 of 160 characters',
      },
    },
  ],
  Slider: [
    {
      name: 'fractional-playback-speed',
      label: 'Fractional playback speed',
      description: 'Adjust playback in quarter-speed steps and announce the current multiplier in words.',
      props: { label: 'Playback speed', value: 1.25, min: 0.5, max: 2, step: 0.25, valueText: '1.25 times normal speed' },
    },
    {
      name: 'fixed-volume-during-preview',
      label: 'Fixed volume during preview',
      description: 'Show the volume the host has accepted while locking adjustment during a preview.',
      props: { label: 'Preview volume', value: 75, min: 0, max: 100, step: 5, valueText: '75 percent', disabled: true },
    },
  ],
  Stepper: [
    {
      name: 'first-step',
      label: 'Start of a setup flow',
      description: 'Show the first task and the steps ahead when setup starts.',
      props: {
        current: 'source',
        steps: [
          { id: 'source', label: 'Connect a source', status: 'current' },
          { id: 'scope', label: 'Choose folders', status: 'pending' },
          { id: 'review', label: 'Review access', status: 'pending' },
        ],
      },
    },
    {
      name: 'completed-review',
      label: 'Completed review checklist',
      description: 'Show the full sequence as completed after the host confirms all steps are done.',
      props: {
        current: '',
        steps: [
          { id: 'source', label: 'Verify sources', status: 'done' },
          { id: 'changes', label: 'Review changes', status: 'done' },
          { id: 'save', label: 'Save review', status: 'done' },
        ],
      },
    },
  ],
  Toggle: [
    {
      name: 'optional-digest',
      label: 'Optional weekly digest',
      description: 'Let people opt in to a recurring update using position labels that explain the delivery choice.',
      props: {
        label: 'Weekly email digest', checked: false, onLabel: 'Send weekly', offLabel: 'Do not send',
        description: 'Summarize changes in projects you follow.',
      },
    },
    {
      name: 'workspace-managed-setting',
      label: 'Workspace-managed notification setting',
      description: 'Show a confirmed setting that people can inspect when the workspace manages changes.',
      props: {
        label: 'Security notifications', checked: true, onLabel: 'Send alerts', offLabel: 'Do not send',
        description: 'Your workspace manages this setting.', readOnly: true,
      },
    },
  ],
  TreeView: [
    {
      name: 'select-files-across-folders',
      label: 'Select files across folders',
      description: 'Use multiple selection to stage files from separate expanded branches. Keep the accepted keys in host state.',
      props: {
        label: 'Files for the review', selectionMode: 'multiple',
        expandedKeys: ['drafts', 'reference'], selectedKeys: ['plan', 'timeline'],
        nodes: [
          { key: 'drafts', label: 'Drafts', kind: 'folder' },
          { key: 'plan', parentKey: 'drafts', label: 'Project plan.docx', kind: 'file' },
          { key: 'notes', parentKey: 'drafts', label: 'Planning notes.docx', kind: 'file' },
          { key: 'reference', label: 'References', kind: 'folder' },
          { key: 'timeline', parentKey: 'reference', label: 'Delivery timeline.xlsx', kind: 'file' },
        ],
      },
    },
    {
      name: 'folder-load-error',
      label: 'Retry a folder that failed to load',
      description: 'Report a branch fetch failure beside the affected folder while keeping available locations usable.',
      props: {
        label: 'Browse project folders', selectionMode: 'single',
        expandedKeys: ['library', 'archive'], selectedKeys: ['active'],
        nodes: [
          { key: 'library', label: 'Project library', kind: 'library' },
          { key: 'active', parentKey: 'library', label: 'Active projects', kind: 'folder' },
          { key: 'archive', parentKey: 'library', label: 'Closed projects', kind: 'folder', hasChildren: true, childrenStatus: 'error', childrenError: 'Could not load archived folders.' },
        ],
      },
    },
  ],
  ControlTile: [
    {
      name: 'waiting-for-an-answer',
      label: 'Waiting for an answer',
      description: 'A change was asked for and the service has not answered, so the last reported position stays on screen.',
      props: {
        label: 'Nightly import', detail: 'Runs at two in the morning', checked: false, condition: 'pending',
        reason: undefined, until: undefined, now: undefined,
      },
    },
    {
      name: 'not-responding',
      label: 'Not responding',
      description: 'A device that cannot be reached, with what was last known about it and why the switch is paused.',
      props: {
        label: 'Garden pump', detail: 'Behind the greenhouse', checked: true, condition: 'unavailable',
        reason: 'It has not answered since this morning. Check that it has power.', until: undefined, now: undefined,
      },
    },
  ],
};
