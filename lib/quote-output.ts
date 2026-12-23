import type { AppState, SelectedWorkItem } from "./types";
import { getWorkItemsForRoom } from "./config";
import { expandItemVariants } from "./item-variants";

type Family = "door" | "ub" | "senmen" | "kitchen" | "toilet";
export type QuoteOutputItem = SelectedWorkItem & {
  quoteTitle?: string;
  quoteUnpriced?: boolean;
  quoteGenerated?: boolean;
  quoteFixed?: boolean;
  quoteService?: boolean;
};
type Fields = Record<string, unknown>;
const fields = (item: SelectedWorkItem) => item as unknown as Fields;
const value = (data: Fields, key: string) => data[key] === undefined || data[key] === null ? "" : String(data[key]);
const YES_NO: Record<string, string> = { yes: "有", no: "無", true: "有", false: "無" };
const translate = (text: string) => YES_NO[text] || ({right:"右", left:"左", right_hikite:"右引手", left_hikite:"左引手", utsuri:"上吊", yguruma:"Y戸車引き戸", arm:"アームストッパー", yuka:"床戸当たり"} as Record<string,string>)[text] || text;

export function exchangeFamily(item: SelectedWorkItem): Family | undefined {
  const id = item.baseWorkItemId || item.workItemId;
  if (/(?:ld_tategu|yoshitsu_tategu|senmen_iriguchi|toilet_iriguchi)$/.test(id)) return "door";
  for (const family of ["ub", "senmen", "kitchen", "toilet"] as const) if (id.endsWith(`${family}_body`)) return family;
}
export function exchangeSelected(item: SelectedWorkItem) {
  const family = exchangeFamily(item);
  return !!family && (family === "kitchen" && item.kitchenExisting
    ? item.kitchenExisting === "交換" : item.selectedOption === "change");
}

// Display-only lookup of the existing product IDs. Product masters and prices stay unchanged.
export function selectedProductLabel(item: SelectedWorkItem): string {
  const family = exchangeFamily(item);
  if (family === "senmen") {
    const match = item.senmenSelectedProduct?.match(/^senmen-(panasonic|lixil|takara|toto)-w(600|750|900|1000|1200)-standard$/);
    if (!match) return "";
    const [, maker, width] = match;
    if (item.senmenBodySize && item.senmenBodySize.replace(/^W/, "") !== width) return "";
    const names: Record<string, Record<string, string>> = {
      panasonic: {"600":"シーライン","750":"シーライン","900":"シーライン","1000":"シーライン","1200":"ラシス"},
      lixil: {"600":"オフト","750":"ピアラ","900":"ピアラ","1000":"ルミシス","1200":"ルミシス"},
      takara: {"600":"オンディーヌ","750":"ファミーユ","900":"ファミーユ","1000":"ファミーユ","1200":"エリーナ"},
      toto: {"600":"Vシリーズ","750":"サクア","900":"サクア","1000":"オクターブ","1200":"エスクア"},
    };
    const makers: Record<string,string> = {panasonic:"Panasonic",lixil:"LIXIL",takara:"タカラスタンダード",toto:"TOTO"};
    return `${makers[maker]} ${names[maker][width]} W${width} ${width === "600" ? "一面鏡" : "三面鏡"}`;
  }
  if (family === "ub") {
    const match = item.ubSelectedProduct?.match(/^ub-(panasonic|lixil|housetec)-(1116|1216|1218|1317|1416|1418|1616|1618|1620|1818|1820)-standard$/);
    if (!match) return "";
    const [, maker, size] = match;
    const selectedSize = item.ubBodySize === "その他手入力" ? item.ubBodySizeCustom : item.ubBodySize;
    if (selectedSize && selectedSize !== size) return "";
    const large = ["1818", "1820"].includes(size);
    const name = maker === "panasonic" ? size === "1820" ? "ビバス" : "オフローラ"
      : maker === "lixil" ? large ? "リデア" : "リノビオV" : large ? "フェリテ" : "ルクレ";
    return `${({panasonic:"Panasonic",lixil:"LIXIL",housetec:"ハウステック"})[maker as "panasonic"|"lixil"|"housetec"]} ${name} ${size} 標準仕様`;
  }
  if (family === "kitchen") {
    const names: Record<string,string> = {Panasonic:"ラクシーナ",LIXIL:"シエラS",ハウステック:"カナリエ",クリナップ:"ラクエラ"};
    const maker = item.kitchenSelectedMaker || "";
    if (!names[maker]) return "";
    const size = item.kitchenShape === "L型" ? item.kitchenLSize : item.kitchenWidth;
    return [maker, names[maker], size && size !== "その他" ? item.kitchenShape === "L型" ? size : `W${size.replace(/^W/, "")}` : "", item.kitchenShape, "標準仕様"].filter(Boolean).join(" ");
  }
  // The existing toilet screen has a fixed TOTO photo, but no selectable model.
  return family === "toilet" ? "TOTO" : "";
}

