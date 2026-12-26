import { discoveryCalendar, discoveryServices, sampleInterview } from '../../examples/mcp-workspace/discovery.mjs';
import { returnsProcess } from '../../examples/mcp-workspace/discovery-outcomes.mjs';
import { handoffSlides, shiftReportPages } from '../../examples/mcp-workspace/render-review-views.mjs';
import { editorialViews } from '../../examples/mcp-workspace/editorial-views.mjs';
import { accountRow, capacityChart, capacityWindow, serviceAccounts } from '../../examples/mcp-workspace/service-health-fixture.mjs';

export default {
  ListRow: [{
    name: 'service-account-load',
    label: 'Service account load',
    description: 'Show an account label, provider, lifecycle, active load and recent trend.',
    props: { ...accountRow(serviceAccounts[0]), tone: 'warning' },
  }],
  Chart: [{
    name: 'capacity-review-threshold',
    label: 'Capacity and review threshold',
    description: 'Compare observed runs with the forecast and keep pending periods distinct.',
    props: { ...capacityChart, note: capacityWindow.summary },
  }],
  DeckBuilder: [
    {
      name: 'shift-handoff-deck',
      label: 'Shift handoff deck',
      description: 'Preview an ordered set of short slides for an operations handoff.',
      props: {
        deck: { title: 'West Dock shift handoff', slides: handoffSlides.map(({ heading, lines }) => ({ heading, lines })) },
      },
    },
  ],
  RenderedPageViewer: [
    {
      name: 'report-page-overview',
      label: 'Report page overview',
      description: 'Offer an accessible thumbnail outline for the accepted shift report.',
      props: { pages: shiftReportPages, page: 1, view: 'overview', acceptedRevision: 'render-1', updateStatus: 'accepted' },
    },
    {
      name: 'report-page-after-refresh',
      label: 'Accepted page after failed refresh',
      description: 'Keep the current page and readable content available when a newer render fails.',
      props: { pages: shiftReportPages, page: 2, view: 'inspect', acceptedRevision: 'render-1', updateStatus: 'failed' },
    },
  ],
  ArtifactPreview: [
    {
      name: 'shift-report-source',
      label: 'Shift report source',
      description: 'Keep the accepted source readable and offer a host-owned download.',
      props: { title: 'West Dock shift report', description: 'Read the accepted inspection and receiving summary.', artifactType: 'Text report', status: 'ready', downloadable: true },
    },
  ],
  ProcessMap: [
    {
      name: 'returns-approval',
      label: 'Returns approval with citations',
      description: 'Show each step and the transcript time that supports it.',
      props: { label: 'Returns approval process', steps: returnsProcess, interactive: false },
    },
    {
      name: 'document-handoff',
      label: 'Document handoff outline',
      description: 'Show a longer sequence as an ordered outline with notes where they are available.',
      props: {
        label: 'Document handoff',
        steps: [
          { id: 'draft', label: 'Prepare the draft' },
          { id: 'check', label: 'Check linked sources', description: 'Open each cited note before sending for review.' },
          { id: 'assign', label: 'Assign a reviewer' },
          { id: 'review', label: 'Review changes' },
          { id: 'handoff', label: 'Send the accepted copy' },
        ],
      },
    },
  ],
  Banner: [
    {
      name: 'calendar-prefill',
      label: 'Calendar prefill',
      description: 'Name the calendar source and which fields remain editable.',
      props: {
        tone: 'info',
        message: `Imported from ${discoveryCalendar.name}. Meeting title, date, start time, duration, and participants are editable.`,
      },
    },
    {
      name: 'service-degradation',
      label: 'Service degradation',
      description: 'Show a service outage and the local work that can continue.',
      props: { tone: 'warning', message: discoveryServices[3].detail, actionLabel: discoveryServices[3].recovery },
    },
  ],
  AttachmentChip: [
    {
      name: 'upload-in-progress',
      label: 'Upload in progress',
      description: 'Show the receipt for a file the host is uploading, with file actions unavailable.',
      props: {
        itemKey: 'upload-brief',
        name: 'venue-floor-plan.pdf',
        sizeBytes: 458752,
        statusText: 'Uploading',
        failed: false,
        busy: true,
        removable: false,
        recoveryLabel: '',
        copyLabel: '',
      },
    },
    {
      name: 'awaiting-inspection',
      label: 'Awaiting file inspection',
      description: 'Show a queued attachment before the host has determined its file type or size.',
      props: {
        itemKey: 'queued-photo',
        name: 'venue-photo',
        kind: 'unknown',
        sizeBytes: null,
        statusText: '',
        failed: false,
        removable: true,
        recoveryLabel: '',
        copyLabel: '',
      },
    },
  ],
  ChannelMessagePreview: [
    ...editorialViews.map(view => ({
      name: view.resourceId,
      label: view.title,
      description: view.description,
      props: view.answer().props,
    })),
    {
      name: 'group-chat-draft',
      label: 'Group chat draft',
      description: 'Verify the participants and plain message text before requesting a send to a group chat.',
      props: {
        destinationKind: 'chat',
        teamName: '',
        channelName: '',
        participants: ['Jamie Chen', 'Nia Okafor'],
        authorName: 'Alex Rivera',
        segments: [{ type: 'text', text: 'The venue confirmed that we can start setup at 8 AM.' }],
        attachments: [],
        importance: 'normal',
        replyTo: null,
      },
    },
    {
      name: 'posting-restricted',
      label: 'Posting restricted',
      description: 'Keep a channel draft editable when the host has found that the author cannot post there.',
      props: {
        teamName: 'Event crew',
        channelName: 'Announcements',
        authorName: 'Morgan Ellis',
        subject: 'Doors open at 9 AM',
        segments: [{ type: 'text', text: 'Check-in opens at 9 AM at the north entrance.' }],
        attachments: [],
        importance: 'normal',
        replyTo: null,
        blockedReason: 'Only channel moderators can post in Announcements.',
      },
    },
  ],
  CollisionResolver: [
    {
      name: 'verified-duplicate',
      label: 'Verified duplicate',
      description: 'Present the evidence for a byte-for-byte duplicate before the host offers to skip or keep both copies.',
      props: {
        collisionKey: 'duplicate-floor-plan',
        itemName: 'Venue floor plan.pdf',
        classification: 'exact-duplicate',
        evidence: [
          { kind: 'content-verified', strength: 'proven', detail: 'The contents of both files match exactly.' },
        ],
      },
    },
    {
      name: 'concurrent-edit',
      label: 'Concurrent edit',
      description: 'Explain a confirmed version conflict before the host presents the comparison and resolution controls.',
      props: {
        collisionKey: 'venue-budget-revision',
        itemName: 'Venue budget.xlsx',
        classification: 'concurrent-edit',
        evidence: [
          { kind: 'version-mismatch', strength: 'proven', detail: 'The shared file changed after you opened it.' },
          { kind: 'signal-unavailable', strength: 'unavailable', detail: 'The previous file size could not be checked.' },
        ],
      },
    },
  ],
  FactGrid: [
    {
      name: 'pickup-instructions',
      label: 'Pickup instructions',
      description: 'Show the two facts someone needs to collect an order in person.',
      props: {
        label: 'Pickup instructions',
        facts: [
          { id: 'desk', term: 'Pickup desk', value: 'North entrance' },
          { id: 'hours', term: 'Pickup hours', value: '9 AM to 4 PM', note: 'Bring your confirmation email' },
        ],
      },
    },
    {
      name: 'venue-details',
      label: 'Venue details',
      description: 'Summarize venue specifications and access requirements for an event planner.',
      props: {
        label: 'Venue details',
        facts: [
          { id: 'venue', term: 'Venue', value: 'Hawthorn Hall' },
          { id: 'capacity', term: 'Seated capacity', value: '120' },
          { id: 'layout', term: 'Room layout', value: 'Theater seating', note: 'Four wheelchair spaces in the front row' },
          { id: 'checkin', term: 'Check-in', value: 'North entrance' },
          { id: 'sound', term: 'Audio', value: 'Two handheld microphones' },
          { id: 'access', term: 'Load-in', value: 'East service doors', note: 'Available from 7:30 AM' },
        ],
      },
    },
  ],
  Kanban: [
    {
      name: 'intake-queue',
      label: 'Intake queue',
      description: 'Show a new triage board with a single request and an empty destination column for keyboard or pointer moves.',
      props: {
        label: 'Event support intake',
        columns: [
          { id: 'inbox', title: 'New', cards: [{ id: 'badges', title: 'Print two replacement badges' }] },
          { id: 'assigned', title: 'Assigned', cards: [], emptyLabel: 'No requests assigned' },
        ],
      },
    },
    {
      name: 'review-backlog',
      label: 'Review backlog',
      description: 'Show a review queue above its work limit with a completed column collapsed to save space.',
      props: {
        label: 'Program review',
        columns: [
          {
            id: 'writing',
            title: 'Writing',
            cards: [{ id: 'map', title: 'Write the venue guide' }],
          },
          {
            id: 'review',
            title: 'Review',
            wipLimit: 2,
            cards: [
              { id: 'agenda', title: 'Check the workshop agenda', facts: [{ id: 'reviewer', label: 'Reviewer', value: 'Jamie Chen' }] },
              { id: 'access', title: 'Confirm room access', note: 'Waiting for the venue manager.' },
              { id: 'signs', title: 'Proofread the entrance signs' },
            ],
          },
          {
            id: 'approved',
            title: 'Approved',
            collapsed: true,
            cards: [{ id: 'welcome', title: 'Approve the welcome note' }],
          },
        ],
      },
    },
  ],
  SortableList: [
    {
      name: 'setup-steps',
      label: 'Setup steps in order',
      description: 'Sequence the steps of a plan with position numbers, keeping a finished step locked in place.',
      props: {
        label: 'Registration desk setup',
        numbered: true,
        items: [
          { id: 'power', title: 'Run power to the desk', statusLabel: 'Done', locked: true, lockedReason: 'This step is already finished.' },
          { id: 'printer', title: 'Set up the badge printer', detail: 'Load the blank badges before testing.', statusLabel: 'In progress' },
          { id: 'signs', title: 'Put out the queue signs' },
          { id: 'test', title: 'Print a test badge' },
        ],
      },
    },
    {
      name: 'frozen-queue',
      label: 'Queue with reordering switched off',
      description: 'Keep a queue readable while its order is settled and cannot be changed.',
      props: {
        label: 'Speaker order',
        numbered: false,
        disabled: true,
        items: [
          { id: 'welcome', title: 'Welcome and housekeeping', statusLabel: '5 minutes' },
          { id: 'keynote', title: 'Opening keynote', statusLabel: '30 minutes' },
          { id: 'panel', title: 'Volunteer panel', statusLabel: '20 minutes' },
        ],
      },
    },
  ],
  LiveFrame: [
    {
      name: 'tile',
      label: 'Tile in a wall of runs',
      description: 'Watch several sessions side by side, each with its status on the picture and its frame rate beside its name.',
      props: {
        variant: 'tile',
        label: 'Run 4 · Legion Go',
        frameUrl: './run-before.png',
        frameAlt: 'Player standing on the plaza deck',
        width: 960,
        height: 540,
        pointer: undefined,
        activity: 'Step 12: entering the plaza',
        capturedAtLabel: undefined,
        frameRate: 58,
        controlState: 'none',
        controllable: false,
        pausable: false,
        expandable: false,
      },
    },
    {
      name: 'paused-person-in-control',
      label: 'Paused with a person in control',
      description: 'Show a paused session a person has taken over, with the buttons that ask to resume it or hand it back.',
      props: {
        frameRate: undefined,
        label: 'Supplier portal session',
        status: 'paused',
        activity: 'Waiting while you sign in to the supplier portal.',
        capturedAtLabel: 'Captured 40 seconds ago',
        controlState: 'person',
      },
    },
    {
      name: 'ended-session',
      label: 'Ended session',
      description: 'Keep the last known state of a finished session readable, with no controls left to ask for.',
      props: {
        label: 'Invoice download session',
        status: 'ended',
        activity: 'Downloaded three invoices and closed the browser.',
        capturedAtLabel: 'Ended 2 minutes ago',
        frameRate: undefined,
        pointer: undefined,
        controlState: 'none',
        controllable: false,
        pausable: false,
        expandable: false,
      },
    },
  ],
  AnchoredComments: [
    {
      name: 'read-only',
      label: 'Notes to read',
      description: 'Show the notes to a person who may not add one.',
      props: { readOnly: true },
    },
    {
      name: 'no-notes',
      label: 'No notes yet',
      description: 'Invite the first note on a text that has none.',
      props: { threads: [] },
    },
  ],
  GuidedReader: [
    {
      name: 'first-stop',
      label: 'At the start',
      description: 'Open on the first stop, with nothing before it.',
      props: { currentId: '' },
    },
    {
      name: 'locked-next',
      label: 'Next stop not open yet',
      description: 'Say why the next stop cannot be opened, in the list and beside Next.',
      props: { currentId: 'counter' },
    },
  ],
  MediaGallery: [
    {
      name: 'nothing-made-yet',
      label: 'Requested images',
      description: 'List images that have been asked for and do not exist yet, without a stand-in picture for any of them.',
      props: {
        label: 'Images for the opening page',
        items: [
          { id: 'front', title: 'Front entrance', status: 'pending', kindLabel: 'Photograph', note: 'The photographer visits on Thursday.' },
          { id: 'map', title: 'How to find us', status: 'pending', kindLabel: 'Map', note: 'Waiting for the new street names.', source: 'Design office' },
        ],
      },
    },
    {
      name: 'larger-view',
      label: 'Larger view',
      description: 'Show one image larger with its source, date and rights beside it.',
      props: { openId: 'plan' },
    },
  ],
  RelationshipMap: [
    {
      name: 'plain-list',
      label: 'Plain list',
      description: 'Read every link of the middle record as a sentence.',
      props: { view: 'list' },
    },
    {
      name: 'one-direction',
      label: 'Nothing points here',
      description: 'Say plainly that one side has no links, beside a side that does.',
      props: {
        centerId: 'reservoir',
      },
    },
  ],
  MeetingBrief: [
    {
      name: 'discovery-interview',
      label: 'Discovery interview',
      description: 'Review the goal, attendees, and questions for a discovery session.',
      props: { brief: sampleInterview() },
    },
    {
      name: 'short-handoff',
      label: 'Short handoff',
      description: 'Prepare two people for a brief handoff with a single agenda item and no supporting material.',
      props: {
        brief: {
          title: 'Check-in desk handoff',
          start: '2026-09-18T16:00:00Z',
          end: '2026-09-18T16:15:00Z',
          timeZone: 'America/Los_Angeles',
          location: 'North entrance',
          agenda: [{ id: 'handoff', title: 'Hand over the badge printer and queue list', owner: 'Nia Okafor', minutes: 15 }],
          attendees: [
            { id: 'nia', name: 'Nia Okafor', response: 'accepted', organizer: true },
            { id: 'jamie', name: 'Jamie Chen', response: 'accepted' },
          ],
          related: [],
          followUps: [],
        },
      },
    },
    {
      name: 'offline-review-brief',
      label: 'Offline review brief',
      description: 'Keep the last known agenda, responses and follow-ups readable while the host connection is offline.',
      props: {
        state: 'offline',
        brief: {
          title: 'Workshop accessibility review',
          start: '2026-09-21T13:30:00Z',
          end: '2026-09-21T14:00:00Z',
          timeZone: 'Europe/London',
          location: 'Online meeting',
          agenda: [
            { id: 'route', title: 'Review the route from the entrance', minutes: 20, openable: true },
            { id: 'captions', title: 'Confirm the captioning plan', owner: 'Leila Haddad', minutes: 10 },
          ],
          attendees: [
            { id: 'leila', name: 'Leila Haddad', response: 'accepted', organizer: true },
            { id: 'alex', name: 'Alex Rivera', response: 'declined', optional: true },
          ],
          related: [{ id: 'access-plan', label: 'Workshop access plan.pdf', kind: 'file' }],
          followUps: [
            { id: 'confirm-route', text: 'Confirm step-free access', owner: 'Leila Haddad', done: true },
            { id: 'book-captioner', text: 'Book a captioner', owner: 'Leila Haddad', due: 'Tue 22 Sep', done: false },
          ],
        },
      },
    },
  ],
  MeetingList: [
    {
      name: 'no-meetings-found',
      label: 'No meetings found',
      description: 'Show the searched date range when it returns no meetings.',
      props: {
        label: 'Meetings on Saturday',
        range: { start: '2026-09-19T00:00:00Z', end: '2026-09-20T00:00:00Z' },
        meetings: [],
        state: 'empty',
      },
    },
    {
      name: 'declined-occurrence',
      label: 'Declined occurrence',
      description: 'Show that the host recorded a decline for one recurring occurrence while a separate invitation stays actionable.',
      props: {
        label: 'Invitations on Friday',
        range: { start: '2026-09-18T00:00:00Z', end: '2026-09-19T00:00:00Z' },
        meetings: [
          {
            key: 'setup-2026-09-18',
            subject: 'Weekly setup check-in',
            start: '2026-09-18T09:00:00Z',
            end: '2026-09-18T09:15:00Z',
            isOrganizer: false,
            organizerName: 'Morgan Ellis',
            isRecurringOccurrence: true,
            outcome: 'declined',
          },
          {
            key: 'floor-plan-review',
            subject: 'Venue floor plan review',
            start: '2026-09-18T13:00:00Z',
            end: '2026-09-18T13:30:00Z',
            isOrganizer: false,
            organizerName: 'Leila Haddad',
            peopleToNotify: 1,
          },
        ],
      },
    },
  ],
  MembersTable: [
    {
      name: 'small-sharing-list',
      label: 'Small sharing list',
      description: 'Review a small workspace where everyone listed has active access.',
      props: {
        label: 'Workshop planning access',
        members: [
          { id: 'owner', name: 'Leila Haddad', role: 'Owner', standing: 'active' },
          { id: 'editor', name: 'Nia Okafor', role: 'Can edit', standing: 'active' },
        ],
      },
    },
    {
      name: 'matching-display-names',
      label: 'Matching display names',
      description: 'Distinguish two people with the same display name before opening host-managed access options.',
      props: {
        label: 'Partner folder access',
        roleLabel: 'Folder access',
        standingLabel: 'Invitation status',
        members: [
          { id: 'avery-staff', name: 'Avery Morgan', email: 'avery@hawthorn.example', role: 'Can edit', standing: 'active' },
          { id: 'avery-partner', name: 'Avery Morgan', email: 'avery@birch.example', role: 'Can view', standing: 'invited' },
        ],
      },
    },
  ],
  MessageComposer: [
    {
      name: 'recipient-needed',
      label: 'Recipient needed',
      description: 'Continue writing a plain-text draft while Send stays disabled until a recipient is entered.',
      props: {
        draft: {
          recipients: [],
          subject: 'Venue arrival instructions',
          body: 'Hi team,\n\nPlease use the east service doors for load-in.',
          bodyFormat: 'plain',
          attachments: [],
        },
      },
    },
    {
      name: 'saving-draft',
      label: 'Saving a draft',
      description: 'Keep a draft and its attachment metadata visible while a host save request is pending.',
      props: {
        draft: {
          recipients: ['Event crew'],
          subject: 'Workshop handout',
          body: 'Please print 30 copies of the attached handout.',
          bodyFormat: 'plain',
          attachments: [{ id: 'handout', name: 'workshop-handout.pdf', mediaType: 'PDF', sizeLabel: '240 KB' }],
        },
        saving: true,
      },
    },
  ],
  MessageThread: [
    {
      name: 'read-only-history',
      label: 'Read-only history',
      description: 'Show archived correspondence with conversation history and no reply actions.',
      props: {
        subject: 'Workshop arrival instructions',
        messages: [
          { key: 'question', senderName: 'Nia Okafor', sentAtLabel: 'Thu 9:15 AM', bodyText: 'Which entrance should the setup team use?' },
          {
            key: 'answer',
            senderName: 'Jamie Chen',
            sentAtLabel: 'Thu 10:02 AM',
            bodyText: 'Please use the east service doors for load-in.',
            quotedText: 'Which entrance should the setup team use?',
          },
        ],
        draft: null,
        recipientWarnings: [],
        hideReplyActions: true,
      },
    },
    {
      name: 'blocked-draft-reply',
      label: 'Blocked draft reply',
      description: 'Show a draft reply and the host’s reason for blocking a send to an external recipient.',
      props: {
        subject: 'Supplier delivery instructions',
        messages: [
          {
            key: 'delivery-question',
            senderName: 'Morgan Ellis',
            senderAddress: 'morgan@birch.example',
            sentAtLabel: 'Fri 8:42 AM',
            to: ['Alex Rivera'],
            bodyText: 'Who should receive the delivery docket at the venue?',
          },
        ],
        draft: {
          inReplyToKey: 'delivery-question',
          text: 'Please leave the docket with the check-in desk.',
          to: ['Morgan Ellis <morgan@birch.example>'],
        },
        recipientWarnings: [
          { key: 'external', tone: 'caution', title: 'External recipient', detail: 'Morgan Ellis is outside your organization.' },
        ],
        sendBlockedReason: 'External replies require approval from your workspace administrator.',
      },
    },
  ],
  PageHeader: [
    {
      name: 'page-title-only',
      label: 'Page title only',
      description: 'Use the header as the main page heading when the title gives readers all the context they need.',
      props: {
        eyebrow: '',
        title: 'Workshop schedule',
        badges: [],
        meta: [],
        headingLevel: 'h1',
      },
    },
    {
      name: 'archived-run',
      label: 'Archived run',
      description: 'Identify a read-only run inside a release page with the IDs people need to copy or compare.',
      props: {
        eyebrow: '',
        title: 'Release verification',
        badges: ['Archived', 'Read only'],
        meta: [
          { label: 'Repo', value: 'hawthorn-scheduler' },
          { label: 'Branch', value: 'release/2026-09' },
          { label: 'Run', value: 'run-6937' },
        ],
        headingLevel: 'h3',
      },
    },
  ],
  RecordEditor: [
    {
      name: 'numeric-adjustment',
      label: 'Numeric adjustment',
      description: 'Propose a changed number with a defined range and enough context for the host to validate the whole record.',
      props: {
        record: {
          id: 'room-132',
          type: 'Room allocation',
          title: 'Pine workshop',
          fields: [
            {
              id: 'seats',
              label: 'Seats reserved',
              kind: 'number',
              value: '32',
              originalValue: '24',
              minimum: 1,
              maximum: 40,
              required: true,
              hint: 'The room seats up to 40 people.',
            },
            { id: 'owner', label: 'Coordinator', kind: 'text', value: 'Jamie Chen', originalValue: 'Jamie Chen' },
          ],
        },
      },
    },
    {
      name: 'awaiting-host-validation',
      label: 'Awaiting host validation',
      description: 'Keep proposed changes visible while the host validates the record and editing is unavailable.',
      props: {
        record: {
          id: 'booking-724',
          type: 'Booking',
          title: 'Hawthorn Hall walkthrough',
          fields: [
            { id: 'date', label: 'Walkthrough date', kind: 'date', value: '2026-09-24', originalValue: '2026-09-23' },
            {
              id: 'notes',
              label: 'Arrival notes',
              kind: 'multiline',
              value: 'Meet at the north entrance. Bring the current floor plan.',
              originalValue: 'Meet at the north entrance.',
            },
          ],
        },
        disabled: true,
      },
    },
  ],
  RecordHeader: [
    {
      name: 'inline-detail-title',
      label: 'Inline detail title',
      description: 'Identify a selected record inside an already titled pane with a compact byline and no trailing action.',
      props: {
        title: 'Venue access notes',
        label: '',
        leading: '',
        leadingLabel: '',
        meta: 'Updated September 17',
        statusLabel: '',
        actionLabel: '',
        headingLevel: undefined,
      },
    },
    {
      name: 'open-action-unavailable',
      label: 'Open action unavailable',
      description: 'Keep a selected file identifiable while the host temporarily disables its verified open action.',
      props: {
        label: '',
        title: 'Hawthorn Hall floor plan',
        leading: 'PDF',
        leadingLabel: 'PDF document',
        meta: 'Shared by Leila Haddad',
        statusLabel: 'Syncing',
        actionLabel: 'Open in SharePoint',
        actionDisabled: true,
        headingLevel: '3',
      },
    },
  ],
  ScheduleGrid: [
    {
      name: 'selected-suggestion',
      label: 'Selected suggestion',
      description: 'Review a half-hour time selected from host-ranked suggestions before confirming the booking elsewhere.',
      props: {
        label: 'Workshop planning availability',
        schedule: {
          timeZone: 'Europe/London',
          start: '2026-09-21T08:00:00Z',
          slotMinutes: 15,
          durationMinutes: 30,
          attendees: [
            { id: 'leila', name: 'Leila Haddad', availability: ['busy', 'busy', 'free', 'free', 'free', 'free', 'free', 'free'] },
            { id: 'alex', name: 'Alex Rivera', availability: ['free', 'free', 'tentative', 'tentative', 'free', 'free', 'busy', 'busy'] },
          ],
          suggestions: [
            { id: 'ten', start: '2026-09-21T09:00:00Z', end: '2026-09-21T09:30:00Z', conflictCount: 0, confidence: 1 },
            { id: 'nine-thirty', start: '2026-09-21T08:30:00Z', end: '2026-09-21T09:00:00Z', conflictCount: 1, statusDetail: 'Alex is tentative' },
          ],
          selectedSuggestionId: 'ten',
        },
      },
    },
    {
      name: 'no-overlap',
      label: 'No overlapping availability',
      description: 'Compare a short search window when no time is free for everyone and the host offers no suggestions.',
      props: {
        label: 'Venue walkthrough availability',
        schedule: {
          timeZone: 'America/Los_Angeles',
          start: '2026-09-18T15:00:00Z',
          slotMinutes: 60,
          durationMinutes: 60,
          attendees: [
            { id: 'nia', name: 'Nia Okafor', availability: ['busy', 'free', 'free', 'busy'], workingHours: { startMinute: 540, endMinute: 1020 } },
            { id: 'jamie', name: 'Jamie Chen', availability: ['free', 'busy', 'tentative', 'free'], workingHours: { startMinute: 480, endMinute: 960 } },
            { id: 'morgan', name: 'Morgan Ellis', availability: ['unknown', 'oof', 'oof', 'free'] },
          ],
          suggestions: [],
        },
      },
    },
  ],
  SendCard: [
    {
      name: 'teams-send-in-progress',
      label: 'Teams send in progress',
      description: 'Keep the Teams target and message visible as read-only while the host completes an approved send.',
      props: {
        channel: 'teams',
        phase: 'sending',
        kicker: '',
        heading: 'Event crew',
        subject: '',
        to: [{ address: 'crew@hawthorn.example', displayName: 'Event crew', status: 'inside' }],
        cc: [],
        bcc: [],
        replyOrigin: null,
        body: 'Check-in opens at 9 AM at the north entrance.',
        attachments: [],
        banner: null,
        statusCopy: 'Sending to Event crew',
      },
    },
    {
      name: 'locked-reply-needs-edit',
      label: 'Locked reply needs an edit',
      description: 'Let the author correct a refused mail reply while the host keeps the thread, recipients and subject fixed.',
      props: {
        phase: 'refused',
        kicker: '',
        heading: 'Reply',
        subject: 'Re: Venue delivery',
        to: [{ address: 'morgan@birch.example', displayName: 'Morgan Ellis', status: 'outside' }],
        cc: [],
        bcc: [],
        replyOrigin: { label: 'Venue delivery' },
        body: 'Please use the east service doors for load-in. The staff contact list is attached.',
        attachments: [{ id: 'staff-contacts', name: 'staff-contacts.csv', problem: 'Requires approval for external sharing' }],
        banner: { tone: 'blocked', text: 'Ask the workspace administrator to approve external sharing of staff-contacts.csv.' },
        statusCopy: '',
      },
    },
  ],
  SourceChips: [
    {
      name: 'single-reference',
      label: 'Single reference',
      description: 'Name the one source consulted to answer a venue question when the host has no link to it.',
      props: {
        sources: [{ id: 'visitor-guide', label: 'Hawthorn Hall visitor guide', kind: 'file', note: 'Page 2' }],
      },
    },
    {
      name: 'one-visible-reference',
      label: 'One visible reference',
      description: 'Show the principal source in a narrow answer panel and let the reader expand the other references.',
      props: {
        max: 1,
        sources: [
          { id: 'walkthrough-notes', label: 'Venue walkthrough notes', kind: 'note', url: 'https://example.invalid/venue-walkthrough' },
          { id: 'room-plan', label: 'Seating plan.pdf', kind: 'file' },
          { id: 'access-thread', label: 'Access confirmation', kind: 'email' },
          { id: 'captioning-guide', label: 'Captioning checklist', kind: 'file' },
        ],
      },
    },
  ],
  StatTile: [
    {
      name: 'falling-resolution-time',
      label: 'Falling resolution time',
      description: 'Show a shorter resolution time as an improvement by setting the measure’s polarity.',
      props: {
        label: 'Median resolution time',
        value: 6,
        unit: 'hours',
        delta: -25,
        polarity: 'up-is-bad',
        caption: 'vs. last week',
        trend: [11, 9, 8, 6],
      },
    },
    {
      name: 'neutral-volume-change',
      label: 'Neutral volume change',
      description: 'Report a change in weekly volume when neither direction is inherently better.',
      props: {
        label: 'Weekly room bookings',
        value: 54,
        unit: 'bookings',
        delta: 8,
        polarity: 'neutral',
        caption: 'vs. last week',
        trend: [],
      },
    },
  ],
  TaskEditor: [
    {
      name: 'unassigned-intake-task',
      label: 'Unassigned intake task',
      description: 'Choose an owner and due date for a newly created task that has neither.',
      props: {
        board: {
          label: 'Workshop requests',
          tasks: [
            { id: 'captions', title: 'Book live captioning', status: 'notStarted', ownerId: null, dueDate: null, checklist: [] },
          ],
        },
        owners: [
          { id: 'leila', label: 'Leila Haddad' },
          { id: 'alex', label: 'Alex Rivera' },
        ],
        selectedTaskId: 'captions',
      },
    },
    {
      name: 'saving-blocked-task',
      label: 'Saving a blocked task',
      description: 'Keep the selected task and its checklist visible while the host saves a blocked-state update.',
      props: {
        board: {
          label: 'Venue setup',
          tasks: [
            {
              id: 'sound-check',
              title: 'Complete the sound check',
              status: 'blocked',
              ownerId: 'nia',
              dueDate: '2026-09-24',
              checklist: [
                { id: 'kit', label: 'Collect the microphones', completed: true },
                { id: 'key', label: 'Get access to the control room', completed: false },
              ],
            },
            { id: 'signage', title: 'Place entrance signs', status: 'completed', ownerId: 'jamie', dueDate: '2026-09-24', checklist: [] },
          ],
        },
        owners: [
          { id: 'nia', label: 'Nia Okafor' },
          { id: 'jamie', label: 'Jamie Chen' },
        ],
        selectedTaskId: 'sound-check',
        disabled: true,
      },
    },
  ],
  TaskList: [
    {
      name: 'streaming-reconciliation',
      label: 'Reconciliation in progress',
      description: 'Show a live plan with one active task, known progress and work still waiting on that result.',
      props: {
        label: 'Workshop registration reconciliation',
        tasks: [
          { id: 'read', title: 'Read registration export', assignee: 'Intake agent', status: 'completed', progress: 100 },
          { id: 'compare', title: 'Match registrations with payments', assignee: 'Reconciliation agent', status: 'current', progress: 35 },
          { id: 'review', title: 'Review unmatched registrations', assignee: 'Coordinator', status: 'blocked' },
          { id: 'summarize', title: 'Prepare the reconciliation summary', status: 'pending' },
        ],
        current: 'compare',
        state: 'streaming',
      },
    },
    {
      name: 'completed-plan',
      label: 'Completed plan',
      description: 'Show the finished tasks in order once the host reports that the plan has no active task.',
      props: {
        label: 'Room assignment audit',
        tasks: [
          { id: 'inventory', title: 'Collect room assignments', status: 'completed' },
          { id: 'capacity', title: 'Check assignments against room capacity', status: 'completed' },
          { id: 'report', title: 'Prepare the audit summary', status: 'completed' },
        ],
        current: '',
      },
    },
  ],
  UnreadDot: [
    {
      name: 'unread-presence',
      label: 'Unread presence',
      description: 'Mark a channel as unread when the host tracks whether unread messages exist without keeping a count.',
      props: { label: 'Unread messages', count: undefined },
    },
    {
      name: 'capped-unread-count',
      label: 'Capped unread count',
      description: 'Keep a high count compact on screen while giving assistive technology the actual total.',
      props: { label: '27 unread messages', count: 27 },
    },
  ],
  UserCard: [
    {
      name: 'handoff-owner',
      label: 'Handoff owner',
      description: 'Show the person responsible for the handoff and how to contact them.',
      props: { name: 'Mara Patel', email: 'mara@dock.example', imageUrl: '', menuLabel: undefined },
    },
    {
      name: 'identity-only',
      label: 'Identity only',
      description: 'Show a signed-in person’s name and initials when this surface offers no account options.',
      props: {
        name: 'Nia Okafor',
        email: '',
        imageUrl: '',
        menuLabel: undefined,
      },
    },
    {
      name: 'account-menu-open',
      label: 'Account menu open',
      description: 'Reflect an open account menu in a host that manages the menu and identifies the active work account.',
      props: {
        name: 'Jamie Chen',
        email: 'jamie@hawthorn.example',
        imageUrl: '',
        menuLabel: 'Work account options',
        menuOpen: true,
      },
    },
  ],
  WorkItemCard: [
    {
      name: 'complete-task-with-link',
      label: 'Completed task with source link',
      description: 'Show a completed result with its retrieved details and the verified action to open its source.',
      props: {
        title: 'Confirm workshop room assignments',
        statusLabel: 'Completed',
        facts: [
          { id: 'plan', label: 'Plan', value: 'Workshop operations' },
          { id: 'assignee', label: 'Assigned to', value: 'Leila Haddad' },
          { id: 'finished', label: 'Completed', value: 'September 16' },
        ],
        note: '',
        unavailableFields: [],
      },
    },
    {
      name: 'partial-result-no-link',
      label: 'Partial result without a link',
      description: 'Show the facts the source returned while identifying missing fields and withholding an unverified destination.',
      props: {
        title: 'Confirm live captioning vendor',
        statusLabel: '',
        facts: [{ id: 'plan', label: 'Plan', value: 'Workshop operations' }],
        note: '',
        unavailableFields: ['Status', 'Assigned to', 'Due date'],
        actionLabel: '',
      },
    },
  ],
  Treemap: [
    {
      name: 'hours-by-project',
      label: 'Hours by project',
      description: 'One level with a unit and no way further down, for seeing where a month of work went.',
      props: {
        label: 'Hours by project, March', format: 'number', unit: 'hours', total: undefined, path: undefined,
        items: [
          { id: 'site', label: 'Website refresh', value: 142 }, { id: 'support', label: 'Customer support', value: 96 },
          { id: 'onboarding', label: 'Onboarding', value: 58 }, { id: 'research', label: 'Research', value: 41, detail: 'Eight interviews' },
          { id: 'admin', label: 'Admin', value: 22 }, { id: 'training', label: 'Training', value: 14 }, { id: 'events', label: 'Events', value: 9 },
        ],
      },
    },
    {
      name: 'as-a-table',
      label: 'Starting with the table',
      description: 'The same breakdown for someone who would rather read the numbers, with the unlisted rest as Other.',
      props: { preferTable: true },
    },
  ],
};
