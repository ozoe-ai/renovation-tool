const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(path, mocks = {}, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX }
  }).outputText, { exports, require: name => mocks[name] ?? require(name), structuredClone, ...globals });
  return exports;
}
const config = load('lib/config.ts');
function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  return [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
}
const storage = new Map();
const store = load('lib/store.ts', { './config': config }, { window: {}, localStorage: {
  setItem: (key, value) => storage.set(key, value), getItem: key => storage.get(key)
} });
test('room copy maps different room masters, replaces targets, persists all nested inputs independently', () => {
  const source = config.getWorkItemsForRoom('YOSHITSU_1', 'YOSHITSU').filter(d => ['床', '巾木'].includes(d.title)).map((d, i) => ({
    workItemId: d.id, baseWorkItemId: d.id, roomKey: 'YOSHITSU_1', roomLabel: '洋室1', title: d.title,
    selectedOption: d.options[0].value, qty: i ? 12 : 10, unit: i ? 'm' : '㎡', unitPrice: i ? 800 : 4000,
    lineSubtotal: i ? 9600 : 40000, note: '個別備考', settings: { options: ['木巾木'], dimensions: { width: 100 } }
  }));
  assert.equal(source.length, 2);
  let state = { ...store.newEstimateState(), memo: '全体メモ', generatedRooms: [
    { roomKey: 'YOSHITSU_1', roomType: 'YOSHITSU', label: '洋室1' },
    { roomKey: 'LD', roomType: 'LD', label: 'LDK' }
  ], selectedWorkItems: source };
  state = store.copyRoomWorkItems(state, 'YOSHITSU_1', 'LD');
  state = store.copyRoomWorkItems(state, 'YOSHITSU_1', 'LD');
  assert.equal(state.selectedWorkItems.length, 4);
  assert.equal(store.sumCost(state.selectedWorkItems), 99200);
  assert.equal(store.sumSellTax(state.selectedWorkItems, 1), 109120);
  store.save(state);
  const restored = store.load();
  const definitions = config.getWorkItemsForRoom('LD', 'LD');
  const targets = restored.selectedWorkItems.filter(i => i.roomKey === 'LD');
  targets.forEach(i => { assert.ok(definitions.some(d => d.id === i.workItemId)); assert.equal(i.baseWorkItemId, i.workItemId); });
  assert.equal(targets[0].qty, 10);
  assert.equal(targets[0].unitPrice, 4000);
  assert.equal(targets[0].note, '個別備考');
  targets[0].settings.dimensions.width = 999;
  assert.equal(restored.selectedWorkItems[0].settings.dimensions.width, 100);
  assert.equal(source[0].settings.dimensions.width, 100);
  const project = store.makeProjectRecord(restored, 'draft');
  assert.equal(project.state.selectedWorkItems.length, 4);
  assert.equal(project.state.memo, '全体メモ');
});
function sheetMock() {
  const cells = new Map(), heights = new Map();
  const sheet = { getMaxRows: () => 1000, getColumnWidth: () => 160,
    setRowHeight: (row, height) => heights.set(row, height),
    getRange: (row, col = 1) => {
      const key = `${row}:${col}`;
      const range = new Proxy({}, { get: (_, method) => (...args) => {
        if (method === 'setValue' || method === 'setFormula') cells.set(key, args[0]);
        if (method === 'getValues') return [[]];
        return range;
      } });
      return range;
    }
  };
  return { sheet, cells, heights };
}
test('GAS memo handles long lines, blank lines and empty input without changing standard remarks or sum range', () => {
  const gas = { SpreadsheetApp: { CopyPasteType: { PASTE_FORMAT: 1 }, WrapStrategy: { OVERFLOW: 1 } } };
  vm.createContext(gas); vm.runInContext(fs.readFileSync('outputs/Code.gs', 'utf8'), gas);
  const { sheet, cells, heights } = sheetMock();
  assert.equal(gas.writeGlobalMemo_(sheet, 15, ''), 15);
  assert.equal(gas.writeGlobalMemo_(sheet, 15, ' \n '), 15);
  const memo = '一行目\r\n\r\n' + '長文'.repeat(100);
  const end = gas.writeGlobalMemo_(sheet, 15, memo);
  assert.ok(end > 17);
  assert.equal(cells.get('15:1'), '一行目'); assert.equal(cells.get('16:1'), '');
  assert.equal(Array.from({length: end - 17}, (_, i) => cells.get(`${17+i}:1`)).join(''), '長文'.repeat(100));
  assert.equal(heights.size, end - 15);
  const total = gas.writeRemarksAndTotals_(sheet, end, 9, 11, -1000);
  assert.equal(cells.get(`${end}:1`), '【備考】');
  assert.match(cells.get(`${end+1}:1`), /見積に記載のない内容/);
  assert.match(cells.get(`${end+5}:1`), /1か月間/);
  assert.equal(cells.get(`${end+8}:5`), `=SUM(E9:E11)+E${end+7}`);
  assert.equal(cells.get(`${end+9}:5`), `=ROUND(E${end+8}*0.1,0)`);
  assert.equal(cells.get(`${total}:5`), `=E${end+8}+E${end+9}`);
  assert.equal(cells.get('B6:1'), `=E${total}`);
});