const FAMILY_NAMES: Record<Family,string> = {door:"建具",ub:"UB",senmen:"洗面化粧台",kitchen:"キッチン",toilet:"トイレ"};
function doorTitle(item: SelectedWorkItem) {
  const data = fields(item);
  const prefix = (item.baseWorkItemId || item.workItemId).endsWith("ld_tategu") ? "ldk" : "yoshitsu";
  const get = (suffix: string) => value(data, prefix + suffix);
  const spec = get("TateguSpec");
  const specKeys: Record<string,string> = {"片開き":"Katabiraki", "片引き":"Katahiki", "2枚引き違い戸":"NimaiHikichigai", "2枚引き違い":"NimaiHikichigai", "3枚引き違い戸":"SanmaiHikichigai", "3枚引き違い":"SanmaiHikichigai", "3枚片引き":"SanmaiKatahiki", "2枚片引き":"NimaiKatahiki", "2枚引き込み":"NimaiKatahiki"};
  const lines = [`建具交換${spec ? `（${spec}）` : ""}`];
  const common: string[] = [];
  if (get("TateguDansa")) {
    const yes = ["yes", "あり", "有"].includes(get("TateguDansa"));
    const range = get("TateguDansaKubun");
    const mm = range === "custom" ? get("TateguDansaCustomMm") : ({"1-10":"1〜10","11-50":"11〜50","51-100":"51〜100","100+":"100以上"} as Record<string,string>)[range];
    common.push(`入口段差：${yes ? "あり" : "なし"}${yes && mm ? `（${mm}mm）` : ""}`);
  }
  const outset = spec === "アウトセット片引き";
  const key = outset ? get("OutsetKatahikiKagi") : get("TateguKagi");
  if (key) common.push(`${outset ? "表示錠" : "鍵"}：${translate(key)}`);
  if (get("TateguFloorMikiri")) {
    const yes = ["yes", "有", "あり"].includes(get("TateguFloorMikiri"));
    const type = get("TateguFloorMikiriType");
    common.push(`床見切り：${translate(get("TateguFloorMikiri"))}${yes && type ? `（${type}）` : ""}`);
  }
  if (common.length) lines.push(common.join("　"));
  const detail = specKeys[spec];
  if (detail) {
    const dimension = (axis: "w"|"h") => {
      const raw = get(`${detail}_${axis}`);
      if (!raw) return "";
      const custom = raw === "order";
      const number = custom ? get(`${detail}_${axis}_custom`) : raw;
      return number ? `${axis.toUpperCase()}${number.replace(new RegExp(`^${axis}`, "i"), "")}${custom ? "（オーダー）" : axis === "h" && raw === "2035" ? "（既成高さ）" : ""}` : `${axis.toUpperCase()}（オーダー・寸法未入力）`;
    };
    const mikomi = ["SanmaiHikichigai", "NimaiKatahiki"].includes(detail) ? "155" : get(`${detail}_mikomi`);
    const dimensions = [dimension("w"), dimension("h"), mikomi ? `枠見込み：${mikomi}mm` : ""].filter(Boolean);
    if (dimensions.length) lines.push(dimensions.join("　"));
    const specs: string[] = [];
    for (const [suffix,label] of [["method","方式"],["tsurimoto","吊元"],["hikite","引手"],["todomatari","戸当たり"]]) {
      const text = get(`${detail}_${suffix}`);
      if (text) specs.push(`${label}：${translate(text)}`);
    }
    if (specs.length) lines.push(specs.join("　"));
  }
  if (outset) {
    const parts = [["OutsetKatahikiHikite","引手"],["OutsetKatahikiRailWidth","レール幅"],["OutsetKatahikiCh","CH"]]
      .map(([suffix,label]) => get(suffix) ? `${label}：${translate(get(suffix))}` : "").filter(Boolean);
    if (parts.length) lines.push(parts.join("　"));
  }
  return lines.join("\n");
}

