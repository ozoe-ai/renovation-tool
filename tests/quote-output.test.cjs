const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const load = require('./helpers/load-ts.cjs');
const output = load('lib/quote-output.ts');
const config = load('lib/config.ts');
const store = load('lib/store.ts');
const state = items => ({...store.newEstimateState(),activeProjectId:'output-check',assigneeIds:['test'],assigneeNames:{test:'検証'},
  generatedRooms:[{roomKey:'R1',roomType:'YOSHITSU',label:'洋室1'},{roomKey:'R2',roomType:'UB',label:'浴室2'}],selectedWorkItems:items});
function item(kind, extra = {}) {
  const ids = {door:'yoshitsu_tategu',ub:'ub_body',senmen:'senmen_body',kitchen:'kitchen_body',toilet:'toilet_body'};
  return {workItemId:`R1_${ids[kind]}`,baseWorkItemId:`R1_${ids[kind]}`,instanceId:`${kind}-1`,roomKey:'R1',roomLabel:'部屋1',title:'元の項目名',
    selectedOption:'change',selectedOptionLabel:'交換',qty:1,unit:'式',unitPrice:50000,lineSubtotal:50000,...extra};
}
const total = rows => rows.reduce((sum,row)=>sum+row.qty*row.unitPrice,0);
function route() {
  const exports = {}, sent = [];
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/api/export-quote/route.ts','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}
  }).outputText, {exports,process:{env:{}},AbortSignal,console:{info(){},error(){}},
    require: name => name==='@/lib/quote-output'?output:name==='next/server'?{NextResponse:{json:(body,init={})=>({body,status:init.status||200})}}:require(name),
    fetch: async (_url,options)=>{
      if(!options.body)return {ok:true,json:async()=>({protocolVersion:'quote-export-v2'})};
      const payload=JSON.parse(options.body);sent.push(payload);
      return {ok:true,json:async()=>({ok:true,protocolVersion:'quote-export-v2',requestId:payload.requestId,spreadsheetId:'output-check-file'})};
    }
  });
  return {sent,post:async items=>{const response=await exports.POST({json:async()=>state(items)});assert.equal(response.status,200);return sent.at(-1);}};
}

test('door specification labels, dimensions and yes/no selections are independently retained', () => {
  const door=item('door',{yoshitsuTateguSpec:'片開き',yoshitsuTateguDansa:'yes',yoshitsuTateguKagi:'no',
    yoshitsuTateguFloorMikiri:'yes',yoshitsuTateguFloorMikiriType:'43mmタイプ',
    yoshitsuKatabiraki_w:'650',yoshitsuKatabiraki_h:'2035',yoshitsuKatabiraki_mikomi:'90',
    yoshitsuKatabiraki_tsurimoto:'right',yoshitsuKatabiraki_todomatari:'arm',
    yoshitsuKatahiki_w:'9999',yoshitsuKatahiki_h:'9999'});
  const title=output.formatExchangeTitle(door);
  for(const text of ['建具交換（片開き）','入口段差：あり','鍵：無','床見切り：有（43mmタイプ）','W650','H2035（既成高さ）','枠見込み：90mm','吊元：右','戸当たり：アームストッパー'])assert.ok(title.includes(text),text);
  assert.doesNotMatch(title,/9999|yoshitsu|katabiraki|right|arm/);
  const noFloor=output.formatExchangeTitle({...door,yoshitsuTateguFloorMikiri:'no'});
  assert.match(noFloor,/床見切り：無/);assert.doesNotMatch(noFloor,/43mm/);
  const custom=output.formatExchangeTitle({...door,yoshitsuKatabiraki_w:'order',yoshitsuKatabiraki_w_custom:712.5,
    yoshitsuKatabiraki_h:'order',yoshitsuKatabiraki_h_custom:2150});
  assert.match(custom,/W712.5（オーダー）/);assert.match(custom,/H2150（オーダー）/);assert.doesNotMatch(custom,/既成高さ/);
});
for(const [spec,key] of Object.entries({'片開き':'Katabiraki','片引き':'Katahiki','2枚引き違い戸':'NimaiHikichigai','3枚引き違い戸':'SanmaiHikichigai','3枚片引き':'SanmaiKatahiki','2枚片引き':'NimaiKatahiki'})) {
  test(`active door type uses its own fields: ${spec}`,()=>{
    const row=item('door',{yoshitsuTateguSpec:spec,[`yoshitsu${key}_w`]:'800',[`yoshitsu${key}_h`]:'2035',
      [`yoshitsu${key}_hikite`]:'left',[`yoshitsu${key}_method`]:'yguruma'});
    const title=output.formatExchangeTitle(row);assert.match(title,/W800/);assert.match(title,/H2035/);
    assert.ok(title.startsWith(`建具交換（${spec}）`));
  });
}
test('outset and LDK doors use their own labels and do not leak the other door fields',()=>{
  const door=item('door',{workItemId:'LD_ld_tategu',baseWorkItemId:'LD_ld_tategu',ldkTateguSpec:'アウトセット片引き',
    ldkOutsetKatahikiKagi:'no',ldkOutsetKatahikiHikite:'right_hikite',ldkOutsetKatahikiRailWidth:'1638mm',ldkOutsetKatahikiCh:'2400',
    yoshitsuKatabiraki_w:'7777'});
  const title=output.formatExchangeTitle(door);
  for(const text of ['表示錠：無','引手：右引手','レール幅：1638mm','CH：2400'])assert.ok(title.includes(text));
  assert.doesNotMatch(title,/7777/);
});