test('copied room renders selected rows and opens copied inputs; deselection restores hover styling', () => {
  const definition = config.getWorkItemsForRoom('YOSHITSU_1', 'YOSHITSU').find(d => d.title === '床');
  const item = { workItemId: definition.id, baseWorkItemId: definition.id, roomKey: 'YOSHITSU_1',
    roomLabel: '洋室1', title: '床', selectedOption: 'flooring', qty: 10, unit: '㎡', unitPrice: 4000, lineSubtotal: 40000 };
  let state = { ...store.newEstimateState(), generatedRooms: [
    { roomKey: 'YOSHITSU_1', roomType: 'YOSHITSU', label: '洋室1' },
    { roomKey: 'YOSHITSU_2', roomType: 'YOSHITSU', label: '洋室2' }
  ], selectedRoomKey: 'YOSHITSU_2', selectedWorkItems: [item] };
  state = store.copyRoomWorkItems(state, 'YOSHITSU_1', 'YOSHITSU_2');
  const app = { get state() { return state; }, getItemsForRoom: key => state.selectedWorkItems.filter(i => i.roomKey === key),
    selectRoom: key => { state = { ...state, selectedRoomKey: key }; }, setStep: () => {},
    setEditingWorkItem: value => { state = { ...state, editingWorkItem: value }; },
    removeWorkItem: id => { state = store.removeWorkItem(state, id); }, updateWorkItem: () => {}, addWorkItem: () => {} };
  const display = load('lib/item-display.ts');
  const screen = load('components/screens/RoomWorkScreen.tsx', {
    '@/lib/WizardContext': { useApp: () => app }, '@/lib/config': config, '@/lib/item-display': display
  });
  let tree = screen.RoomWorkScreen();
  const row = nodes(tree).find(n => n.type === 'div' && n.props.className?.includes('bg-[#DCEEFF]'));
  assert.ok(row); row.props.onClick();
  assert.equal(state.editingWorkItem.qty, 10); assert.equal(state.editingWorkItem.unitPrice, 4000);
  const remove = nodes(row).find(n => n.props['aria-label'] === '削除');
  remove.props.onClick({ stopPropagation() {} });
  tree = screen.RoomWorkScreen();
  assert.ok(!nodes(tree).some(n => n.type === 'div' && n.props.className?.includes('bg-[#DCEEFF]')));
  assert.ok(nodes(tree).some(n => n.props.className?.includes('hover:bg-[#EAF4FC]')));
  const roomButton = nodes(tree).find(n => n.type === 'button' && n.props.className?.includes('bg-[#DCEEFF]'));
  assert.ok(roomButton);
});