export function formatExchangeTitle(item: SelectedWorkItem): string | undefined {
  const family = exchangeFamily(item);
  if (!family) return undefined;
  if (!exchangeSelected(item)) {
    const option = family === "kitchen" ? item.kitchenExisting : "";
    const label = option || ({keep:"既存残し",meister:"マイスターコーティング"} as Record<string,string>)[item.selectedOption] || item.selectedOptionLabel || "";
    return `${FAMILY_NAMES[family]}${label ? `（${label}）` : ""}`;
  }
  if (family === "door") return doorTitle(item);
  const product = selectedProductLabel(item);
  const lines = [`${FAMILY_NAMES[family]}交換${product ? `（${product}）` : ""}`];
  const data = fields(item);
  const add = (key: string, label: string, suffix = "") => { const text = value(data,key); if (text) lines.push(`${label}：${translate(text)}${suffix}`); };
  if (family === "ub") {
    if (!product) add(item.ubBodySize === "その他手入力" ? "ubBodySizeCustom" : "ubBodySize", "サイズ");
  } else if (family === "senmen") {
    if (!product) { if (item.senmenBodySize) add("senmenBodySize", "サイズ"); else add("senmenBodyW", "幅 W", "mm"); }
  } else if (family === "kitchen") {
    if (!product) { add("kitchenShape", "形状"); add(item.kitchenShape === "L型" ? "kitchenLSize" : "kitchenWidth", "サイズ"); }
    for (const [key,label] of [["kitchenRelocation","移設"],["kitchenDepth","奥行"],["kitchenHeating","加熱機器"],["kitchenDrawer","引き出し"],["kitchenEndPanel","エンドパネル"],["kitchenWallCabinet","吊戸"],["kitchenDishwasherExisting","既存食洗機"],["kitchenDishwasherAfter","交換後食洗機"],["kitchenWorktop","ワークトップ"],["kitchenSink","シンク"]]) add(key,label);
    if (["有","yes"].includes(item.kitchenWallCabinet || "")) add("kitchenWallCabinetHeight", "吊戸高さ");
  } else {
    add("toiletBodyW", "幅 W", "mm");
    add("toiletDrainage", "排水");
    if (item.toiletDrainage === "床排水") add(item.toiletFloorDrainMm === "手入力" ? "toiletFloorDrainCustomMm" : "toiletFloorDrainMm", "排水芯（背面壁から）", "mm");
    if (item.toiletDrainage === "壁排水") add("toiletWallDrainMm", "排水芯（床から）", "mm");
  }
  return lines.join("\n");
}

const RELATED: Record<Family, string[]> = {
  door: ["入口建具商品代"],
  ub: ["商品代", "給排水仕込み、接続工事", "換気扇ダクト工事", "UB枠施工　※材工共"],
  senmen: ["給排水工事（洗面化粧台、洗濯機置き場交換に伴う）"],
  kitchen: ["給排水仕込み、接続工事", "排気ダクト仕込み工事", "ガス工事（仕込み、接続）", "SK背面壁下地施工　※ベニヤ下地"],
  toilet: ["給排水仕込み（トイレ交換に伴う）"],
};