test('all existing UB and washbasin product IDs render the unchanged catalog names, makers, sizes and specifications',()=>{
  const source=fs.readFileSync('components/screens/WorkDetailScreen.tsx','utf8');
  const catalog=source.match(/\{ id: "(?:ub|senmen)-[^\n]+/g);
  assert.ok(catalog.length>40);
  for(const line of catalog){
    const [,id,maker,name,size,spec]=line.match(/id: "([^"]+)".*maker: "([^"]+)".*name: "([^"]+)".*size: "([^"]+)".*spec: "([^"]+)"/);
    const family=id.startsWith('ub-')?'ub':'senmen';
    const actual=output.selectedProductLabel(item(family,{[family==='ub'?'ubSelectedProduct':'senmenSelectedProduct']:id}));
    for(const part of [maker,name,size,spec])assert.ok(actual.includes(part),`${id}: ${part}`);
  }
});
test('product and size changes show the new selection and suppress obsolete or unknown product IDs',()=>{
  const one=item('senmen',{senmenSelectedProduct:'senmen-lixil-w600-standard',senmenBodySize:'W600'});
  assert.match(output.formatExchangeTitle(one),/洗面化粧台交換（LIXIL オフト W600 一面鏡）/);
  const two={...one,senmenSelectedProduct:'senmen-toto-w750-standard',senmenBodySize:'W750'};
  assert.match(output.formatExchangeTitle(two),/TOTO サクア W750 三面鏡/);
  assert.doesNotMatch(output.formatExchangeTitle(two),/オフト|W600/);
  assert.doesNotMatch(output.formatExchangeTitle({...one,senmenBodySize:'W900'}),/オフト|W600/);
  assert.doesNotMatch(output.formatExchangeTitle({...one,senmenSelectedProduct:'internal-unknown-product'}),/internal-unknown/);
});
test('kitchen output uses the product name and labeled active specifications including explicit absence',()=>{
  const kitchen=item('kitchen',{kitchenSelectedMaker:'LIXIL',kitchenExisting:'交換',kitchenShape:'I型',kitchenWidth:'2550',kitchenDepth:'D650',
    kitchenHeating:'IH',kitchenWallCabinet:'無',kitchenWallCabinetHeight:'H700',kitchenDishwasherExisting:'無',kitchenDishwasherAfter:'有',kitchenEndPanel:'無'});
  const title=output.formatExchangeTitle(kitchen);
  for(const part of ['キッチン交換（LIXIL シエラS W2550 I型 標準仕様）','奥行：D650','加熱機器：IH','吊戸：無','既存食洗機：無','交換後食洗機：有','エンドパネル：無'])assert.ok(title.includes(part));
  assert.doesNotMatch(title,/H700/);
  assert.match(output.formatExchangeTitle({...kitchen,kitchenShape:'L型',kitchenLSize:'2100×1650'}),/2100×1650 L型/);
});
test('toilet output labels the selected drain branch and custom dimensions without inventing a model',()=>{
  const toilet=item('toilet',{toiletDrainage:'床排水',toiletFloorDrainMm:'手入力',toiletFloorDrainCustomMm:215.5,toiletWallDrainMm:'155'});
  const title=output.formatExchangeTitle(toilet);
  assert.match(title,/トイレ交換（TOTO）/);assert.match(title,/排水芯（背面壁から）：215.5mm/);assert.doesNotMatch(title,/155/);
});

for(const [kind,count] of [['door',2],['ub',5],['senmen',2],['kitchen',5],['toilet',2]]) {
  test(`${kind}: exchange, specification change, deselection and repeat export have no retained/generated duplicates`,()=>{
    const original=item(kind,{ubSelectedProduct:'ub-lixil-1216-standard',ubBodySize:'1216'});
    const input=state([original]),before=JSON.stringify(input);
    const first=output.buildQuoteOutputItems(input),again=output.buildQuoteOutputItems(input);
    assert.equal(first.length,count);assert.equal(JSON.stringify(first),JSON.stringify(again));assert.equal(JSON.stringify(input),before);
    assert.equal(total(first),50000); // No invented prices for unconfigured related work.
    const keep=output.buildQuoteOutputItems(state([{...original,selectedOption:'keep',kitchenExisting:'既存残し'}]));
    assert.equal(keep.length,1);assert.equal(keep[0].quoteGenerated,undefined);assert.doesNotMatch(keep[0].quoteTitle,/交換|1216/);
    const removed=output.buildQuoteOutputItems(state([]));assert.equal(removed.length,0);
    const multiple=output.buildQuoteOutputItems(state([original,{...original,instanceId:`${kind}-2`,roomKey:'R2',roomLabel:'部屋2'}]));
    assert.equal(multiple.length,count*2);assert.equal(new Set(multiple.map(i=>i.instanceId)).size,multiple.length);assert.equal(total(multiple),100000);
  });
}
test('UB product price is moved, not added, and preserves the user-entered price override',()=>{
  const ub=item('ub',{ubSelectedProduct:'ub-panasonic-1616-standard',ubBodySize:'1616',qty:2,unitPrice:712345,lineSubtotal:1424690});
  const rows=output.buildQuoteOutputItems(state([ub]));
  assert.equal(rows[0].quoteUnpriced,true);assert.equal(rows[0].unitPrice,0);
  assert.match(rows[1].quoteTitle,/商品代（Panasonic オフローラ 1616 標準仕様）/);
  assert.equal(rows[1].unitPrice,712345);assert.equal(rows[1].qty,2);assert.equal(total(rows),1424690);
  assert.ok(rows.slice(2).every(i=>i.quoteUnpriced));
});
test('existing manually registered related work is used once per exchange, with its price unchanged',()=>{
  const manual={...item('toilet'),workItemId:'custom-plumbing',baseWorkItemId:'custom-plumbing',instanceId:'manual',title:'給排水仕込み（トイレ交換に伴う）',unitPrice:9000,lineSubtotal:9000};
  const rows=output.buildQuoteOutputItems(state([item('toilet'),manual]));
  assert.equal(rows.length,2);assert.equal(rows[1].unitPrice,9000);assert.equal(total(rows),59000);
});
test('existing configured unit prices including zero are used; absent prices remain explicitly unpriced',()=>{
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/quote-output.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{
    exports,require:()=>({getWorkItemsForRoom:()=>[{title:'給排水仕込み、接続工事',defaultQty:1,defaultUnit:'式',defaultUnitPrice:12000},{title:'換気扇ダクト工事',defaultQty:1,defaultUnit:'式',defaultUnitPrice:0}]})
  });
  const rows=exports.buildQuoteOutputItems(state([item('ub')]));
  assert.equal(rows[2].unitPrice,12000);assert.equal(rows[2].quoteUnpriced,false);
  assert.equal(rows[3].unitPrice,0);assert.equal(rows[3].quoteUnpriced,false);assert.equal(rows[4].quoteUnpriced,true);
});
test('API output has labeled duplicate yes/no values, correct totals and content-based retry identity',async()=>{
  const api=route();
  const generic={...item('door'),workItemId:'custom',baseWorkItemId:'custom',title:'付帯工事',ldkTateguKagi:'no',ldkTateguFloorMikiri:'no',lightDiameter:75.5};
  const body=await api.post([generic]);
  assert.match(body.items[0].title,/鍵：無/);assert.match(body.items[0].title,/床見切り：無/);assert.match(body.items[0].title,/径：75.5/);
  const ub=item('ub',{ubSelectedProduct:'ub-lixil-1216-standard',ubBodySize:'1216'});
  const first=await api.post([ub]),same=await api.post([ub]);assert.equal(first.requestId,same.requestId);assert.equal(first.items.length,5);assert.equal(first.totalAmount,50000);
  const changed=await api.post([{...ub,ubSelectedProduct:'ub-panasonic-1616-standard',ubBodySize:'1616'}]);
  assert.notEqual(changed.requestId,first.requestId);assert.match(changed.items[0].title,/オフローラ 1616/);assert.doesNotMatch(changed.items[0].title,/リノビオ|1216/);
  const keep=await api.post([{...ub,selectedOption:'keep'}]);assert.equal(keep.items.length,1);
});

