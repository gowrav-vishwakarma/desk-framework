export { createDeskClient, type DeskClient } from './client';
export {
  deskActions,
  deskCellShown,
  deskCountRows,
  deskFindRow,
  deskExpectNoRow,
  deskGrid,
  deskFilterColumn,
  deskOffers,
  deskToolbarOffers,
  deskWithholds,
  deskPageSize,
  deskPickInCell,
  deskPickManyInCell,
  showsWords,
  DESK_MULTI_PICK_KEYS,
  deskTypeInCell,
  deskChooseInCell,
  deskClickCell,
  deskEditCell,
  deskEnterRow,
  deskRowActionStates,
  deskRunRowAction,
  deskRunRowActionDirect,
  deskRowKeyShowing,
  deskUntilRowCount,
  type DeskActionState,
  type DeskGridView,
  type DeskShownRow,
} from './grid';
export { deskLocators, deskRowActionIdIn, DESK_ROW_MORE_ACTION } from './locators';
export { deskAnswer, deskDialog, deskDialogReasons, deskUntilDialog } from './dialog';
export { deskLimit, deskTimeFactor, setDeskTimeFactor } from './timing';
export type { DeskDialogAnswer, DeskDialogAskedField, DeskDialogReason, DeskDialogView } from '../form/dialogSays';
export { deskPickFile, type DeskFileChooser } from './files';
export { deskMenuBarPick, type DeskMenuBarPickOptions } from './menuBar';
export {
  deskCloseWindow,
  deskReloadWindow,
  deskSwitchWindow,
  deskWindow,
  deskWindowAge,
  deskWindowAgeState,
  deskWindowKey,
  deskWindowLocators,
  deskWindows,
  deskWindowsMode,
  type DeskWindowView,
  type DeskWindowsView,
} from './windows';
export { deskChooseLayoutOptions, deskLayoutOption, deskLayoutOptions, type DeskLayoutOptionView } from './formLayout';
export { deskOpenTab, deskOpenTabDirect, deskTabIds, type DeskTabsView } from './tabs';
export { deskPressCombo } from './keys';
export { deskFormDiff, deskFormValues, deskFormWith, deskSettingsIssues, deskSettingsRows, type DeskFormValues, type DeskSettingsRowView } from './settings';
export { createDeskUser, describeOutcome, expectOk, type DeskUser } from './user';
export { deskFixtureDefs, type DeskFixtures, type ExtendableTest } from './fixtures';
export { deskMcpTools, type DeskMcpTool } from './mcp';
export { formatFindings, runDeskConformance, type ConformanceOptions, type ConformanceReport } from './conformance';
export {
  defineScenarioSuite,
  deskProperty,
  runIntegritySweep,
  runScenario,
  screenChecklist,
  seeded,
  type DeskScenario,
  type DeskScenarioSuite,
  type IntegrityCheck,
  type PropertyOptions,
  type ScreenCheck,
  type ScreenResult,
} from './scenario';
export type * from './types';
export { controlPage, deskControlInfo, deskControlQuiet, deskControlResult, DESK_CONTROL_STOPPED, type DeskControlledPage } from './control';
