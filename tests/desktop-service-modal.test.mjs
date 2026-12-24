import assert from 'node:assert/strict';
import { readFileSync } from './helpers/light-theme-source.mjs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const modal = read('components/DesktopServiceModal.tsx');
const modalStyles = read('components/DesktopServiceModal.module.css');
const ownerClient = read('app/maintenance/maintenance-client.tsx');
const dealerClient = read('components/DealerMaintenanceTrackerClient.tsx');
const dealerStyles = read('components/DealerMaintenanceTrackerClient.module.css');
const dealerRoute = read('app/api/dealer/maintenance/[accessId]/route.ts');
const dealerTracker = read('lib/dealer-maintenance-tracker.ts');
const maintenance = read('lib/asset-maintenance.ts');
const guidelines = read('lib/maintenance-service-guidelines.ts');
const scanClient = read('app/scan/[publicAssetCode]/scan-client.tsx');

test('Owner and Dealer desktop maintenance use one mobile-inspired service form', () => {
  assert.match(ownerClient, /import DesktopServiceModal/);
  assert.match(ownerClient, /<DesktopServiceModal/);
  assert.match(dealerClient, /import DesktopServiceModal/);
  assert.match(dealerClient, /<DesktopServiceModal/);
  assert.match(dealerClient, /!isCompletedCard && asset\.nextMaintenance/);
  assert.doesNotMatch(dealerClient, /!dealerAppMode && !isCompletedCard && asset\.nextMaintenance/);
  assert.doesNotMatch(modal, /Desktop backup entry|WrenchIcon|headerIcon/);
  assert.match(modal, /<p>\{record.assetTitle\}<\/p>/);
  assert.match(modalStyles, /font-family: var\(--font-heading, 'Montserrat'\)/);
  assert.match(modalStyles, /font-weight: 780/);
  assert.match(modal, /Completion date/);
  assert.match(modal, /Usage at completion/);
  assert.doesNotMatch(modal, /Additional notes|Select all/);
  assert.match(modal, /What work was done/);
  assert.match(modal, /What was checked/);
  assert.match(modal, /Clear selection/);
  assert.match(modal, /Search work or parts/);
  assert.match(modal, /What work did you complete\?/);
  assert.match(modal, /Complete scheduled/);
  assert.match(modal, /Other work/);
  assert.match(modal, /Record completed/);
  assert.match(modalStyles, /\.saveChoices \{[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

test('Dealer maintenance card actions stay in one row and use the copper service action', () => {
  const actions = dealerClient.slice(
    dealerClient.indexOf('styles.trackerHeaderActions'),
    dealerClient.indexOf('</div>', dealerClient.indexOf('styles.trackerHeaderActions')),
  );
  assert.ok(actions.indexOf("'Service'") < actions.indexOf("'History'"));
  assert.ok(actions.indexOf("'History'") < actions.indexOf('<span>Manage</span>'));
  assert.doesNotMatch(actions, /Record service/);
  assert.match(dealerStyles, /\.trackerHeaderActions \{[\s\S]*?display: flex !important;[\s\S]*?flex-wrap: nowrap !important;/);
  assert.match(dealerStyles, /\.serviceActionButton\.serviceActionButton \{[\s\S]*?color: #6d350f !important;[\s\S]*?border-color: #e8a56a !important;/);
  assert.match(dealerStyles, /white-space: nowrap/);
});

test('Desktop and app servicing share the same equipment checklists and saved note format', () => {
  assert.match(scanClient, /from "\.\.\/\.\.\/\.\.\/lib\/maintenance-service-guidelines"/);
  assert.match(scanClient, /buildMaintenanceCompletionNote/);
  assert.match(modal, /checkedOptionsForProfile/);
  assert.match(modal, /servicedOptionsForProfile/);
  assert.match(modal, /buildMaintenanceCompletionNote/);
  assert.match(guidelines, /Oil level/);
  assert.match(guidelines, /Changed engine oil/);
  assert.match(guidelines, /Nuts and bolts/);
  assert.match(guidelines, /Replaced pins \/ bushes/);
});

test('Service and check-up validation follows the app rules', () => {
  assert.match(modal, /Select at least one completed item/);
  assert.match(modal, /!inHouse && !company\.trim\(\).*Enter the company or workshop name/);
  assert.match(modal, /!mechanic\.trim\(\)[\s\S]*Enter who did the work.*Enter the technician name/);
  assert.match(modal, /cannot be lower than the saved/);
  assert.match(modal, /final \$\{metric === 'hours' \? 'hour meter' : unit\} reading for this usage-based maintenance/);
  assert.match(modal, /completion date cannot be in the future/i);
});

test('scheduled and separate work explain different outcomes before saving', () => {
  assert.match(modal, /Keep the scheduled/);
  assert.match(modal, /Complete the .*dueUsage/);
  assert.match(modal, /chooseSchedule\('separate'\)/);
  assert.match(modal, /chooseSchedule\('scheduled'\)/);
  assert.match(modal, /Complete scheduled \$\{actionName\}/);
});

test('Dealer completion is owner-asset guarded, audited and refreshes recurring cards', () => {
  assert.match(dealerRoute, /body\.confirmedComplete !== true/);
  assert.match(dealerRoute, /Dealer or Supplier entry by \$\{dealerName\}/);
  assert.match(dealerTracker, /asset\.openMaintenanceRecords\.find\(\(record\) => record\.id === input\.maintenanceId\)/);
  const completion = dealerTracker.slice(dealerTracker.indexOf('export async function completeDealerTrackedMaintenance('), dealerTracker.indexOf('export async function listDealerMaintenanceReportData('));
  assert.match(completion, /completeAssetMaintenanceRecord\(\s*asset\.ownerUserId,\s*openRecord\.id,\s*input\.completion,\s*\{\s*assetId: asset\.assetId,/);
  assert.match(completion, /before: async client => \{[\s\S]*can_add_maintenance=true FOR SHARE/);
  assert.match(completion, /input\.catchUp\s*!==\s*undefined\) && !access\.rows\[0\]\.can_create_maintenance_schedules/);
  assert.match(completion, /await setAssetHistoryActor\(client,input\.dealerUserId/);
  assert.match(dealerTracker, /const refreshedAsset = await getDealerTrackedAsset/);
  assert.match(dealerClient, /The next recurring maintenance is now being tracked/);
});

test('Backend preserves actual service date and advances recurring schedules from completion', () => {
  assert.match(maintenance, /completedAt\?: unknown/);
  assert.match(maintenance, /COMPLETION_DATE_IN_FUTURE/);
  assert.doesNotMatch(maintenance, /throw new Error\('COMPLETION_USAGE_REQUIRED'\)/);
  assert.match(maintenance, /completedUsage = existing\.triggerType === 'usage'[\s\S]*?existing\.currentUsage/);
  assert.match(maintenance, /lower\(trim\(coalesce\(status, 'upcoming'\)\)\) not in \('done', 'cancelled', 'canceled'\)/);
  assert.match(maintenance, /completed_at = \$3::timestamptz/);
  assert.match(maintenance, /completedRecord\.completedAtIso/);
  assert.match(maintenance, /createNextRecurringRecord\(client, userId, completed\)/);
});