function gasSheet() {
  const cells=new Map(),resized=[];
  const key=(r,c)=>`${r}:${c}`;
  const sheet={getMaxRows:()=>1000,getColumnWidth:()=>500,setRowHeight(){},autoResizeRows:(r,n)=>resized.push([r,n]),
    getRange:(r,c=1,nr=1,nc=1)=>{
      if(typeof r==='string') {
        const match=r.match(/^([A-Z]+)(\d+)/);c=[...match[1]].reduce((n,s)=>n*26+s.charCodeAt(0)-64,0);r=Number(match[2]);
      }
      const range=new Proxy({}, {get:(_target,method)=>(...args)=>{
        if(method==='setValue'||method==='setFormula')cells.set(key(r,c),args[0]);
        if(method==='getValue')return cells.get(key(r,c))||'';
        if(method==='getValues')return Array.from({length:nr},(_,i)=>Array.from({length:nc},(_,j)=>cells.get(key(r+i,c+j))||''));
        if(method==='clearContent')for(let i=0;i<nr;i++)for(let j=0;j<nc;j++)cells.delete(key(r+i,c+j));
        return range;
      }});return range;
    }};
  const builder=new Proxy({}, {get:(_target,name)=>name==='build'?()=>({}):()=>builder});
  const context={SpreadsheetApp:{CopyPasteType:{PASTE_FORMAT:1},WrapStrategy:{OVERFLOW:1},BorderStyle:{SOLID:1},
    newDataValidation:()=>builder,newRichTextValue:()=>builder,newTextStyle:()=>builder}};
  vm.createContext(context);vm.runInContext(fs.readFileSync('outputs/Code.gs','utf8'),context);
  return {context,sheet,cells,resized};
}
test('actual GAS writer places separate rows, leaves unknown prices blank and keeps subtotal/tax/total formulas',async()=>{
  const api=route();
  const payload=await api.post([item('door',{yoshitsuTateguSpec:'片開き',yoshitsuKatabiraki_w:'650',yoshitsuKatabiraki_h:'2035',note:'備考'}),
    item('ub',{ubSelectedProduct:'ub-lixil-1216-standard',ubBodySize:'1216'}),item('senmen'),item('kitchen'),item('toilet')]);
  const {context,sheet,cells,resized}=gasSheet();
  context.writeToOriginalTemplate_(sheet,'宛名','様','検証',context.groupItemsByRoom_(payload.items),-1000,'全体メモ');
  const titles=[...cells].filter(([key])=>key.endsWith(':1')).map(([,text])=>text);
  for(const name of ['入口建具商品代','給排水仕込み、接続工事','換気扇ダクト工事','UB枠施工　※材工共','給排水工事（洗面化粧台、洗濯機置き場交換に伴う）','排気ダクト仕込み工事','ガス工事（仕込み、接続）','SK背面壁下地施工　※ベニヤ下地','給排水仕込み（トイレ交換に伴う）'])assert.ok(titles.includes(name),name);
  const unpricedRow=[...cells].find(([,v])=>v==='入口建具商品代')[0].split(':')[0];
  assert.equal(cells.has(`${unpricedRow}:4`),false);assert.equal(cells.get(`${unpricedRow}:5`),`=IF(D${unpricedRow}="","",B${unpricedRow}*D${unpricedRow})`);
  const subtotal=[...cells].find(([k,v])=>k.endsWith(':1')&&v==='小計')[0].split(':')[0];
  assert.match(cells.get(`${subtotal}:5`),/^=SUM\(E9:E\d+\)\+E\d+$/);
  const tax=[...cells].find(([k,v])=>k.endsWith(':1')&&v==='消費税')[0].split(':')[0];
  assert.equal(cells.get(`${tax}:5`),`=ROUND(E${subtotal}*0.1,0)`);
  assert.ok(titles.includes('全体メモ'));assert.ok(titles.includes('【備考】'));
  assert.equal(payload.totalAmount,250000);assert.equal(resized.length,payload.items.length);
});

