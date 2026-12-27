import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

const globals = read('../app/globals.css');
const assetRegisterStyles = read('../app/asset-register/page.module.css');
const costClient = read('../app/my-invoices/my-invoices-client.tsx');
const maintenanceClient = read('../app/maintenance/maintenance-client.tsx');
const maintenancePicker = read('../app/maintenance/MaintenanceAssetPicker.tsx');
const transfersClient = read('../app/account/asset-transfers/asset-transfers-client.tsx');
const maintenanceStyles = read('../app/maintenance/page.module.css');
const fuelClient = read('../app/fuel/fuel-client.tsx');
const documentsClient = read('../app/documents/documents-client.tsx');
const umbrellaModal = read('../components/asset-register/AssetGroupManagerModal.tsx');
const dealerShareSelection = read('../components/DealerAssetShareSelection.tsx');
const assetRegistersClient = read('../app/asset-registers/asset-registers-client.tsx');
const adminClient = read('../app/admin/admin-client.tsx');
const appAccessClient = read('../app/account/app-access-management-client.tsx');
const header = read('../components/AppHeader.tsx');

test('shared asset-choice typography matches the Export Asset Register contract', () => {
  assert.match(
    globals,
    /\[data-asset-choice-header='true'\] h2,\s*\[data-asset-choice-header='true'\] h3\s*\{[\s\S]*?font-family:\s*var\(--font-heading, 'Montserrat'\), var\(--font-body, 'Inter'\), sans-serif !important;[\s\S]*?font-size:\s*clamp\(2rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 3\), 2\.75rem\) !important;[\s\S]*?font-weight:\s*900 !important;[\s\S]*?line-height:\s*1\.02 !important;[\s\S]*?letter-spacing:\s*-0\.065em !important;/,
  );
  assert.match(
    assetRegisterStyles,
    /\.assetFilterModalHeader h3,\s*\.exportModalHeader h3\s*\{[\s\S]*?font-size:\s*clamp\(2rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 3\), 2\.75rem\) !important;[\s\S]*?font-weight:\s*900 !important;[\s\S]*?line-height:\s*1\.02 !important;[\s\S]*?letter-spacing:\s*-0\.065em !important;/,
  );
  assert.match(globals, /\[data-asset-choice-copy='true'\] > strong\s*\{[\s\S]*?font-size:\s*clamp\(1rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 1\.08\), 1\.12rem\) !important;[\s\S]*?font-weight:\s*900 !important;[\s\S]*?line-height:\s*1\.2 !important;/);
  assert.match(globals, /\[data-asset-choice-meta='true'\]\s*\{[\s\S]*?font-size:\s*0\.93rem !important;[\s\S]*?font-weight:\s*660 !important;[\s\S]*?line-height:\s*1\.35 !important;/);
  assert.match(globals, /\[data-asset-choice-secondary='true'\]\s*\{[\s\S]*?font-size:\s*0\.86rem !important;[\s\S]*?font-weight:\s*660 !important;/);
  assert.match(globals, /\[data-asset-choice-value='true'\] > strong\s*\{[\s\S]*?font-size:\s*1rem !important;[\s\S]*?font-weight:\s*880 !important;/);
  assert.match(globals, /\[data-asset-choice-value='true'\] > small\s*\{[\s\S]*?font-size:\s*0\.8rem !important;[\s\S]*?font-weight:\s*780 !important;/);
});

test('asset-choice search, rows, selection and mobile behavior share one contract', () => {
  assert.match(globals, /\[data-asset-choice-toolbar='true'\] input\[type='search'\],\s*\[data-asset-choice-toolbar='true'\] input:not\(\[type\]\)\s*\{[\s\S]*?min-height:\s*3\.2rem !important;[\s\S]*?font-size:\s*1rem !important;[\s\S]*?font-weight:\s*760 !important;/);
  assert.match(globals, /\[data-asset-choice-toolbar='true'\] input::placeholder\s*\{[\s\S]*?font-weight:\s*820 !important;/);
  assert.match(globals, /\[data-asset-choice-row='true'\]\s*\{[\s\S]*?gap:\s*0\.9rem !important;[\s\S]*?padding:\s*0\.95rem 1rem !important;[\s\S]*?border-radius:\s*1\.1rem !important;/);
  assert.match(globals, /\[data-asset-choice-row='true'\]\[data-asset-choice-selected='true'\]\s*\{/);
  assert.match(globals, /@media \(max-width: 900px\)[\s\S]*?\[data-asset-choice-header='true'\] h2,[\s\S]*?font-size:\s*1\.62rem !important;/);
});

test('Cost Tracking System renames only the workspace title', () => {
  assert.match(costClient, /<h1>COST TRACKING SYSTEM<\/h1>/);
  assert.doesNotMatch(costClient, /<h1>COST LEDGER<\/h1>/);
  assert.match(header, /href:\s*'\/my-invoices',\s*label:\s*'Cost Ledger'/);
  assert.match(costClient, /aria-label="Cost Ledger actions"/);
});

test('primary operational asset pickers opt into the shared design', () => {
  for (const source of [costClient, maintenancePicker, fuelClient]) {
    assert.match(source, /data-asset-choice-surface/);
    assert.match(source, /data-asset-choice-modal/);
    assert.match(source, /data-asset-choice-header/);
    assert.match(source, /data-asset-choice-toolbar/);
    assert.match(source, /data-asset-choice-list/);
    assert.match(source, /data-asset-choice-row/);
    assert.match(source, /data-asset-choice-copy/);
    assert.match(source, /data-asset-choice-value/);
    if (source !== maintenancePicker) assert.match(source, /data-asset-choice-footer/);
    else {
      assert.doesNotMatch(source, /data-asset-choice-footer|type="checkbox"|type="radio"/);
      assert.match(source, /onClick=\{\(\) => selectAsset\(asset\)\}/);
      assert.match(source, /<AssetChooseIcon/);
      for (const client of [maintenanceClient, transfersClient]) assert.match(client, /<MaintenanceAssetPicker/);
    }
  }
});

test('Maintenance asset search uses the Cost Tracking single-input toolbar', () => {
  const toolbarMarker = '<div className={styles.pickerToolbar} data-asset-choice-toolbar="true">';
  const savedPicker = read('../components/SavedAssetPicker.tsx');
  const costToolbarStart = savedPicker.indexOf('<div data-asset-choice-toolbar="true">');
  const costToolbarEnd = savedPicker.indexOf('</div>', costToolbarStart);
  const firstToolbarStart = maintenancePicker.indexOf(toolbarMarker);
  const firstToolbarEnd = maintenancePicker.indexOf('</div>', firstToolbarStart);

  assert.match(costClient, /<SavedAssetPicker[\s\S]*?titleId="cost-asset-picker-title"[\s\S]*?searchLabel=\{businessPickerOpen \? 'Search businesses' : 'Search assets'\}[\s\S]*?search=\{pickerSearch\}[\s\S]*?onSearch=\{setPickerSearch\}/);
  assert.notEqual(costToolbarStart, -1);
  assert.notEqual(firstToolbarStart, -1);
  assert.match(maintenanceClient, /<ReportDownloadFlow/);

  const costToolbar = savedPicker.slice(costToolbarStart, costToolbarEnd);
  const primaryMaintenanceToolbar = maintenancePicker.slice(firstToolbarStart, firstToolbarEnd);
  assert.match(costToolbar, /value=\{search\}[\s\S]*?onSearch\(event.target.value\)[\s\S]*?placeholder=\{searchLabel \+ '\.\.\.'\}/);
  assert.match(costToolbar, /<button type="button" onClick=\{\(\) => onSearch\(''\)\}>Clear<\/button>/);
  assert.match(primaryMaintenanceToolbar, /<input[\s\S]*?placeholder=[^>]*Search assets\.\.\./);
  assert.match(primaryMaintenanceToolbar, /className=\{styles\.secondaryButton\}/);
  for (const toolbar of [costToolbar, primaryMaintenanceToolbar]) {
    assert.equal(toolbar.match(/<input/g)?.length, 1);
    assert.doesNotMatch(toolbar, /type="search"|disabled=|pickerSearchField|<SearchIcon|pickerClearButton/);
  }

  const reportPicker = read('../components/ReportDownloadFlow.tsx');
  assert.match(primaryMaintenanceToolbar, /value=\{pickerSearch\}[\s\S]*?setPickerSearch\(event\.target\.value\)[\s\S]*?setPickerSearch\(''\)/);
  assert.match(reportPicker, /data-asset-choice-toolbar/);
  assert.match(reportPicker, /setSearch\(event.target.value\)/);
  assert.match(maintenanceStyles, /\.assetModal \.pickerToolbar\s*\{[\s\S]*?padding:\s*0 clamp\(1\.25rem, calc\(var\(--website-design-vw(?:, 1vw)?\) \* 2\.4\), 2rem\) 1rem;/);
  assert.match(maintenanceStyles, /\.maintenanceExportBody \.pickerToolbar\s*\{\s*padding:\s*0 0 1rem;/);
});

test('nested document and umbrella asset selectors share row typography without replacing their parent modal', () => {
  for (const source of [documentsClient, umbrellaModal]) {
    assert.match(source, /data-asset-choice-surface="true"/);
    assert.match(source, /data-asset-choice-toolbar="true"/);
    assert.match(source, /data-asset-choice-list="true"/);
    assert.match(source, /data-asset-choice-row="true"/);
    assert.match(source, /data-asset-choice-selected=/);
    assert.match(source, /data-asset-choice-copy="true"/);
    assert.match(source, /data-asset-choice-meta="true"|<AssetPickerDetail>/);
  }
});

test('sharing, QR-label and app-access asset selectors use the shared design contract', () => {
  assert.match(appAccessClient, /<OwnerAccessPicker standardAssets=/);
  const ownerAccessPicker = read('../app/account/owner-access-picker.tsx');
  for (const source of [dealerShareSelection, assetRegistersClient, adminClient, ownerAccessPicker]) {
    assert.match(source, /data-asset-choice-surface="true"/);
    assert.match(source, /data-asset-choice-list="true"/);
    assert.match(source, /data-asset-choice-row="true"/);
    assert.match(source, /data-asset-choice-selected=/);
    assert.match(source, /data-asset-choice-copy="true"/);
    assert.match(source, /data-asset-choice-meta="true"|<AssetPickerDetail>/);
  }

  for (const dedicatedModal of [assetRegistersClient, adminClient]) {
    assert.match(dedicatedModal, /data-asset-choice-modal="true"/);
    assert.match(dedicatedModal, /data-asset-choice-header="true"/);
    assert.match(dedicatedModal, /data-asset-choice-toolbar="true"/);
    assert.match(dedicatedModal, /data-asset-choice-footer="true"/);
  }
});

