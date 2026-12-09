// Isolated browser check using the application's actual screen components and store.
// Authentication/network are replaced by a local context; no company records are written.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const cacheDir = path.join(root, 'node_modules', '.cache');
fs.mkdirSync(cacheDir, {recursive: true});
const dir = fs.mkdtempSync(path.join(cacheDir, 'room-copy-check-'));
const webpack = require('next/dist/compiled/webpack/webpack').webpack;
fs.writeFileSync(path.join(dir, 'loader.cjs'), `const ts = require(${JSON.stringify(require.resolve('typescript'))});
module.exports = function(source) { return ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText; };`);
fs.writeFileSync(path.join(dir, 'context.tsx'), `import React, {createContext, useContext, useState, useEffect} from 'react';
import * as store from '@/lib/store';
import {getWorkItemsForRoom} from '@/lib/config';
import {writeSharedCache, readSharedCache} from '@/lib/shared-project-cache';
const Context = createContext(null);
export const useApp = () => useContext(Context);
const rooms = [1,2].map(i=>({roomKey:'YOSHITSU_'+i,roomType:'YOSHITSU',label:'洋室'+i}));
function initial() {
  const cached = readSharedCache('isolated-copy-check').draft;
  if(cached) return store.normalizeRoomWorkItemIds(cached);
  const all = new URLSearchParams(location.search).has('all');
  const defs = getWorkItemsForRoom('YOSHITSU_1','YOSHITSU').filter(d=>all || d.title==='窓枠');
  const items = defs.flatMap(d=>Array.from({length:all?2:1},(_,i)=>({workItemId:d.id,baseWorkItemId:d.id,
    instanceId:d.id+'-'+i,instanceNumber:i+1,roomKey:'YOSHITSU_1',roomLabel:'洋室1',title:d.title,
    selectedOption:d.title==='窓枠'?'sheet':d.options[0]?.value??'',selectedOptionLabel:d.title==='窓枠'?'シート':d.options[0]?.label??'',
    qty:1,unit:'式',unitPrice:5000,lineSubtotal:5000,note:'コピー確認備考'})));
  return {...store.newEstimateState(),generatedRooms:rooms,selectedRoomKey:'YOSHITSU_1',currentStep:3,selectedWorkItems:items};
}
export function Provider({children}) {
  const [state,setState] = useState(initial);
  const [saved,setSaved] = useState(false);
  const api = {state, selectRoom:key=>setState(s=>({...s,selectedRoomKey:key})),setStep:step=>setState(s=>({...s,currentStep:step})),
    setEditingWorkItem:item=>setState(s=>({...s,editingWorkItem:item})),
    getItemsForRoom:key=>state.selectedWorkItems.filter(i=>i.roomKey===key),
    addWorkItem:item=>setState(s=>store.addWorkItem(s,item)),removeWorkItem:id=>setState(s=>store.removeWorkItem(s,id)),
    updateWorkItem:item=>setState(s=>store.updateWorkItem(s,item)),
    copyRoomWorkItems:(a,b)=>setState(s=>store.copyRoomWorkItems(s,a,b)),
    setActiveBottomTab:tab=>setState(s=>({...s,activeBottomTab:s.activeBottomTab===tab?null:tab})),
    getSumCost:()=>store.sumCost(state.selectedWorkItems),getSumSell:()=>null,getSumSellTax:()=>null};
  useEffect(()=>{window.copyCheckState=state},[state]);
  return <Context.Provider value={api}><div style={{padding:8,borderBottom:'1px solid #ddd'}}>隔離テスト：実際の画面・コピー処理を使用（会社データへの接続なし）
    <button style={{marginLeft:16}} onClick={()=>{const snapshot=store.projectSnapshot(state);writeSharedCache('isolated-copy-check',{projects:[],staff:[],pending:{},draft:snapshot});setSaved(true)}}>検証用下書き保存</button>{saved?' 保存済み':''}</div>{children}</Context.Provider>
}
`);
fs.writeFileSync(path.join(dir, 'entry.tsx'), `import React from 'react';
import {createRoot} from 'react-dom/client';
import {Provider,useApp} from './context';
import {RoomWorkScreen} from '@/components/screens/RoomWorkScreen';
import {WorkDetailScreen} from '@/components/screens/WorkDetailScreen';
import {BottomTabs} from '@/components/BottomTabs';
function App(){const {state}=useApp();return <>{state.currentStep===4?<WorkDetailScreen/>:<RoomWorkScreen/>}<BottomTabs/></>}
createRoot(document.getElementById('root')).render(<Provider><App/></Provider>);`);
const compiler = webpack({ mode:'development', context:root, target:'web', entry:path.join(dir,'entry.tsx'),
  output:{path:dir,filename:'bundle.js'}, devtool:false,
  resolve:{extensions:['.tsx','.ts','.js','.json'],modules:[path.join(root,'node_modules'),'node_modules'],
    alias:{'@/lib/WizardContext$':path.join(dir,'context.tsx'),'@':root}},
  module:{rules:[{test:/\.tsx?$/,exclude:/node_modules/,use:path.join(dir,'loader.cjs')}]},
  optimization:{minimize:false}, performance:{hints:false}
});
compiler.run(async(error,stats)=>{
  if(error || stats.hasErrors()) {console.error(error || stats.toString({all:false,errors:true}));process.exitCode=1;return;}
  const postcss = require('postcss');
  const css = await postcss([require('@tailwindcss/postcss')({base:root})]).process(fs.readFileSync(path.join(root,'app/globals.css'),'utf8'),{from:path.join(root,'app/globals.css')});
  fs.writeFileSync(path.join(dir,'app.css'),css.css);
  fs.writeFileSync(path.join(dir,'index.html'),'<!doctype html><meta charset="utf-8"><title>部屋コピー隔離検証</title><link rel="stylesheet" href="app.css"><div id="root"></div><script src="bundle.js"></script>');
  console.log('ROOM_COPY_CHECK_READY ' + require('node:url').pathToFileURL(path.join(dir,'index.html')).href);
  compiler.close(() => {});
});