function nodes(node) { return !node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(Infinity).flatMap(nodes)]; }
function nodeText(node) {return typeof node==='string'?node:!node||typeof node!=='object'?'':[node.props?.children].flat(Infinity).map(nodeText).join('');}
function controls(kind) {
  const React=require('react');let states=[],index=0,effects=[],saved;
  const initial=item(kind,{selectedOption:'keep',selectedOptionLabel:'既存残し',ubBodySize:'1216',senmenBodySize:'W600'});
  const roomType={door:'YOSHITSU',ub:'UB',senmen:'SENMEN',kitchen:'KITCHEN',toilet:'TOILET'}[kind];
  const app={state:{...state([]),generatedRooms:[{roomKey:'R1',roomType,label:'検証室'}],editingWorkItem:initial},
    addWorkItem:row=>{saved=row},setEditingWorkItem(){},setStep(){}};
  const stub=()=>null;
  const mocks={react:{...React,useState:initial=>{const i=index++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;
    return [states[i],v=>{states[i]=typeof v==='function'?v(states[i]):v}]},useMemo:fn=>fn(),useEffect:fn=>effects.push(fn)},
    '@/lib/WizardContext':{useApp:()=>app},'@/lib/config':config,
    './TateguDetail':{TateguDetail:stub,TateguAccessoryControls:stub},'./KitchenBodySection':{KitchenBodySection:stub},
    './ProductSelectionSection':{ProductSelectionSection:stub},'./StorageDetail':{StorageDetail:stub},'./StorageInsideSection':{StorageInsideSection:stub}};
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/screens/WorkDetailScreen.tsx','utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}
  }).outputText,{exports,require:name=>mocks[name]??require(name)});
  const render=()=>{index=0;effects=[];let tree=exports.WorkDetailScreen();effects.forEach(fn=>fn());index=0;effects=[];return exports.WorkDetailScreen();};
  const click=(tree,label)=>{const button=nodes(tree).find(n=>n.type==='button'&&nodeText(n)===label);assert.ok(button,label);button.props.onClick();};
  return {render,click,save:tree=>{click(tree,'保存');return saved},find:(tree,prop)=>nodes(tree).find(n=>prop in n.props),restore:row=>{app.state.editingWorkItem=row;states=[]}};
}
for(const kind of ['door','ub','senmen','kitchen','toilet'])test(`${kind}: real detail-screen handlers select, update, save and deselect exchange output`,()=>{
  const ui=controls(kind);let tree=ui.render();
  if(kind==='kitchen')ui.find(tree,'onUnitPriceChange').props.onChange({existing:'交換',selectedMaker:'LIXIL',shape:'I型',width:'2550'});
  else ui.click(tree,'交換');
  tree=ui.render();
  if(kind==='ub'||kind==='senmen') {
    const products=ui.find(tree,'candidates');assert.ok(products);products.props.onSelect(products.props.candidates.find(p=>p.maker==='LIXIL'));
  }
  if(kind==='door') {
    const spec=nodes(tree).find(n=>n.props.label==='片開き');assert.ok(spec);spec.props.onClick();tree=ui.render();
    const detail=ui.find(tree,'setKatabiraki_w');assert.ok(detail);
    detail.props.setKatabiraki_w('650');detail.props.setKatabiraki_h('2035');detail.props.setKatabiraki_tsurimoto('right');
  }
  if(kind==='toilet')ui.click(tree,'床排水');
  tree=ui.render();const saved=ui.save(tree);
  assert.equal(output.exchangeSelected(saved),true);
  const projection=output.buildQuoteOutputItems(state([saved]));assert.ok(projection.length>1);
  if(kind==='door')assert.match(projection[0].quoteTitle,/W650　H2035（既成高さ）/);
  if(kind==='ub')assert.match(projection[0].quoteTitle,/LIXIL リノビオV 1216/);
  if(kind==='senmen')assert.match(projection[0].quoteTitle,/LIXIL オフト W600 一面鏡/);
  if(kind==='kitchen')assert.match(projection[0].quoteTitle,/LIXIL シエラS W2550/);
  if(kind==='toilet')assert.match(projection[0].quoteTitle,/排水：床排水/);
  assert.equal(total(projection),saved.qty*saved.unitPrice);
  ui.restore(saved);tree=ui.render();
  if(kind==='kitchen')ui.find(tree,'onUnitPriceChange').props.onChange({existing:'既存残し'});
  else ui.click(tree,'既存残し');
  tree=ui.render();const keep=ui.save(tree);
  assert.equal(output.exchangeSelected(keep),false);assert.equal(output.buildQuoteOutputItems(state([keep])).length,1);
});
