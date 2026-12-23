const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(file, mocks = {}, globals = {}) {
  mocks = { '@/lib/quote-output': require('./helpers/load-ts.cjs')('lib/quote-output.ts'), ...mocks };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }
  }).outputText, { exports, require: name => mocks[name] ?? require(name), structuredClone, ...globals });
  return exports;
}
const config = load('lib/config.ts');
const store = load('lib/store.ts', { './config': config });
const rooms = [1, 2].map(i => ({ roomKey: `YOSHITSU_${i}`, roomType: 'YOSHITSU', label: `洋室${i}` }));
function item(definition, i = 0) {
  return { workItemId: definition.id, baseWorkItemId: definition.id, instanceId: `source-${definition.id}-${i}`,
    instanceNumber: i + 1, roomKey: rooms[0].roomKey, roomLabel: rooms[0].label, title: definition.title,
    selectedOption: definition.id.endsWith('madowaku') ? 'sheet' : definition.options[0]?.value ?? '',
    selectedOptionLabel: definition.id.endsWith('madowaku') ? 'シート' : definition.options[0]?.label ?? '',
    qty: 1, unit: '式', unitPrice: 5000, lineSubtotal: 5000, note: '備考\n2行目',
    selections: [{label: '仕様', value: '保存仕様'}], nested: { photos: ['photo'], sizes: [100, 200] }
  };
}
const definitions = config.getWorkItemsForRoom(rooms[0].roomKey, 'YOSHITSU');
const frame = definitions.find(d => d.title === '窓枠');
const state = items => ({ ...store.newEstimateState(), generatedRooms: rooms, selectedWorkItems: items, selectedRoomKey: rooms[1].roomKey });

test('window frame concrete ID wins over a stale base ID during copy and reload', () => {
  const source = { ...item(frame), baseWorkItemId: definitions[0].id };
  const copied = store.copyRoomWorkItems(state([source]), rooms[0].roomKey, rooms[1].roomKey);
  const target = copied.selectedWorkItems[1];
  assert.equal(target.workItemId, 'YOSHITSU_2_yoshitsu_madowaku');
  assert.equal(target.baseWorkItemId, target.workItemId);
  assert.equal(target.selectedOption, 'sheet');
  const normalized = store.normalizeRoomWorkItemIds(copied);
  assert.equal(normalized.selectedWorkItems[0].baseWorkItemId, frame.id);
  assert.equal(store.sumCost(normalized.selectedWorkItems), 10000);
});

test('all room item types and multiple instances repair retained source IDs without adding or merging rows', () => {
  const source = definitions.flatMap(def => [item(def), item(def, 1)]);
  const broken = source.map(row => ({ ...structuredClone(row), roomKey: rooms[1].roomKey, roomLabel: rooms[1].label,
    instanceId: `${row.instanceId}-old-copy` }));
  const before = state([...source, ...broken]);
  const restored = store.normalizeRoomWorkItemIds(JSON.parse(JSON.stringify(before)));
  assert.equal(restored.selectedWorkItems.length, before.selectedWorkItems.length);
  assert.equal(store.sumCost(restored.selectedWorkItems), store.sumCost(before.selectedWorkItems));
  const targets = restored.selectedWorkItems.filter(i => i.roomKey === rooms[1].roomKey);
  for (const definition of config.getWorkItemsForRoom(rooms[1].roomKey, 'YOSHITSU')) {
    const rows = targets.filter(i => i.baseWorkItemId === definition.id);
    assert.equal(rows.length, 2, definition.title);
    rows.forEach(row => { assert.equal(row.workItemId, definition.id); assert.equal(row.note, '備考\n2行目'); });
  }
  targets[0].nested.photos.push('target-photo');
  assert.equal(restored.selectedWorkItems[0].nested.photos.length, 1);
  assert.equal(store.normalizeRoomWorkItemIds(restored), restored);
  const copiedAgain = store.copyRoomWorkItems(restored, rooms[0].roomKey, rooms[1].roomKey);
  assert.equal(copiedAgain.selectedWorkItems.length, before.selectedWorkItems.length);
  assert.equal(store.sumCost(copiedAgain.selectedWorkItems), store.sumCost(before.selectedWorkItems));
  const saved = store.projectSnapshot(copiedAgain);
  const reload = store.normalizeRoomWorkItemIds(JSON.parse(JSON.stringify(saved)));
  assert.equal(JSON.stringify(reload.selectedWorkItems), JSON.stringify(copiedAgain.selectedWorkItems));
});

