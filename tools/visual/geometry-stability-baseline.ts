/**
 * Known arrival-state geometry debt, reviewed against the state design
 * language and verified by `pnpm visual:linux` on the pinned
 * Playwright Linux image -- the only environment whose font metrics this
 * repo's geometry is recorded in.
 *
 * This is a ratchet, not a set of approved layouts. Each tuple names only the
 * component/state/box-field that already moved by more than the 1px detector
 * tolerance; magnitudes are intentionally absent so a larger movement cannot
 * be mistaken for an accepted size. The geometry spec fails on both sides:
 * any new tuple is a regression, and any tuple that stops moving is stale and
 * must be deleted here. Delete entries as placeholders are fixed. Never add an
 * entry merely to make CI pass without first reviewing the measured reflow --
 * the three tuples added in the state-design pass each carry that review as a
 * comment above them.
 */

export type GeometryDriftBaselineEntry = {
  readonly entry: string;
  readonly state: 'loading' | 'streaming';
  readonly field: 'x' | 'y' | 'width' | 'height';
};

export const GEOMETRY_DRIFT_BASELINE = [
  // ADDED after review, and not this lane's to close. AppHost is a wave-1
  // component owned by another lane; it keeps its identity header and its
  // capability disclosure while arriving and swaps only its `.structured`
  // region (49px of projected content) for a state block that measures 147px
  // in `loading` and 71px in `streaming`. That is a real arrival reflow of
  // ~98px and ~22px, unaffected by the shared default silhouette -- AppHost
  // overrides `renderLoading()` with its own 64px `.sk-block`. Fixing it means
  // sizing that silhouette to the region it stands in for, which is a change
  // to that component's own design.
  { entry: 'AppHost', state: 'loading', field: 'height' },
  { entry: 'AppHost', state: 'streaming', field: 'height' },
  // 'Box'/'loading' and 'Box'/'streaming' are gone, and so are Center,
  // Container, Flex, Grid, SimpleGrid, Stack and Wrap, which never reached
  // this list: a component whose box IS its children's box now KEEPS that box
  // while the children arrive. Both arrival states render the ready layout in
  // flow and lay the state over it -- `renderArrivingLayout` in
  // surface-element.ts, `.state-keep` in state-styles.css -- so `loading`
  // hides the content's ink without releasing its space and `streaming` pins
  // the live indicator to the block end. Neither contributes height, so the
  // measured box is `ready`'s box exactly.
  //
  // The same mechanism is now the base class's reserved-size contract
  // (`SurfaceElement.reservesReadyBox`; docs/components/states.md, "Reserved
  // size"), and U-064's first batch closed ten entries with it: Badge,
  // Button, Eyebrow, Progress, Separator, Spinner, StatusPill, Tag, Toggle
  // (through the free `renderArrivingLayout`, since it is not a
  // SurfaceElement) and UnreadDot -- the last including its x and width
  // tuples, since a mark that is out of flow keeps its corner as well as its
  // size. Each was measured at zero drift in both arrival states before its
  // tuples were deleted.
  //
  // The second batch closed ten more: Accordion, ActionCard, ActivityLine,
  // Avatar, Banner, Breadcrumb, Callout, Card, Checkbox and RadioGroup.
  //
  // The third batch closed ten more: EmptyState, FactGrid, Field, FilterBar,
  // HonestState, ListRow and MembersTable through `reservesReadyBox` on
  // `SurfaceElement` (HonestState overrides `render()` wholesale for its
  // offline-keeps-a-measured-reading composition, so it calls the free
  // `renderArrivingLayout` itself rather than picking up the base class's
  // routing -- the same shape, the same result); Chart, DataGrid and DiffView
  // extend `LitElement` directly, so each composes `renderArrivingLayout`
  // around its own frame the way Toggle already did. DataGrid also DROPPED a
  // placeholder row it used to add under `streaming` to hold a row's worth of
  // height against the next one landing -- that row grew the table past
  // `ready`'s own box, which the reserved contract now holds directly. Each
  // was measured at zero drift in both arrival states before its tuples were
  // deleted.
  //
  // The fourth batch closed ten more: NavItem, PageHeader, PromptComposer,
  // RecordHeader, RecordList, Skeleton, SourceChips, SplitShell, StatTile and
  // Stepper, each measured at zero drift in both arrival states before its
  // tuples were deleted.
  //
  // The fifth batch closed SurfaceShell, Toast and UserCard the same way;
  // ToolCallCard stays, for the reason reviewed below.
  { entry: 'Select', state: 'loading', field: 'height' },
  { entry: 'Select', state: 'streaming', field: 'height' },
  { entry: 'Tabs', state: 'loading', field: 'height' },
  { entry: 'Tabs', state: 'streaming', field: 'height' },
  // ADDED after review, and reviewed again for U-064 batch five rather than
  // carried over unread. ToolCallCard already has its own reserved-size-shaped
  // rule for `streaming` predating this contract, tested directly
  // (tool-call-card.test.ts, "the kept summary claims no disclosure it does
  // not control in %s", run against ['streaming', 'offline']): the payload
  // body stays SHUT while arguments are still being written, whatever
  // `defaultExpanded`/`showPayloads`/a person's own toggle would otherwise
  // open it to, because an incomplete argument list read as a complete one is
  // the misreading this card exists to prevent. The reserved-size contract
  // asks for the opposite -- `renderReady()` rendered in flow, AS READY WOULD
  // RENDER IT, as the arrival spacer -- so `streaming`'s box only equals
  // ready's by construction in states where that distinction is silent
  // (`open` false, which is what this catalog's sample payload happens to
  // produce: `showPayloads` and `defaultExpanded` are personalization-only
  // props, absent from the props schema samplePayload draws from, so the
  // measured 0px here would be checking a coincidence of the harness's
  // sample, not the contract's construction). Loading has no such conflict --
  // the spacer is inert and hidden regardless of disclosure -- but this
  // entry's two tuples travel together because a fix that only reserved
  // `loading` while leaving `streaming` as today's forced-shut state block
  // would be a second, undocumented mechanism, which U-064 asks this batch
  // not to invent. Fixing `streaming` for real needs a product decision this
  // batch does not have standing to make: either let streaming disclose
  // partial arguments (dropping the tested misreading guard), or give the
  // silhouette its own explicit reserved height independent of `renderReady`
  // (a second, per-component mechanism the contract was written to replace).
  { entry: 'ToolCallCard', state: 'loading', field: 'height' },
  { entry: 'ToolCallCard', state: 'streaming', field: 'height' },
] as const satisfies readonly GeometryDriftBaselineEntry[];
