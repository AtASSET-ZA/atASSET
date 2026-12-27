import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import loadTs from './helpers/load-ts.cjs';

const helpers = loadTs(fileURLToPath(new URL('../lib/asset-groups-shared.ts', import.meta.url)));
const { buildAssetMaintenanceReportHtml, buildAssetMaintenanceWorkbook } =
  loadTs(fileURLToPath(new URL('../lib/asset-maintenance-report.ts', import.meta.url)));
const groupCard = await readFile(new URL('../components/asset-register/RegisterGroupCard.tsx', import.meta.url), 'utf8');
const vatToggle = await readFile(new URL('../components/CardVatToggle.tsx', import.meta.url), 'utf8');

const assets = [
  { id: 'trailer', value: 150_000 },
  { id: 'unrelated', value: 75_000 },
  { id: 'truck', value: 122_400 },
  { id: 'bowser', value: 200_000 },
];

function group(valueMode) {
  return {
    id: `group-${valueMode}`,
    userId: 'owner-1',
    registerId: 'register-1',
    name: 'Farm Transport Set',
    valueMode,
    members: [
      { assetId: 'trailer', role: 'linked', relationship: 'attached_to', countsTowardTotal: valueMode === 'separate', sortOrder: 2 },
      { assetId: 'truck', role: 'primary', relationship: 'primary', countsTowardTotal: true, sortOrder: 1 },
      { assetId: 'bowser', role: 'linked', relationship: 'works_with', countsTowardTotal: valueMode === 'separate', sortOrder: 3 },
    ],
    createdAtIso: '2026-08-09T00:00:00.000Z',
    updatedAtIso: '2026-08-09T00:00:00.000Z',
  };
}

test('separate-value groups count every member and order the primary first', async () => {
  const separateGroup = group('separate');
  assert.equal(helpers.registerValueForAssets(assets, [separateGroup]), 547_400);
  assert.equal(helpers.groupRegisterValue(separateGroup, assets), 472_400);
  assert.deepEqual(
    helpers.orderAssetsByGroups(assets, [separateGroup]).map((asset) => asset.id),
    ['truck', 'trailer', 'bowser', 'unrelated'],
  );
  assert.deepEqual(
    helpers.orderAssetsByGroups(
      [assets[1], assets[0], assets[2], assets[3]],
      [separateGroup],
    ).map((asset) => asset.id),
    ['truck', 'trailer', 'bowser', 'unrelated'],
  );

  const alphaGroup = {
    ...group('separate'),
    id: 'alpha-group',
    name: 'Alpha Equipment',
    members: [
      { assetId: 'unrelated', role: 'primary', relationship: 'primary', countsTowardTotal: true, sortOrder: 0 },
    ],
  };
  assert.deepEqual(
    helpers.orderAssetsByGroups(assets, [separateGroup, alphaGroup]).map((asset) => asset.id),
    ['unrelated', 'truck', 'trailer', 'bowser'],
  );
});

test('umbrellas stay visible and unpaginated while standalone assets move between pages', async () => {
  const groupedAssets = Array.from({ length: 7 }, (_, index) => ({
    id: `grouped-${index + 1}`,
    value: 1_000,
  }));
  const standaloneAssets = Array.from({ length: 5 }, (_, index) => ({
    id: `standalone-${index + 1}`,
    value: 1_000,
  }));
  const umbrella = {
    ...group('separate'),
    id: 'seven-asset-umbrella',
    members: groupedAssets.map((asset, index) => ({
      assetId: asset.id,
      role: index === 0 ? 'primary' : 'linked',
      relationship: index === 0 ? 'primary' : 'works_with',
      countsTowardTotal: true,
      sortOrder: index + 1,
    })),
  };
  const entries = helpers.buildAssetGroupPageEntries(
    helpers.orderAssetsByGroups([...groupedAssets, ...standaloneAssets], [umbrella]),
    [umbrella],
  );

  assert.equal(entries.length, 6);
  assert.equal(entries[0].kind, 'group');
  assert.equal(entries[0].assets.length, 7);
  assert.equal(
    entries.reduce(
      (count, entry) => count + helpers.assetGroupPageEntryDisplayCount(entry, new Set()),
      0,
    ),
    6,
  );

  const expandedPages = helpers.paginateAssetGroupPageEntries(entries, 2, new Set([umbrella.id]));
  assert.equal(expandedPages.length, 3);
  assert.ok(expandedPages.every((page) => page[0].kind === 'group'));
  assert.ok(expandedPages.every((page) => page[0].group.id === umbrella.id));
  assert.ok(expandedPages.every((page) => (
    page[0].assets.map((asset) => asset.id).join(',') === groupedAssets.map((asset) => asset.id).join(',')
  )));
  assert.deepEqual(
    expandedPages.flatMap((page) => page.filter((entry) => entry.kind === 'asset').map((entry) => entry.asset.id)),
    standaloneAssets.map((asset) => asset.id),
  );
});

test('included-in-primary groups prevent register-value double counting', async () => {
  const includedGroup = group('included_in_primary');
  const memberships = helpers.buildAssetGroupMembershipMap([includedGroup]);
  assert.equal(helpers.registerValueForAssets(assets, memberships), 197_400);
  assert.equal(helpers.groupRegisterValue(includedGroup, assets), 122_400);
  assert.equal(helpers.assetCountsTowardRegisterTotal('truck', memberships), true);
  assert.equal(helpers.assetCountsTowardRegisterTotal('trailer', memberships), false);
});

test('ordinary umbrellas need no primary and count every grouped asset by default', async () => {
  const tractorGroup = {
    ...group('separate'),
    id: 'tractor-group',
    name: 'Working tractors',
    members: [
      { assetId: 'truck', role: 'member', relationship: 'grouped', countsTowardTotal: true, sortOrder: 0 },
      { assetId: 'trailer', role: 'member', relationship: 'grouped', countsTowardTotal: true, sortOrder: 1 },
      { assetId: 'bowser', role: 'member', relationship: 'grouped', countsTowardTotal: true, sortOrder: 2 },
    ],
  };

  assert.equal(helpers.getAssetGroupPrimaryAssetId(tractorGroup), '');
  assert.equal(helpers.groupRegisterValue(tractorGroup, assets), 472_400);
  assert.equal(helpers.assetGroupValueModeLabel(tractorGroup), 'Every asset counted');
});

test('any member can be excluded without requiring a primary asset', async () => {
  const groupedWithOneExcluded = {
    ...group('separate'),
    id: 'grouped-with-one-excluded',
    members: [
      { assetId: 'truck', role: 'member', relationship: 'grouped', countsTowardTotal: true, sortOrder: 0 },
      { assetId: 'trailer', role: 'member', relationship: 'grouped', countsTowardTotal: false, sortOrder: 1 },
      { assetId: 'bowser', role: 'member', relationship: 'grouped', countsTowardTotal: true, sortOrder: 2 },
    ],
  };

  assert.equal(helpers.getAssetGroupPrimaryAssetId(groupedWithOneExcluded), '');
  assert.equal(helpers.groupRegisterValue(groupedWithOneExcluded, assets), 322_400);
  assert.equal(helpers.assetGroupValueModeLabel(groupedWithOneExcluded), '2 of 3 assets counted');
});