function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  return [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
}
function text(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  return [node.props?.children].flat(Infinity).map(text).join('');
}
test('previously copied source IDs render window frame ① with quantity, price, selected count, and editable controls', () => {
  let current = state([item(frame), { ...item(frame), roomKey: rooms[1].roomKey, roomLabel: rooms[1].label, instanceId: 'old-target' }]);
  let editing;
  const app = { get state() { return current; }, getItemsForRoom: key => current.selectedWorkItems.filter(i => i.roomKey === key),
    setEditingWorkItem: row => { editing = row; }, setStep: () => {},
    updateWorkItem: row => { current = store.updateWorkItem(current, row); },
    addWorkItem: row => { current = store.addWorkItem(current, row); },
    removeWorkItem: id => { current = store.removeWorkItem(current, id); }
  };
  const screen = load('components/screens/RoomWorkScreen.tsx', { '@/lib/config': config,
    '@/lib/WizardContext': { useApp: () => app }, '@/lib/item-display': load('lib/item-display.ts') });
  const rows = () => nodes(screen.RoomWorkScreen()).filter(n => n.type === 'div' && n.props.className?.includes('cursor-pointer'));
  let row = rows().find(n => text(n).includes('窓枠①'));
  assert.ok(row); assert.ok(row.props.className.includes('bg-[#DCEEFF]'));
  for (const expected of ['シート', '数量1', '単位 式', '単価 ¥5,000', '/ ¥5,000']) assert.ok(text(row).includes(expected), expected);
  assert.equal(nodes(row).find(n => n.type === 'span' && n.props.className?.includes('w-6')).props.children, 1);
  row.props.onClick(); assert.equal(editing.workItemId, 'YOSHITSU_2_yoshitsu_madowaku');
  assert.equal(editing.baseWorkItemId, editing.workItemId); assert.equal(editing.selectedOption, 'sheet');
  current = store.addWorkItem(current, { ...editing, qty: 2, lineSubtotal: 10000 });
  assert.equal(current.selectedWorkItems[0].qty, 1); assert.equal(current.selectedWorkItems.length, 2);
  const plus = nodes(row).find(n => n.props['aria-label'] === '追加'); plus.props.onClick({ stopPropagation() {} });
  assert.equal(rows().filter(n => text(n).includes('窓枠')).length, 2);
  row = rows().find(n => text(n).includes('窓枠①'));
  nodes(row).find(n => n.props['aria-label'] === '削除').props.onClick({ stopPropagation() {} });
  assert.equal(current.selectedWorkItems.filter(i => i.roomKey === rooms[1].roomKey).length, 1);
  assert.equal(current.selectedWorkItems[0].qty, 1);
});

test('copied multiple instances reach the existing quote output payload and GAS room groups exactly once', async () => {
  const input = { ...state(definitions.flatMap(d => [item(d), item(d, 1)])),
    activeProjectId: 'copy-check-only', assigneeIds: ['check'], assigneeNames: {check: '検証'} };
  const copied = store.copyRoomWorkItems(input, rooms[0].roomKey, rooms[1].roomKey);
  let sent;
  const route = load('app/api/export-quote/route.ts', {
    'next/server': {NextResponse: {json: (body, init = {}) => ({body, status: init.status || 200})}},
    '@/lib/item-variants': load('lib/item-variants.ts')
  }, {process: {env: {}}, AbortSignal, console: {info() {}, error() {}}, fetch: async (_url, options) => {
    if (!options.body) return {ok: true, json: async () => ({protocolVersion: 'quote-export-v2'})};
    sent = JSON.parse(options.body);
    return {ok: true, json: async () => ({ok: true, protocolVersion: 'quote-export-v2', requestId: sent.requestId, spreadsheetId: 'copy-check-file'})};
  }});
  const result = await route.POST({json: async () => copied});
  assert.equal(result.status, 200);
  assert.equal(sent.items.length, 68);
  assert.equal(sent.totalAmount, 2202500);
  const gas = {}; vm.createContext(gas); vm.runInContext(fs.readFileSync('outputs/Code.gs', 'utf8'), gas);
  const groups = gas.groupItemsByRoom_(sent.items.filter(item => !item.quoteFixed));
  assert.equal(groups.length, 2);
  groups.forEach(group => {
    assert.equal(group.items.length, 20);
    const frames = group.items.filter(i => i.itemName === '窓枠');
    assert.equal(frames.length, 2);
    frames.forEach(i => { assert.match(gas.itemName_(i), /シート/); assert.match(gas.itemName_(i), /備考/); });
    assert.equal(group.items.reduce((sum, i) => sum + i.qty * i.unitPrice, 0), 100000);
  });
});
