/**
 * The catalog's navigation categories.
 *
 * The manifest carries no category field (a component's contract is its
 * props, events, parts and states; where it sits in a menu is a docs
 * concern), so the grouping lives here. It is exhaustive by construction:
 * `categorize()` throws when a catalog entry has no category or a listed name
 * has no entry, so a new component fails the docs build until it is placed.
 */

export const CATEGORIES = [
  {
    id: 'agent',
    label: 'Agent surfaces',
    blurb: 'What an agent run looks like while it happens: transcript, streamed text, reasoning, tool calls, approvals, interrupts, tasks, sources, artifacts.',
    members: ['Transcript', 'StreamingText', 'ReasoningPanel', 'ToolCallCard', 'ApprovalCard', 'InterruptPrompt', 'ActionCard', 'ActivityLine', 'TaskList', 'SourceChips', 'ArtifactPreview', 'OutputTray', 'AppHost', 'StatePanel', 'PromptComposer', 'Callout', 'HonestState', 'AgentForm', 'CitationChip', 'AnswerCard', 'SearchProgress', 'DecisionCard', 'SendCard', 'MessageThread', 'AnchoredComments', 'ChannelMessagePreview', 'SuggestedActions', 'QuickPromptChips', 'RichComposer', 'ConversationMap', 'TerminalOutput', 'AudioPlayback', 'LiveFrame', 'Markdown', 'ClipReview'],
  },
  {
    id: 'layout',
    label: 'Layout',
    blurb: 'The boxes everything else sits in: the surface shell, containers, stacks, grids, split panes and seams.',
    members: ['SurfaceShell', 'Container', 'Box', 'Center', 'Flex', 'Stack', 'Grid', 'SimpleGrid', 'Wrap', 'Spacer', 'AspectRatio', 'Section', 'Disclosure', 'SplitShell', 'ResizeHandle', 'Separator'],
  },
  {
    id: 'navigation',
    label: 'Navigation and structure',
    blurb: 'Where a person is and where they can go: headers, breadcrumbs, tabs, menus, steppers, flows, paging.',
    members: ['Heading', 'PageHeader', 'RecordHeader', 'Breadcrumb', 'NavItem', 'Tabs', 'SectionIndex', 'Pagination', 'Menu', 'CommandPalette', 'Stepper', 'GuidedReader', 'Flow', 'UserCard', 'TreeView', 'KeyChord'],
  },
  {
    id: 'data',
    label: 'Data display',
    blurb: 'Records, figures and comparisons: grids, lists, facts, tiles, charts, timelines, diffs.',
    members: ['DataGrid', 'RecordList', 'ListRow', 'WorkItemCard', 'Kanban', 'SortableList', 'FactGrid', 'StatTile', 'Chart', 'Treemap', 'Timeline', 'MembersTable', 'PersonProfile', 'Card', 'DiffView', 'Clipboard', 'Accordion', 'WorkbookBuilder', 'DocumentBuilder', 'DeckBuilder', 'RenderedPageViewer', 'MediaGallery', 'RelationshipMap', 'InspectionSummary', 'CollisionResolver', 'MeetingList', 'ChangePreview', 'MeetingBrief', 'TranscriptViewer', 'DecisionLog', 'ScheduleGrid', 'ProcessMap', 'Meter', 'Text'],
  },
  {
    id: 'forms',
    label: 'Forms and input',
    blurb: 'Every way a person answers: fields, text, numbers, choices, toggles, sliders, files, filters, the button.',
    members: ['Field', 'FieldGroup', 'Combobox', 'PeoplePicker', 'TextInput', 'InlineEdit', 'Textarea', 'NumberInput', 'DateDurationInput', 'Calendar', 'Select', 'Checkbox', 'RadioGroup', 'SegmentedControl', 'OptionCards', 'Toggle', 'Slider', 'FileUpload', 'ChoiceRow', 'DestinationBatchPicker', 'FilingDestination', 'FilterBar', 'Button', 'Toolbar', 'AvailabilityPicker', 'MessageComposer', 'RecordEditor', 'TaskEditor', 'AttachmentChip', 'ItemSelector'],
  },
  {
    id: 'status',
    label: 'Status and feedback',
    blurb: 'One word or one line about the state of a thing: badges, pills, dots, avatars, banners, toasts, empty and loading states, progress.',
    members: ['Badge', 'Tag', 'StatusPill', 'ControlTile', 'UnreadDot', 'Avatar', 'PresenceStack', 'Eyebrow', 'Banner', 'Toast', 'AttentionList', 'UndoReceipt', 'CapabilityChecklist', 'EmptyState', 'Skeleton', 'Spinner', 'Progress', 'Countdown'],
  },
  {
    id: 'overlays',
    label: 'Overlays',
    blurb: 'Layers over or beside the page: modal dialogs, docked drawers, a full-bleed canvas, anchored popovers and tooltips.',
    members: ['Dialog', 'Drawer', 'Canvas', 'Popover', 'Tooltip'],
  },
  {
    id: 'workflow',
    label: 'Industry workflows',
    blurb: 'Read-only surfaces for care, finance, legal, field and office work: lists, tables, timelines and boards of what the host sends.',
    members: ['PatientSummary', 'CarePlan', 'MedicationList', 'AppointmentBoard', 'VitalsPanel', 'ClinicalTimeline', 'LedgerTable', 'InvoiceReview', 'CashflowChart', 'BudgetVariance', 'RiskBadge', 'ApprovalMatrix', 'PortfolioOverview', 'MatterOverview', 'ClauseReview', 'CaseTimeline', 'EvidenceList', 'PrivilegeBanner', 'JobsiteDailyLog', 'SafetyChecklist', 'PunchList', 'ProductionBoard', 'WorkOrderCard', 'InventoryHeatmap', 'ShipmentTracker', 'RoutePlan', 'DeliveryProof', 'KnowledgeSearch', 'DocumentReview', 'MeetingAgenda', 'ProjectStatus', 'DecisionLogPanel', 'HandoffBrief', 'AutomationRun', 'IntegrationHealth', 'PolicyAcknowledgment', 'OrgDirectory', 'WorkloadBoard', 'FormBuilder', 'DataQualityReport', 'AccessReview', 'NotificationPreferences', 'ResearchBrief'],
  },
];

/**
 * Groups the catalog's components by category, in catalog order within each,
 * and stamps `category` on every entry. Exhaustive or it throws.
 */
export function categorize(components) {
  const byName = new Map(components.map((c) => [c.name, c]));
  const placed = new Map();
  for (const category of CATEGORIES) {
    for (const name of category.members) {
      if (!byName.has(name)) throw new Error(`docs-site: category "${category.id}" lists "${name}", which is not a catalog entry`);
      if (placed.has(name)) throw new Error(`docs-site: "${name}" is listed in two categories`);
      placed.set(name, category.id);
    }
  }
  const missing = components.filter((c) => !placed.has(c.name)).map((c) => c.name);
  if (missing.length) throw new Error(`docs-site: uncategorized catalog entries: ${missing.join(', ')}. Add them to docs-site/lib/categories.mts.`);
  for (const c of components) c.category = placed.get(c.name);
  return CATEGORIES.map((category) => ({
    ...category,
    components: components.filter((c) => c.category === category.id),
  }));
}