test('a primary may include linked values while other independent assets still count', async () => {
  const buildingGroup = {
    ...group('separate'),
    id: 'building-group',
    members: [
      { assetId: 'truck', role: 'primary', relationship: 'primary', countsTowardTotal: true, sortOrder: 0 },
      { assetId: 'trailer', role: 'linked', relationship: 'component_of', countsTowardTotal: false, sortOrder: 1 },
      { assetId: 'bowser', role: 'member', relationship: 'grouped', countsTowardTotal: true, sortOrder: 2 },
    ],
  };

  assert.equal(helpers.getAssetGroupPrimaryAssetId(buildingGroup), 'truck');
  assert.equal(helpers.groupRegisterValue(buildingGroup, assets), 322_400);
  assert.equal(helpers.assetCountsTowardRegisterTotal('trailer', [buildingGroup]), false);
  assert.equal(helpers.assetCountsTowardRegisterTotal('bowser', [buildingGroup]), true);
});

test('combined and one-asset umbrellas remain visible in their Asset Registers', async () => {
  const combinedGroup = {
    ...group('separate'),
    id: 'combined-group',
    registerId: null,
  };

  const registerOneProjection = helpers.projectAssetGroupsToAssets(
    [combinedGroup],
    [{ id: 'trailer' }, { id: 'bowser' }],
  );
  assert.equal(registerOneProjection.length, 1);
  assert.equal(registerOneProjection[0].registerId, null);
  assert.deepEqual(
    registerOneProjection[0].members.map((member) => [member.assetId, member.role, member.relationship]),
    [
      ['trailer', 'linked', 'attached_to'],
      ['bowser', 'linked', 'works_with'],
    ],
  );

  const singleAssetProjection = helpers.projectAssetGroupsToAssets([combinedGroup], [{ id: 'truck' }]);
  assert.equal(singleAssetProjection.length, 1);
  assert.deepEqual(singleAssetProjection[0].members.map((member) => member.assetId), ['truck']);
  const singleAssetEntries = helpers.buildAssetGroupPageEntries([{ id: 'truck' }], singleAssetProjection);
  assert.equal(singleAssetEntries.length, 1);
  assert.equal(singleAssetEntries[0].kind, 'group');
});

test('combined totals match the exported rows even when the primary is filtered out', () => {
  const combined = { ...group('included_in_primary'), registerId: null };
  const visible = assets.filter(asset => asset.id !== 'truck');
  for (const [rows, expected] of [[assets, 197_400], [visible, 75_000]]) {
    const projected = helpers.projectAssetGroupsToAssets([combined], rows);
    const exported = helpers.decorateAssetsWithGroups(rows, projected);
    assert.equal(helpers.registerValueForAssets(rows, projected), expected);
    assert.equal(helpers.registerValueForDecoratedAssets(exported), expected);
    assert.equal(helpers.groupRegisterValue(projected[0], rows), expected - 75_000);
  }
  const excluded = assets.map(asset => ({ ...asset, registerIncludedInCombinedTotals: asset.id !== 'truck' }));
  assert.equal(helpers.registerValueForAssets(excluded, [combined]), 75_000);
});

test('group persistence validates ownership, optional primaries, per-member counting, and safe unlink behavior', async () => {
  const [persistence, schema, migration] = await Promise.all([
    readFile(new URL('../lib/asset-groups.ts', import.meta.url), 'utf8'),
    readFile(new URL('../lib/asset-registers.ts', import.meta.url), 'utf8'),
    readFile(new URL('../database/migrations/72-asset-group-member-value-counting.sql', import.meta.url), 'utf8'),
  ]);
  assert.match(persistence, /ASSET_GROUP_REGISTER_MISMATCH/);
  assert.match(persistence, /detachAssetsFromOtherGroups/);
  assert.match(persistence, /memberIds\.length < 1/);
  assert.match(schema, /unique \(asset_id\)/);
  assert.match(schema, /unlink_asset_group_on_register_change/);
  assert.match(schema, /role = 'primary'/);
  assert.match(schema, /counts_toward_total boolean not null default true/);
  assert.match(schema, /role in \('primary', 'linked', 'member'\)/);
  assert.match(schema, /relationship in \('primary', 'grouped'/);
  assert.match(schema, /alter column register_id drop not null/);
  assert.match(schema, /asset_group\.register_id is not null/);
  assert.match(schema, /\) < 1;/);
  assert.match(persistence, /register_id is null/);
  assert.match(persistence, /countsTowardTotalByAssetId/);
  assert.match(persistence, /'member',\s*'grouped',\s*true/);
  assert.doesNotMatch(persistence, /ASSET_GROUP_PRIMARY_REQUIRED/);
  assert.doesNotMatch(persistence, /set role = 'primary', relationship = 'primary'/);
  assert.match(migration, /counts_toward_total/);
  assert.match(migration, /value_mode = 'included_in_primary' THEN member\.role = 'primary'/);
  assert.match(migration, /ELSE 'member'/);
});