// Derived output only: do not modify saved selections or the application's calculation rules.
export function buildQuoteOutputItems(state: AppState): QuoteOutputItem[] {
  const seen = new Set<string>();
  const source = state.selectedWorkItems.filter(item => {
    const key = item.instanceId || item.workItemId;
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
  const claimed = new Set<SelectedWorkItem>();
  return source.flatMap((sourceItem): QuoteOutputItem[] => {
    const room = state.generatedRooms?.find(r => r.roomKey === sourceItem.roomKey);
    const defaults = room ? getWorkItemsForRoom(room.roomKey,room.roomType) : [];
    const master = defaults.find(def => def.id === (sourceItem.baseWorkItemId || sourceItem.workItemId));
    const optionLabel = master?.options.find(option => option.value === sourceItem.selectedOption)?.label;
    const item = {...sourceItem, selectedOptionLabel: optionLabel || sourceItem.selectedOptionLabel};
    const family = exchangeFamily(item);
    const quoteTitle = formatExchangeTitle(item);
    if (!family || !exchangeSelected(item)) return [{...item, quoteTitle}];
    const identity = item.instanceId || item.workItemId;
    const product = selectedProductLabel(item);
    const matchesTitle = (row: SelectedWorkItem, title: string) => row.title === title
      || (["商品代", "入口建具商品代"].includes(title) && row.title.startsWith(`${title}（`));
    const hasExistingProduct = family === "ub" && source.some(row => row !== sourceItem && row.roomKey === item.roomKey && matchesTitle(row,"商品代") && !claimed.has(row));
    // UB selection writes the product price into the existing parent price field.
    const splitProduct = family === "ub" && !!product && !hasExistingProduct;
    const parent: QuoteOutputItem = {...item,quoteTitle, ...(splitProduct ? {unitPrice:0,lineSubtotal:0,quoteUnpriced:true} : {})};
    const children = RELATED[family].flatMap((title,index): QuoteOutputItem[] => {
      const existing = source.find(row => row !== sourceItem && row.roomKey === item.roomKey && matchesTitle(row,title) && !claimed.has(row));
      if (existing) { claimed.add(existing); return []; }
      const definition = defaults.find(def => def.title === title);
      const material = splitProduct && index === 0;
      const price = material ? item.unitPrice : definition?.defaultUnitPrice;
      const qty = material ? item.qty : definition?.defaultQty ?? item.qty;
      const name = family === "ub" && index === 0 && product ? `${title}（${product}）` : title;
      return [{workItemId:`${item.workItemId}:quote:${index}`, instanceId:`${identity}:quote:${index}`,
        roomKey:item.roomKey,roomLabel:item.roomLabel,title:name,quoteTitle:name,
        selectedOption:"",selectedOptionLabel:"",qty,unit:material ? item.unit : definition?.defaultUnit ?? "式",
        unitPrice:price ?? 0,lineSubtotal:qty * (price ?? 0),quoteGenerated:true,quoteUnpriced:price === undefined,
      }];
    });
    return [parent,...children];
  });
}

type ReferenceRow = readonly [id: string, title: string, qty: number, unit: string, unitPrice: number, service?: boolean];
const REFERENCE_SECTIONS: readonly {id: string; category: string; rows: readonly ReferenceRow[]}[] = [
  {id:"general",category:"全体",rows:[
    ["demolition","解体工事",1,"式",390000],
    ["waste","産廃処分費",1,"式",110000],
    ["asbestos","アスベスト調査費用　目視程度",1,"式",20000],
    ["flooring","フローリング 施工（L45・ボンド共※収納内含む・材料支給）",66,"㎡",5500],
    ["skirting","スマート巾木施工（不陸対応・巾木キャップ共）※収納内含む・材料支給",60,"m",1100],
    ["wallpaper","クロス貼替（壁面・天井　収納内含む・一部アクセントクロス有）",450,"m",990],
    ["bumpers","涙目設置（各所）",0,"",0,true],
    ["adjustments","建付調整（玄関扉・サッシ・網戸・クレセント等　※調整不可の場合は部品交換（別途見積）",1,"式",18000],
    ["screens","網戸貼替（ブラックネット）",1,"式",35000],
    ["access-panels","点検口各所交換　※材工共",1,"式",18000],
    ["ac-anchors","ACアンカー撤去（補修共）",0,"",0,true],
    ["ac-installation","AC設置　※材料支給",1,"式",40000],
    ["sheet","シート工事（玄関扉、窓枠、玄関枠）",1,"式",110000],
    ["cleaning","ハウスクリーニング（美装完了の張り紙不要）",1,"式",85000],
    ["protection","各所養生（土間：透明テーブル用フィルム・白養生テープ　各排水・トイレ：ラップ養生）",1,"式",5000],
    ["curtain-rails","カーテンレール 交換（ホワイト・ダブル）　※材工共",1,"式",18000],
    ["repair","リペア工事",1,"式",40000],
  ]},
  {id:"electrical",category:"電気・設備等",rows:[
    ["replacement","各電気関係交換（スイッチ・コンセント・貫通材・ローゼット・非常ボタン交換　※外部共）",1,"式",35000],
    ["installation","各電気関係新設・移設（スイッチ・TEL【CD管仕込み共】・AC・TV・コンセント・ローゼット等）",1,"式",35000],
    ["inspection-1","設備点検①（既存設備テスト・水圧検査・漏水検査・同時排水検査　※写真撮影共）",1,"式",25000],
    ["inspection-2","設備点検②（ガス漏れ検査・大阪ガス点火テスト・TV同時視聴確認　※写真撮影共）",1,"式",8000],
    ["inspection-3","設備点検③（TELコンセントスチール入線テスト　【IDF～宅内～移設箇所】　※写真撮影共",1,"式",8000],
    ["ceiling-light","シーリングライト取付　※材料支給",1,"式",5000],
    ["distribution-board","分電盤交換（カバー無）　※材工共",1,"式",48000],
    ["water-heater","給湯器交換 ※材料支給",1,"式",35000],
    ["gas","ガス工事",1,"式",40000],
  ]},
];

// Fixed rows belong to the output, not to stored room selections.
export function buildSpreadsheetOutputItems(state: AppState): QuoteOutputItem[] {
  const rows = buildQuoteOutputItems(state).flatMap(row => (row.baseWorkItemId || row.workItemId).endsWith("zentai_concent")
    ? expandItemVariants([row]) as QuoteOutputItem[] : [row]);
  const fixed = [
    {id:"preliminaries",category:"仮設工事",title:"養生、清掃、片付け",note:"※室内養生含む"},
    {id:"overheads",category:"その他",title:"諸経費",note:"※駐車場代、交通費、消耗品費用、配送費、荷揚げ費用、工事申請、近隣挨拶など"},
  ];
  const matches = (row: QuoteOutputItem, definition: typeof fixed[number]) => row.title.trim() === definition.title
    || row.workItemId === `quote:fixed:${definition.id}`;
  const fixedRows = fixed.map((definition): QuoteOutputItem => {
    const existing = rows.find(row => matches(row,definition));
    return {
      qty:1,unit:"式",unitPrice:0,lineSubtotal:0,
      ...existing,
      quoteUnpriced:existing ? existing.quoteUnpriced === true : true,
      workItemId:`quote:fixed:${definition.id}`,instanceId:`quote:fixed:${definition.id}`,
      roomKey:`quote:fixed:${definition.id}`,roomLabel:definition.category,
      title:definition.title,quoteTitle:definition.title,note:definition.note,
      selectedOption:"",selectedOptionLabel:"",quoteFixed:true,
    };
  });
  const referenceMatches = (row: QuoteOutputItem, section: typeof REFERENCE_SECTIONS[number], definition: ReferenceRow) =>
    row.workItemId === `quote:reference:${section.id}:${definition[0]}`
    || (row.roomLabel === section.category && row.title.trim() === definition[1]);
  const referenceRows = REFERENCE_SECTIONS.flatMap(section => section.rows.map((definition): QuoteOutputItem => {
    const existing = rows.find(row => referenceMatches(row,section,definition));
    if (existing) return existing;
    const [id,title,qty,unit,unitPrice,service] = definition;
    return {workItemId:`quote:reference:${section.id}:${id}`,instanceId:`quote:reference:${section.id}:${id}`,
      roomKey:`quote:reference:${section.id}`,roomLabel:section.category,title,quoteTitle:title,
      qty,unit,unitPrice,lineSubtotal:qty*unitPrice,selectedOption:"",selectedOptionLabel:"",quoteFixed:true,quoteService:!!service};
  }));
  const body = rows.filter(row => !fixed.some(definition => matches(row,definition))
    && !REFERENCE_SECTIONS.some(section => section.rows.some(definition => referenceMatches(row,section,definition))));
  // Preserve grouping while keeping the fixed item first/last even when these categories already exist.
  return [fixedRows[0], ...body.filter(row => row.roomLabel === "仮設工事"),
    ...body.filter(row => !["仮設工事","全体","電気・設備等","その他"].includes(row.roomLabel)),
    ...body.filter(row => row.roomLabel === "全体"), ...referenceRows.filter(row => row.roomLabel === "全体"),
    ...body.filter(row => row.roomLabel === "電気・設備等"), ...referenceRows.filter(row => row.roomLabel === "電気・設備等"),
    ...body.filter(row => row.roomLabel === "その他"), fixedRows[1]];
}
