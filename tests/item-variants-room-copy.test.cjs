const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
function load(path, mocks = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }
  }).outputText, { exports, require: name => mocks[name] ?? require(name), structuredClone });
  return exports;
}
const config = load('lib/config.ts');
const store = load('lib/store.ts', { './config': config });
const { expandItemVariants } = load('lib/item-variants.ts');
const item = { workItemId: 'ZENTAI_zentai_concent', roomKey: 'ZENTAI', roomLabel: '全体項目',
  title: 'コンセント・スイッチプレート', selectedOption: 'change', qty: 3, unit: '式', unitPrice: 500,
  lineSubtotal: 1500, concentSwitchTypes: ['square', 'round', 'advance'],
  concentSwitchType: 'square', concentSwitchQuantities: { square: 1, round: 1, advance: 1 } };
test('three selected variants produce separate quantities, prices and amounts without extra instances', () => {
  const rows = expandItemVariants([item]);
  assert.equal(rows.length, 3);
  assert.equal(rows.reduce((sum, row) => sum + row.qty, 0), 3);
  assert.equal(store.sumCost(rows), 1500);
  assert.equal(new Set(rows.map(row => row.instanceId)).size, 3);
  rows.forEach(row => { assert.equal(row.unitPrice, 500); assert.equal(row.lineSubtotal, 500); });
});
test('deselection excludes retained quantities and quantity changes recalculate amounts', () => {
  const rows = expandItemVariants([{ ...item, concentSwitchTypes: ['square', 'advance'],
    concentSwitchQuantities: { square: 2, round: 99, advance: 1 } }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].qty, 2);
  assert.equal(store.sumCost(rows), 1500);
  assert.equal(expandItemVariants([{ ...item, concentSwitchTypes: [] }]).length, 0);
});
test('saved state round-trips and legacy estimates retain their original rows and totals', () => {
  const restored = JSON.parse(JSON.stringify(item));
  assert.deepEqual(restored, item);
  assert.equal(store.sumCost(expandItemVariants([restored])), 1500);
  const legacy = { ...item }; delete legacy.concentSwitchTypes;
  assert.equal(expandItemVariants([legacy])[0], legacy);
  assert.equal(store.sumCost(expandItemVariants([legacy])), legacy.lineSubtotal);
});
for (const roomType of ['YOSHITSU', 'WASHITSU', 'TOILET', 'SENMEN', 'UB', 'LD', 'ROUKA', 'GENKAN', 'KAIDAN', 'WASHITSU_YOSHITSU']) {
  test(`room copy restores editable item identities and independent nested settings: ${roomType}`, () => {
    const source = config.getWorkItemsForRoom('SOURCE', roomType).map((def, index) => ({
      ...structuredClone(item), workItemId: def.id, baseWorkItemId: def.id, roomKey: 'SOURCE',
      instanceId: `source-${index}`, selectedOption: def.options[0]?.value ?? '',
      settings: { photos: ['image'], dimensions: { w: 100 } }
    }));
    assert.ok(source.length);
    const state = { ...store.newEstimateState(), generatedRooms: [{ roomKey: 'TARGET', roomType, label: 'コピー先' }], selectedWorkItems: source };
    const copied = store.copyRoomWorkItems(state, 'SOURCE', 'TARGET');
    const targets = copied.selectedWorkItems.filter(row => row.roomKey === 'TARGET');
    const definitions = config.getWorkItemsForRoom('TARGET', roomType);
    assert.equal(targets.length, source.length);
    targets.forEach((row, index) => {
      assert.ok(definitions.some(def => def.id === row.workItemId));
      assert.equal(row.baseWorkItemId, row.workItemId);
      assert.equal(row.selectedOption, source[index].selectedOption);
      assert.equal(row.qty, source[index].qty);
      assert.notEqual(row.instanceId, source[index].instanceId);
      assert.deepEqual(row.settings, source[index].settings);
      row.settings.dimensions.w = 200;
      row.settings.photos.push('new');
      row.concentSwitchQuantities.square = 9;
      assert.equal(source[index].settings.dimensions.w, 100);
      assert.equal(source[index].settings.photos.length, 1);
      assert.equal(source[index].concentSwitchQuantities.square, 1);
    });
  });
}
function nodes(node) {
  if (!node || typeof node !== 'object') return [];
  return [node, ...[node.props?.children].flat(Infinity).flatMap(nodes)];
}
test('photo cards toggle multiple types, save quantities, and restore the detail controls', () => {
  const React = require('react');
  let states = [], index = 0, effects = [], saved;
  const app = { state: { selectedWorkItems: [], editingWorkItem: structuredClone(item), generatedRooms: [{roomKey:'ZENTAI',roomType:'ZENTAI'}] },
    addWorkItem: value => { saved = value; }, setEditingWorkItem: () => {}, setStep: () => {} };
  const component = load('components/screens/WorkDetailScreen.tsx', {
    react: { ...React, useState: initial => {
      const i=index++; if (!(i in states)) states[i]=typeof initial==='function'?initial():initial;
      return [states[i], v => { states[i]=typeof v==='function'?v(states[i]):v; }];
    }, useMemo: fn=>fn(), useEffect: fn=>effects.push(fn) },
    '@/lib/WizardContext': {useApp:()=>app}, '@/lib/config':config,
    './TateguDetail':{}, './StorageDetail':{}, './StorageInsideSection':{}, './KitchenBodySection':{}, './ProductSelectionSection':{}
  });
  const render=()=>{index=0;effects=[];let tree=component.WorkDetailScreen();effects.forEach(fn=>fn());index=0;effects=[];return component.WorkDetailScreen();};
  const cards=tree=>nodes(tree).filter(n=>n.type==='button' && 'aria-pressed' in n.props);
  let tree=render();assert.equal(cards(tree).length,3);assert.ok(cards(tree).every(n=>n.props['aria-pressed']));
  cards(tree)[0].props.onClick();tree=render();assert.equal(cards(tree).filter(n=>n.props['aria-pressed']).length,2);
  cards(tree)[0].props.onClick();tree=render();assert.equal(cards(tree).filter(n=>n.props['aria-pressed']).length,3);
  const quantity=nodes(tree).find(n=>n.type==='input' && n.props.type==='number' && n.props.step==='1');
  quantity.props.onChange({target:{value:'2'}});tree=render();
  const buttons=nodes(tree).filter(n=>n.type==='button');
  const save=buttons.find(n=> typeof n.props.onClick==='function' && String(n.props.onClick).includes('addWorkItem'));
  assert.ok(save);save.props.onClick();assert.equal(saved.qty,4);assert.equal(saved.lineSubtotal,2000);
  app.state.editingWorkItem=JSON.parse(JSON.stringify(saved));states=[];tree=render();
  assert.equal(cards(tree).filter(n=>n.props['aria-pressed']).length,3);
  assert.equal(nodes(tree).find(n=>n.type==='input'&&n.props.step==='1').props.value,2);
});