test('umbrella membership is not capped at 50 assets', async () => {
  const [persistence, route, client] = await Promise.all([
    readFile(new URL('../lib/asset-groups.ts', import.meta.url), 'utf8'),
    readFile(new URL('../app/api/asset-groups/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
  ]);

  assert.doesNotMatch(persistence, /MAX_GROUP_MEMBERS|ASSET_GROUP_TOO_MANY_MEMBERS/);
  assert.doesNotMatch(route, /ASSET_GROUP_TOO_MANY_MEMBERS|at most 50 assets/);
  assert.doesNotMatch(client, /members\.length\s*[<>]=?\s*50/);
});

test('group metadata and counted-value rules are present in PDF and Excel exports', async () => {
  const source = await readFile(new URL('../app/api/asset-register/export/route.ts', import.meta.url), 'utf8');
  assert.match(source, /name: 'Asset Groups'/);
  assert.match(source, /Counts in register total/);
  assert.match(source, /const COUNTS_IN_REGISTER_TOTAL_COLUMN = 'AB'/);
  assert.doesNotMatch(source, /Group relationship|textCell\('Relationship', 'tableHeader'\)/);
  assert.match(source, /SUMIF\(\$\{countsInRegisterTotalRange\},"Yes"/);
  assert.match(source, /drawPdfAssetGroupHeading/);
  assert.match(source, /Accounting note/);
  assert.match(source, /scope === 'combined'/);
  assert.match(source, /projectAssetGroupsToAssets\(allGroups, combinedAssets\)/);
});

test('the Asset Register exposes create, manage, collapse, search, and clear umbrella counting rules', async () => {
  const [client, modal] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(client, /AssetGroupManagerModal/);
  assert.match(client, /toggleAssetGroupCollapsed/);
  assert.match(client, /document\.addEventListener\('pointerdown', handleOutsideCardPointerDown\)/);
  assert.match(client, /clickedUmbrella\?\.dataset\.assetGroupId === focusedAssetGroupId/);
  assert.match(groupCard, /data-asset-group-id=\{group\.id\}/);
  assert.match(client, /data-asset-group-id=\{assetGroup\?\.id\}/);
  assert.ok(client.includes('groups.set(member.assetId,'));
  assert.ok(client.includes('matchRegisterAssets(reportRows, query, groups)'));
  assert.match(groupCard, /valueLabel='Combined value'/);
  assert.match(modal, /No primary asset/);
  assert.match(modal, /Choose a primary asset/);
  assert.match(modal, /Each asset has its own value/);
  assert.match(modal, /label: 'Primary asset', detail: 'Counts towards the group total'/);
  assert.match(modal, /label: 'Linked to primary', detail: 'Already counted in the primary asset’s value'/);
  assert.match(modal, /Do not add to group total/);
  assert.doesNotMatch(modal, /label="Relationship"|RELATIONSHIP_OPTIONS|assetGroupRelationshipLabel/);
  assert.match(modal, /Asset values, maintenance history, documents and photos will stay with each asset/);
  assert.match(client, /combinedMode=\{inGroupCombinedScope\}/);
  assert.match(client, /isResolvedCombinedGroup/);
  assert.ok(modal.includes('money(countedValue)'));
  assert.ok(modal.includes('combinedMode ? asset.registerName'));
});

test('quick controls use clear chevrons, balanced spacing, and concise hover labels', async () => {
  const [client, styles] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8'),
  ]);
  assert.match(client, /data-tooltip=\{flaggedUmbrella \? 'Unflag group' : isFlagged \? 'Remove flag' : 'Flag asset'\}/);
  assert.match(client, /data-tooltip="Move asset"/);
  assert.match(client, /data-tooltip="Switch asset register"/);
  assert.match(client, /cardGroup\s+\? 'Manage asset group'/);
  assert.match(client, /isResolvedCombinedGroup\s+\? 'Open combined group'/);
  assert.match(client, /:\s+'Group assets'/);
  assert.match(vatToggle, /'Show excl\. VAT' : 'Show incl\. VAT'/);
  assert.match(groupCard, /className=\{`\$\{styles\.assetHeaderActions\} \$\{styles\.assetGroupHeaderActions\}`\}/);
  assert.match(client, /data-tooltip=\{isCollapsed \? 'Open group' : 'Close group'\}/);
  assert.match(client, /styles\.assetDetailsChevron/);
  assert.doesNotMatch(client, /assetGroupCollapseButton|assetGroupCollapseChevron/);
  assert.doesNotMatch(client, /<span aria-hidden="true">\{isCollapsed \? '⌄' : '⌃'\}<\/span>/);
  assert.match(styles, /\.assetGroupMemberActions\.assetSideActions/);
  assert.match(styles, /\.controlTooltip::after[\s\S]*?content: attr\(data-tooltip\)/);
  assert.match(styles, /\.cardViewDetailsButton \.assetDetailsChevron/);
  assert.match(styles, /\[aria-expanded="true"\] \.customSelectChevron/);
});

test('umbrella cards expose aligned actions and the Manage modal uses a clear option-card menu', async () => {
  const [client, modal, styles] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /onClick=\{\(\) => openAssetGroupShare\(group\)\}/);
  assert.match(client, /onClick=\{\(\) => toggleAssetGroupCollapsed\(group\.id\)\}/);
  assert.match(client, /const groupAnchorAsset = disposedMode[\s\S]*?: assetsById\.get\(primaryAssetId\)/);
  assert.ok(client.includes('groupAnchorAsset && void openManage(group.id, () => openAssetGroupManager(groupAnchorAsset))'));
  assert.match(client, /<span>Share<\/span>[\s\S]*?<span>\{isCollapsed \? 'Open' : 'Hide details'\}<\/span>[\s\S]*?<span>Manage<\/span>/);
  assert.match(styles, /\.page \.assetGroupHeaderActions \{[\s\S]*?grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(client, /valuesRestricted \? hiddenValue : disposedMode [^\n]*: money\(displayedGroupValue\)/);
  assert.doesNotMatch(client, /styles\.assetGroupValueLabel|styles\.assetGroupValueVat/);
  assert.match(styles, /\.assetGroupValue \{[\s\S]*?gap: 0\.18rem;[\s\S]*?text-align: right;/);
  assert.match(styles, /\.assetGroupValue strong \{[\s\S]*?font-size: clamp\(0\.96rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 1\.25\), 1\.15rem\);/);
  assert.match(modal, /Edit group/);
  assert.match(modal, /<strong>Manage asset group<\/strong>/);
  assert.match(modal, /Name, structure and assets/);
  assert.match(modal, /Group name/);
  assert.match(modal, /How should the group value be calculated/);
  assert.match(modal, /Choose assets/);
  assert.match(modal, /Download reports/);
  assert.match(modal, /Ungroup assets/);
  assert.match(modal, /<ExportFormatCards/);
});

test('the umbrella Manage modal reuses the readable asset Manage and report-format patterns', async () => {
  const [modal, modalStyles, registerStyles] = await Promise.all([
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.module.css', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8'),
  ]);

  assert.match(modal, /view === 'menu'/);
  assert.match(modal, /import registerStyles from '\.\.\/\.\.\/app\/asset-register\/page\.module\.css'/);
  assert.match(modal, /registerStyles\.optionsModal/);
  assert.match(modal, /registerStyles\.modalOverlay/);
  assert.match(modal, /registerStyles\.optionFeaturedButton/);
  assert.match(modal, /registerStyles\.optionDangerButton/);
  assert.match(modal, /Permanently ungroup assets[\s\S]*?Shared group links will stop working/);
  assert.match(modal, /Group valuation/);
  assert.match(modal, /Maintenance report/);
  assert.match(modal, /Fuel report/);
  assert.match(modal, /Depreciation log/);
  assert.match(modal, /Cost of ownership/);
  assert.doesNotMatch(modal, /Saved documents|href="\/documents"/);
  assert.match(modal, /accountStyles\.modalCloseButton/);
  assert.match(modal, /selected=\{reportFormat\}/);
  assert.match(modal, /registerStyles\.modalCard/);
  assert.match(modal, /onChoose=\{format => \{ setReportFormat\(format\); setReportStep\('filters'\); \}\}/);
  assert.match(modal, /accountStyles\.ghostButton/);
  assert.match(modal, /function AssetGroupMemberSelect/);
  assert.match(modal, /createPortal/);
  assert.match(modal, /type AssetGroupEditorStep = 1 \| 2 \| 3/);
  assert.doesNotMatch(modal, /AssetGroupEditorProgress|Asset group setup progress/);
  assert.match(modal, /name="umbrellaName"/);
  assert.match(modal, /editorStep === 1/);
  assert.match(modal, /editorStep === 2/);
  assert.match(modal, /editorStep === 3/);
  assert.match(modal, /editorStep < 3 \? 'Next'/);
  assert.match(modal, /label="Role and value"/);
  assert.match(modal, /selected && !hasPrimaryAsset/);
  assert.match(modal, /role="switch"/);
  assert.match(modal, /event\.target\.checked \? 'included' : 'excluded'/);
  assert.match(modal, /countsTowardTotalByAssetId/);
  assert.match(modal, /primaryAssetId: hasPrimaryAsset \? primaryAssetId : null/);
  assert.doesNotMatch(modal, /label="Relationship"|RELATIONSHIP_OPTIONS|assetGroupRelationshipLabel/);
  assert.doesNotMatch(modal, /<select value=\{asset\.id === primaryAssetId/);
  assert.match(modalStyles, /\.memberSelectMenu \{[\s\S]*?position: fixed;[\s\S]*?z-index: 1400;/);
  assert.match(modalStyles, /\.memberSelectOptionActive/);
  assert.match(modalStyles, /\.manageMenuGrid \.manageMenuDanger \{[\s\S]*?grid-column: 1 \/ -1;/);
  assert.doesNotMatch(modalStyles, /\.wizardPanel \{[\s\S]*?min-height: clamp\(20rem, (?:calc\(var\(--website-design-vh(?:, 1vh)?\) \* 43\)|calc\(var\(--website-visible-height(?:, 100vh)?\) \* 0\.43\)), 29rem\)/);
  assert.match(modalStyles, /\.wizardFooter/);
  assert.match(modalStyles, /\.stepNumber \{[\s\S]*?width: 46px;[\s\S]*?height: 46px;/);
  assert.match(modalStyles, /\.stepCopy strong \{[\s\S]*?font-size: 1\.375rem/);
  assert.match(modalStyles, /\.manageHeader h3 \{[\s\S]*?font-size: clamp\(2rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 3\.1\), 2\.65rem\)/);
  assert.match(modalStyles, /\.manageMenuGrid \.manageMenuAction strong \{[\s\S]*?font-size: 1\.12rem/);
  assert.match(modalStyles, /\.manageMenuGrid \.manageMenuAction \.menuOptionSubtitle \{[\s\S]*?font-size: 0\.94rem/);
  assert.match(modal, /styles\.manageMenuIconTile/);
  assert.match(modal, /styles\.manageMenuEditIcon/);
  assert.match(modal, /styles\.manageMenuReportIcon/);
  assert.match(modal, /styles\.manageMenuRemoveIcon/);
  assert.match(modal, /<i className=\{`\$\{styles\.manageMenuIconTile\}/);
  assert.doesNotMatch(modal, /<span className=\{`\$\{styles\.manageMenuIconTile\}/);
  assert.match(modalStyles, /\.manageMenuIconTile \{[\s\S]*?grid-column: 1;[\s\S]*?justify-self: center;[\s\S]*?width: 46px;[\s\S]*?height: 46px;[\s\S]*?font-style: normal;/);
  assert.match(modalStyles, /\.manageMenuIconGlyph \{[\s\S]*?width: 24px;[\s\S]*?height: 24px;/);
  assert.doesNotMatch(modal, /MembersIcon className=\{`\$\{registerStyles\.buttonIcon\}/);
  assert.match(modalStyles, /\.backdrop \{/);
  assert.match(registerStyles, /\.ownerCommandModal \.optionsModalHeader h3 \{[\s\S]*?font-size: clamp\(2\.05rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 3\.25\), 2\.8rem\)/);
  assert.match(registerStyles, /\.ownerCommandModal \.ownerCommandGrid \.ownerCommandAction strong \{[\s\S]*?font-size: 1\.12rem/);
  assert.match(registerStyles, /\.ownerCommandModal \.ownerCommandGrid \.ownerCommandAction small \{[\s\S]*?font-size: 0\.94rem/);
});

test('umbrella report downloads use custom selectors, clear spacing, and the shared maintenance exporter', async () => {
  const [client, modal, modalStyles, maintenanceRoute] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.module.css', import.meta.url), 'utf8'),
    readFile(new URL('../app/api/maintenance/report/route.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /searchParams\.set\('maintenanceType', filters\.maintenanceType/);
  assert.match(modal, /function ReportSelect/);
  assert.match(modal, /Services and repairs/);
  assert.doesNotMatch(modal, /Checked only/);
  assert.match(modal, /Services only/);
  assert.match(modal, /Repairs only/);
  assert.match(maintenanceRoute, /parseProcedureKind/);
  assert.match(maintenanceRoute, /maintenanceRecordProcedureKind\(record\) === procedureKind/);
  assert.match(modal, /registerStyles\.reportSelectMenu/);
  assert.doesNotMatch(modal, /<select value=\{maintenanceType\}/);
  assert.match(modalStyles, /\.reportActions \{[\s\S]*?margin-top: 1\.75rem !important;[\s\S]*?border-top:/);
});

test('umbrella sharing and downloads are limited to grouped assets', async () => {
  const [client, exportRoute] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/api/asset-register/export/route.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /const assetGroupShareAssets = useMemo/);
  assert.match(client, /source: isAssetGroupShare \? 'asset_group' : 'full_asset_register'/);
  assert.match(client, /snapshotType: isAssetGroupShare \? 'asset_group' : 'full_asset_register'/);
  assert.match(client, /Unrelated assets stay private/);
  assert.match(client, /onDownloadPdf=\{handleDownloadAssetGroupPdf\}/);
  assert.match(client, /onDownloadXlsx=\{handleDownloadAssetGroupXlsx\}/);
  assert.match(client, /onDownloadReport=\{handleDownloadAssetGroupReport\}/);
  assert.match(client, /new URLSearchParams\(\{ groupId: group\.id, report: reportKind, format \}\)/);
  assert.match(client, /new URLSearchParams\(\{ groupId: group\.id, format \}\)/);
  assert.match(client, /async function handleDownloadAssetGroupPdf[\s\S]*?await handleExportPdf\([\s\S]*?'full',[\s\S]*?groupAssets,[\s\S]*?group\.name/);
  assert.match(client, /async function handleExportPdf[\s\S]*?buildAssetRegisterSummaryReportHtml\(reportPayload\)[\s\S]*?externalShareReportScope === 'register' \|\| externalShareReportScope === 'group'/);
  assert.match(client, /params\.set\('groupId', groupId\.trim\(\)\)/);
  assert.match(exportRoute, /const requestedGroupId = cleanText\(params\.get\('groupId'\)\)/);
  assert.match(exportRoute, /requestedGroupAssetIds\.has\(item\.id\)/);
  assert.match(exportRoute, /scopedRawBundles/);
});

test('umbrella-aware pagination keeps every umbrella visible and the full header toggles the group', async () => {
  const [client, styles] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /buildAssetGroupPageEntries\(groupedFilteredAssets, individualView \? \[\] : displayAssetGroups\)/);
  assert.match(client, /paginateAssetGroupPageEntries\(registerPaginationEntries, numericPageSize, expandedAssetGroupIds\)/);
  assert.match(client, /umbrellaPaginationEntryCount/);
  assert.match(client, /Standalone assets per page/);
  assert.match(client, /const registerRangeItems = filteredRegisterRows\.length/);
  assert.match(client, /Standalone assets \$\{pageStart \+ 1\}–\$\{pageEnd\} of \$\{standalonePaginationEntryCount\}/);
  assert.match(client, /className=\{styles\.registerRangeSummary\} aria-label=\{registerRangeDescription\}/);
  assert.match(client, /className=\{styles\.registerRangeItem\}/);
  assert.doesNotMatch(client, / · \$\{filteredAssets\.length\} \$\{filteredAssets\.length === 1 \? 'asset' : 'assets'\}/);
  assert.match(styles, /\.heroTotalFooter \.registerRangeSummary \{[\s\S]*?flex-wrap: wrap !important;[\s\S]*?overflow: visible !important;/);
  assert.match(styles, /\.registerRangeSummary \.registerRangeItem \{[\s\S]*?white-space: nowrap;/);
  assert.doesNotMatch(client, /pageSizeForVisibleCardCount/);
  assert.match(client, /visiblePaginationEntries\.flatMap\(\(entry\) => entry\.assets\)/);
  assert.match(client, /target\.closest\('button, a, input, select, textarea, label, summary, \[role="button"\], \[contenteditable\]'\)/);
  assert.match(client, /onClick=\{\(event\) => \{[\s\S]*?toggleAssetGroupCollapsed\(group\.id\);/);
  assert.match(client, /const nextExpandedGroupIds = willExpand \? new Set\(\[groupId\]\) : new Set<string>\(\)/);
  assert.match(client, /compareUmbrellaAssetsByAttention/);
  assert.match(client, /assets: \[\.\.\.entry\.assets\]\.sort\([\s\S]*?return compareUmbrellaAssetsByAttention\(a, b\)/);
  assert.match(client, /styles\.assetGroupHeaderRowMuted/);
  assert.match(styles, /\.assetGroupHeader \{[\s\S]*?cursor: pointer;/);
  assert.match(styles, /\.assetCardRowMuted,\s*\.assetGroupHeaderRowMuted/);
});

test('assets can be dragged into groups without breaking group integrity', async () => {
  const [client, route, persistence, styles] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/api/asset-groups/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../lib/asset-groups.ts', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8'),
  ]);
  assert.match(client, /draggable=\{canManageAssetGroups && !isSavingAssetGroup\}/);
  assert.match(client, /method: 'PATCH'/);
  assert.match(groupCard, /dropTarget && .*Drop asset here/);
  assert.match(route, /export async function PATCH/);
  assert.match(route, /moveAssetToGroup/);
  assert.match(persistence, /sourceMemberCount <= 1/);
  assert.match(persistence, /set role = 'member', relationship = 'grouped'/);
  assert.match(persistence, /'member',\s*'grouped',\s*true/);
  assert.doesNotMatch(persistence, /set role = 'primary', relationship = 'primary'/);
  assert.match(styles, /\.assetGroupHeaderRowDropTarget \.assetGroupHeader/);
});

test('the Switch flow can move an asset into an available umbrella', async () => {
  const [client, styles] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /type AssetMoveDestination = 'register' \| 'umbrella'/);
  assert.match(client, /<MoveAssetDestinationPicker/);
  const picker = await readFile(new URL('../components/asset-register/MoveAssetDestinationPicker.tsx', import.meta.url), 'utf8');
  assert.match(picker, /Target group/);
  assert.match(picker, /Move to group/);
  assert.match(client, /buildAssetGroupsApiUrl\(undefined, combinedScope\)/);
  assert.match(client, /targetGroupId: targetGroup\.id/);
  assert.match(client, /group\.registerId === null \|\| !group\.members\.some/);
  assert.match(client, /remainingMembers\.map/);
  assert.match(styles, /\.assetRegisterMoveDestinationTabs/);
  assert.match(styles, /\.assetRegisterMoveDestinationTabActive/);
});

test('umbrellas stay first, sort alphabetically within attention priority, start folded, and expose their unnoted alert count', async () => {
  const [client, styles, helpers] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8'),
    readFile(new URL('../lib/asset-groups-shared.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /const \[expandedAssetGroupIds, setExpandedAssetGroupIds\] = useState<Set<string>>\(\(\) => new Set\(\)\)/);
  assert.ok(client.includes('expandedIds={expandedAssetGroupIds}'));
  assert.ok(groupCard.includes('const expanded = expandedIds.has(group.id)'));
  assert.ok(groupCard.includes('renderGroup(group, !expanded)'));
  assert.ok(client.includes('umbrellaAttentionSummary('));
  assert.ok(client.includes('byId.get(member.assetId)'));
  assert.ok(groupCard.includes('{attention.updates} to note'));
  assert.match(styles, /\.assetGroupUmbrella \{[\s\S]*?position: relative;[\s\S]*?overflow: visible;/);
  assert.match(styles, /\.assetGroupAlertBadge \{/);
  assert.match(helpers, /left\.group\.name\.localeCompare\(right\.group\.name, 'en-ZA'/);
});

test('View details stays on one line inside grouped cards', async () => {
  const styles = await readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8');
  assert.match(
    styles,
    /\.page \.assetHeaderActions \.cardViewDetailsButton > span \{[\s\S]*?white-space: nowrap !important;/,
  );
  assert.match(
    styles,
    /\.page \.assetHeaderActions \.cardOptionsButton,[\s\S]*?\.cardViewDetailsButton,[\s\S]*?\.cardManageButton \{[\s\S]*?height: 3\.35rem;/,
  );
  assert.match(styles, /width: min\(32rem, 100%\)/);
});

test('combined register creation always chooses a real owning register', async () => {
  const [client, valuationClient, valuationRoute] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/valuation/valuation-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/api/valuation-runs/route.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /const canAddAssetsToActiveRegister = canUseOwnerOnlyAssetActions/);
  const options = client.slice(client.indexOf('const addAssetRegisterOptions ='), client.indexOf('const addAssetTargetRegister ='));
  assert.ok(options.includes('register.id && register.id !== COMBINED_REGISTER_ID'));
  // Exercise the actual selection handler with only the React setters it uses.
  const handler = client.slice(client.indexOf('function continueAddAssetForRegister('), client.indexOf('function closeAddAssetChoiceModal('));
  const state = { target: null, notice: null, picker: true, choices: false };
  const bindings = {
    addAssetRegisterOptions: [{ value: 'farm' }, { value: 'fleet' }],
    assetModalReturnRef: { current: null },
    returningFromManualRegister: { current: '' }, manualCreateKey: { current: '' },
    setManualTouched() {}, crypto: {randomUUID: () => 'draft-id'},
    resetEditor() {}, createAcquisitionDraft() {}, setNewAssetAcquisitionDraft() {}, setResumeSingleAsset() {},
    setNotice(value) { state.notice = value; },
    setAddAssetTargetRegisterId(value) { state.target = value; },
    setIsAddAssetDestinationModalOpen(value) { state.picker = value; },
    setIsAddChoiceModalOpen(value) { state.choices = value; },
  };
  const select = new Function(...Object.keys(bindings), ts.transpile(handler) + '\nreturn continueAddAssetForRegister;')(...Object.values(bindings));
  for (const invalid of ['', '__combined_asset_registers__', 'unknown']) {
    select(invalid);
    assert.equal(state.notice?.tone, 'error');
    assert.equal(state.target, null);
    assert.equal(state.picker, true);
    assert.equal(state.choices, false);
  }
  select('fleet');
  assert.equal(bindings.manualCreateKey.current, 'draft-id');
  assert.deepEqual(state, { target: 'fleet', notice: null, picker: false, choices: true });
  assert.match(client, /<AddAssetRegisterPicker\s+advanceOnSelect initialSelectedId=\{addAssetTargetRegisterId\}\s+options=\{addAssetRegisterOptions\}\s+onSelect=\{continueAddAssetForRegister\}/);
  assert.match(client, /const destinationRegisterId = String\([\s\S]*?addAssetTargetRegisterId/);
  assert.match(client, /destinationRegisterId === COMBINED_REGISTER_ID/);
  assert.match(client, /registerId: destinationRegisterId \|\| null/);
  assert.match(client, /params\.set\('registerId', targetRegisterId\)/);
  assert.match(valuationClient, /if \(resolvedTargetRegisterId\) \{\s*savePayload\.registerId = resolvedTargetRegisterId;/);
  assert.match(valuationClient, /registerQuery\.set\('registerId', resolvedTargetRegisterId\)/);
  assert.match(valuationRoute, /const targetRegister = targetRegisterId\s*\? await getAssetRegisterForUser/);
  assert.match(valuationRoute, /if \(targetRegisterId && !targetRegister\)/);
});

test('umbrella creation is register-wide while member controls target the physical asset', async () => {
  const [client, modal, styles] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /onClick=\{openCreateAssetGroupManager\}[\s\S]*?<span>Create group<\/span>/);
  assert.match(client, /open=\{isAssetGroupModalOpen\}/);
  assert.match(modal, /if \(!open\) return null;/);
  assert.doesNotMatch(modal, /if \(!open \|\| !anchorAsset\) return null;/);
  assert.match(modal, /if \(hasPrimaryAsset && !primaryAssetId\) \{[\s\S]*?setPrimaryAssetId\(asset\.id\)/);

  const groupHeaderBlock = client.slice(
    client.indexOf('renderGroup={(group, isCollapsed)'),
    client.indexOf('renderAsset={', client.indexOf('renderGroup={(group, isCollapsed)')),
  );
  assert.doesNotMatch(groupHeaderBlock, /assetGroupSideActions/);
  assert.match(groupHeaderBlock, /openAssetGroupShare\(group\)/);
  assert.match(groupHeaderBlock, /openAssetGroupManager\(groupAnchorAsset\)/);

  const assetStart = client.indexOf('const isMarkingLicenseRenewalAlertNoted');
  const articleStart = client.indexOf('<article', assetStart);
  const headerStart = client.indexOf('<div className={styles.assetHeader}', articleStart);
  assert.ok(assetStart >= 0 && articleStart > assetStart && headerStart > articleStart);
  assert.doesNotMatch(client.slice(assetStart, articleStart), /assetSideActions/);
  const sharedInCardActions = client.slice(articleStart, headerStart);
  assert.match(sharedInCardActions, /handleAssetFlagToggle\(asset\)/);
  assert.match(sharedInCardActions, /openAssetRegisterMoveManager\(asset\)/);
  assert.match(sharedInCardActions, /openAssetGroupManager\(asset\)/);
  assert.match(styles, /\.assetCardRow > \.assetCard \{[\s\S]*?padding-left:/);
  assert.match(styles, /\.assetGroupMemberActions\.assetSideActions/);

  assert.match(sharedInCardActions, /canUseOwnerOnlyAssetActions \? \(/);
  assert.match(sharedInCardActions, /styles\.assetGroupMemberActions/);
  assert.match(sharedInCardActions, /cardGroup \|\| isResolvedCombinedGroup/);
  assert.doesNotMatch(modal, /disabled=\{unavailable \|\| asset\.id === anchorAsset\?\.id\}/);
  assert.match(modal, /Currently in .*existingGroup.*Will move here when saved.*Select to move here/);
  assert.match(modal, /selectedAssetIds\.length < 1/);
});

test('umbrella drag auto-scroll and asset discovery cover long registers and saved details', async () => {
  const [client, modal] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.tsx', import.meta.url), 'utf8'),
  ]);

  assert.match(client, /ASSET_GROUP_AUTO_SCROLL_EDGE_PX/);
  assert.match(client, /ASSET_GROUP_AUTO_SCROLL_MIN_PX = 8/);
  assert.match(client, /ASSET_GROUP_AUTO_SCROLL_MAX_PX = 64/);
  assert.match(client, /window\.addEventListener\('dragover', handleAssetDragOver\)/);
  assert.match(client, /window\.addEventListener\('wheel', handleAssetDragWheel, \{ passive: false \}\)/);
  assert.match(client, /assetGroupWheelScrollDelta\(event\.deltaY, event\.deltaMode, viewportHeight\)/);
  assert.match(client, /event\.preventDefault\(\);[\s\S]*?window\.scrollBy\(\{ top: scrollDelta, left: 0, behavior: 'auto' \}\)/);
  assert.match(client, /window\.requestAnimationFrame\(runAssetDragAutoScroll\)/);
  assert.match(client, /window\.scrollBy\(\{ top: scrollDelta, left: 0, behavior: 'auto' \}\)/);
  assert.match(client, /const assetGroupModalAssets = useMemo/);
  assert.match(client, /categoryLabel: assetKindLabel\(asset\)/);
  assert.match(client, /serialNumber: asset\.serialNumber/);
  assert.match(client, /registrationNumber: readLicenseRegistrationNumber\(asset\)/);
  assert.match(client, /searchableText: buildSearchableText\(asset\)/);
  assert.ok(modal.includes('<AssetSerialNumber value={asset.serialNumber}'));
  assert.ok(modal.includes('assetMatchesSearch(asset, search)'));
  const searchCode = modal.slice(modal.indexOf('function normalizeAssetSearch('), modal.indexOf('export default function AssetGroupManagerModal'));
  const matches = new Function(ts.transpile(searchCode) + '\nreturn assetMatchesSearch;')();
  const tractor = {
    title: 'John Deere', categoryLabel: 'Tractor', serialNumber: 'SN-123',
    registrationNumber: 'CA 456', notes: 'Orchard', searchableText: 'hydraulic', registerName: 'Farm',
  };
  for (const query of ['deere tractor', 'SN123', 'ca456', 'orchard', 'hydraulic', 'farm']) {
    assert.ok(matches(tractor, query), query);
  }
  assert.equal(matches(tractor, 'deere trailer'), false);
});

test('umbrella create and manage forms keep their footer actions fully visible', async () => {
  const styles = await readFile(new URL('../components/asset-register/AssetGroupManagerModal.module.css', import.meta.url), 'utf8');

  assert.match(styles, /\.dialog > form \{[\s\S]*?flex: 1 1 auto;[\s\S]*?min-height: 0;[\s\S]*?overflow: hidden;/);
  assert.match(styles, /\.body \{[\s\S]*?flex: 1 1 auto;[\s\S]*?max-height: none;[\s\S]*?overflow-y: auto;/);
  assert.match(styles, /\.footer \{[\s\S]*?flex: 0 0 auto;[\s\S]*?padding: 18px 36px max\(24px, env\(safe-area-inset-bottom\)\);/);
});

test('asset disposal uses a valid withdrawn marketplace state and reuses the umbrella wizard design', async () => {
  const [client, styles, groupModalStyles, lifecycle, route] = await Promise.all([
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/page.module.css', import.meta.url), 'utf8'),
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.module.css', import.meta.url), 'utf8'),
    readFile(new URL('../lib/asset-lifecycle.ts', import.meta.url), 'utf8'),
    readFile(new URL('../app/api/asset-register/route.ts', import.meta.url), 'utf8'),
  ]);
  const deleteHandler = route.slice(route.indexOf('export async function DELETE'));
  const disposalModal = client.slice(client.indexOf('{disposalCandidateAsset && !disposalUploadFiles'), client.indexOf('{isExportModalOpen ? ('));

  assert.doesNotMatch(lifecycle, /marketplace_status[\s\S]{0,120}'off'/);
  const transfers = await readFile(new URL('../lib/asset-transfers.ts', import.meta.url), 'utf8');
  for (const implementation of [lifecycle, transfers]) {
    assert.match(implementation, /marketplace_status = case when marketplace_status is null then null else 'withdrawn' end/i);
  }
  assert.match(deleteHandler, /The asset could not be archived\. Please try again\./);
  assert.doesNotMatch(deleteHandler, /formatUnknownError\(error/);
  assert.match(client, /draft\.reason === 'mistake_duplicate'[\s\S]{0,100}\? \{ reason: draft\.reason, deleteConfirmation \}/);
  assert.match(disposalModal, /disposalDraft\.reason === 'mistake_duplicate' \? <p[\s\S]*?disposalLayout\.notice[\s\S]*?: <div[\s\S]*?disposalLayout\.fields/);
  assert.match(disposalModal, /No price or disposal details are required\./);

  assert.match(client, /import groupModalStyles from '\.\.\/\.\.\/components\/asset-register\/AssetGroupManagerModal\.module\.css';/);
  assert.match(client, /import disposalStyles from '.*MarketplaceOutcomeModal\.module\.css'/);
  for (const className of ['backdrop', 'dialog', 'header', 'closeButton', 'body', 'wizardBody', 'step', 'wizardActions', 'cancelButton', 'primaryButton']) {
    assert.ok(disposalModal.includes(`disposalStyles.${className}`), `shared marketplace style: ${className}`);
  }
  assert.match(disposalModal, /className=\{disposalLayout\.form\}/);
  assert.match(disposalModal, /<h2 id="disposal-title">\{savedDisposal \? 'Disposal details' : .*'Sell or remove this asset'\}<\/h2>/);
  assert.match(disposalModal, /<AssetFlowProgress\s+label="Asset outcome progress"/);
  assert.ok(disposalModal.indexOf('<AssetFlowProgress') < disposalModal.indexOf('disposalStyles.wizardBody'));
  assert.doesNotMatch(disposalModal, /groupModalStyles\.(stepNumber|intro|wizardProgress)/);

  assert.match(groupModalStyles, /\.dialog \{[\s\S]*?width: min\(1120px, var\(--website-dialog-reference-width, 100%\)\);[\s\S]*?max-height: min\(880px, calc\((?:calc\(var\(--website-design-vh(?:, 1vh)?\) \* 100\)|calc\(var\(--website-visible-height(?:, 100vh)?\) \* 1\)) - 48px\)\);/);
  assert.match(groupModalStyles, /\.header \{[\s\S]*?padding: 28px 36px 24px;/);
  assert.match(groupModalStyles, /\.header h2 \{[\s\S]*?font-size: clamp\(28px, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 4\), 38px\);[\s\S]*?line-height: 1\.04;/);
  assert.match(groupModalStyles, /\.body \{[\s\S]*?padding: 26px 36px 30px;/);
  assert.match(groupModalStyles, /\.stepCopy strong \{[^}]*font-size: 1\.375rem;[^}]*font-weight: 800;/);
  assert.match(groupModalStyles, /\.footer \{[\s\S]*?padding: 18px 36px max\(24px, env\(safe-area-inset-bottom\)\);/);
  assert.match(styles, /\.assetDisposalProgressFour \{[\s\S]*?grid-template-columns: repeat\(4, minmax\(0, 1fr\)\) !important;/);
  assert.match(styles, /\.assetDisposalFooter > :nth-child\(2\):last-child \{[\s\S]*?grid-column: 1 \/ -1;[\s\S]*?grid-row: 1;/);
  assert.doesNotMatch(styles, /\.assetDisposalOverlay \{|\.assetDisposalModal \{|\.assetDisposalBody \{|\.assetDisposalActions \{/);
});

test('combined Asset Register groups are account-wide, preserve member counting, and project in every output', async () => {
  const [route, client, persistence, exportRoute] = await Promise.all([
    readFile(new URL('../app/api/asset-groups/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../app/asset-register/asset-register-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../lib/asset-groups.ts', import.meta.url), 'utf8'),
    readFile(new URL('../app/api/asset-register/export/route.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(route, /isCombinedGroupRequest/);
  assert.match(route, /scope: combined \? 'combined' : 'register'/);
  assert.match(persistence, /const storedRegisterId = registerId \|\| null/);
  assert.match(persistence, /input\.countsTowardTotalByAssetId/);
  assert.doesNotMatch(persistence, /const valueMode = isCombinedScope \? 'separate'/);
  assert.match(client, /projectAssetGroupsToAssets\(assetGroups, registerRows\)/);
  assert.match(client, /window\.location\.assign\('\/asset-register'\)/);
  assert.match(client, /reportAssetGroups = projectAssetGroupsToAssets\(assetGroups, reportAssets\)/);
  assert.match(exportRoute, /combinedGroups = scope === 'combined'/);

});

test('umbrella and Maintenance page exports preserve completed maintenance history', async () => {
  const [route, report, maintenance, scanHistory, maintenanceClient, modal] = await Promise.all([
    readFile(new URL('../app/api/maintenance/report/route.ts', import.meta.url), 'utf8'),
    readFile(new URL('../lib/asset-maintenance-report.ts', import.meta.url), 'utf8'),
    readFile(new URL('../lib/asset-maintenance.ts', import.meta.url), 'utf8'),
    readFile(new URL('../lib/scan-assets.ts', import.meta.url), 'utf8'),
    readFile(new URL('../app/maintenance/maintenance-client.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/asset-register/AssetGroupManagerModal.tsx', import.meta.url), 'utf8'),
  ]);

  assert.match(route, /scope === 'upcoming' \? 'upcoming' : scope === 'done' \? 'done' : 'all'/);
  assert.match(route, /including stand-alone services, check-ups and repairs/);
  assert.match(route, /includeCompletedScanHistory: true/);
  assert.match(route, /completedScanHistoryAssetIds: groupMemberAssetIds \?\? undefined/);
  assert.match(route, /groupMemberIds\.has\(record\.assetId\)/);
  assert.match(report, /records: records\.filter\(\(record\) => record\.status === 'done'\)/);
  assert.match(report, /title: 'Completed Maintenance'/);
  assert.match(maintenance, /recordStandaloneAssetMaintenanceCompletion/);
  assert.match(maintenance, /listCompletedMaintenanceScanEventsForAssets/);
  assert.match(maintenance, /function mergeCompletedScanHistory/);
  assert.match(maintenance, /scanHistoryMatchesPersistedRecord/);
  assert.match(maintenance, /completedNotes: event\.sourceNote \|\| event\.summary \|\| event\.note/);
  assert.match(scanHistory, /export async function listCompletedMaintenanceScanEventsForAssets/);
  assert.match(scanHistory, /sourceNote: note/);
  assert.match(scanHistory, /const createdAtIso = asIsoTimestamp\(row\.created_at\) \?\? ""/);
  assert.match(scanHistory, /notedAtIso: asIsoTimestamp\(row\.maintenance_noted_at\)/);
  const scanEventMapper = scanHistory.slice(
    scanHistory.indexOf('function mapScanEventRow'),
    scanHistory.indexOf('function splitMaintenanceNoteLines'),
  );
  assert.match(scanEventMapper, /entryAddedAtIso: asIsoTimestamp\(row\.entry_added_at\)/);
  assert.match(scanEventMapper, /createdAtIso,/);
  assert.doesNotMatch(scanEventMapper, /createdAtIso: row\.created_at/);
  assert.match(scanHistory, /coalesce\(to_jsonb\(e\)->>'note', ''\) as note/);
  assert.match(scanHistory, /null::text as maintenance_noted_at/);
  assert.match(scanHistory, /order by e\.created_at desc, e\.id desc/);
  const historyQuery = scanHistory.slice(
    scanHistory.indexOf('export async function listCompletedMaintenanceScanEventsForAssets'),
    scanHistory.indexOf('export async function markAssetMaintenanceStatusNoted'),
  );
  assert.doesNotMatch(historyQuery, /assetMaintenanceStatusSelectSql/);
  assert.doesNotMatch(historyQuery, /inner join/);
  assert.doesNotMatch(historyQuery, /limit \$\{/);
  assert.match(maintenance, /must never block the current[\s\S]*?maintenance report from opening/);
  assert.match(maintenance, /completed maintenance scan history could not be loaded/);
  assert.match(maintenanceClient, /key:\s*'status',\s*label:\s*'Maintenance status',\s*initial:\s*'all'/);
  assert.match(maintenanceClient, /value:\s*'done',\s*label:\s*'Completed maintenance'/);
  assert.ok(maintenanceClient.includes("selection.fields.status === 'done' ? 'done' : selection.assetId !== 'all' ? 'asset' : 'total'"));
  assert.match(modal, /Services and repairs/);
});

test('maintenance PDF and Excel builders accept PostgreSQL Date timestamps', async () => {
  const databaseTimestamp = new Date('2026-07-30T08:15:00.000Z');
  const record = {
    id: 'scan-history:event-1',
    status: 'done',
    computedStatus: 'done',
    title: 'Historical service',
    assetTitle: '2013 Landini 5-100H',
    assetMeta: 'Year Model: 2013',
    maintenanceType: 'service',
    triggerType: 'date',
    completedAtIso: databaseTimestamp,
    completedUsage: 14056,
    completedBy: 'Gerald',
    completedNotes: 'Changed engine oil and filters.',
    updatedAtIso: databaseTimestamp,
  };
  const options = {
    title: 'Asset Maintenance Report',
    subtitle: 'atASSET asset register',
    generatedAt: '10 Aug 2026',
    ownerEmail: 'owner@example.com',
    ownerDetails: {
      businessName: 'Test Owner',
      contactDetails: '',
      businessEmail: 'owner@example.com',
      locationAddress: '',
    },
    logoUrl: '',
    reportScopeLabel: 'Total maintenance report',
    assetLabel: 'All selected assets',
    selectedAsset: null,
    summary: {
      totalCount: 1,
      openCount: 0,
      doneCount: 1,
      dueSoonCount: 0,
      dueCount: 0,
      overdueCount: 0,
    },
    records: [record],
    xlsxUrl: '/api/maintenance/report?format=xlsx',
  };

  const html = buildAssetMaintenanceReportHtml(options);
  const workbook = buildAssetMaintenanceWorkbook(options);

  assert.match(html, /Historical service/);
  assert.match(html, /2013 Landini 5-100H/);
  assert.match(html, /30 Jul 2026/);
  assert.match(html, /10:15/);
  const [headers, row] = workbook[0].rows.slice(-2);
  const field = label => row[headers.findIndex(cell => cell.value === label)].value;
  assert.equal(field('Asset'), record.assetTitle);
  assert.equal(field('Maintenance Item'), record.title);
  assert.equal(field('Completed By'), record.completedBy);
  assert.equal(field('Completion Notes'), record.completedNotes);
  // Excel has no timezone. Its serial value must display the same wall clock as the PDF.
  assert.equal(field('Completed On (SAST)').toISOString(), '2026-07-30T10:15:00.000Z');

  const late = { ...options, records: [{ ...record, completedAtIso: '2026-07-30T23:15:00Z' }] };
  assert.match(buildAssetMaintenanceReportHtml(late), /31 Jul 2026.*01:15/);
  const completedColumn = headers.findIndex(cell => cell.value === 'Completed On (SAST)');
  assert.equal(buildAssetMaintenanceWorkbook(late)[0].rows.at(-1)[completedColumn].value.toISOString(), '2026-07-31T01:15:00.000Z');
});
