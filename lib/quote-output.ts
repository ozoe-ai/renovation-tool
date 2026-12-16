import type { AppState, SelectedWorkItem } from "./types";
import { getWorkItemsForRoom } from "./config";

type Family = "door" | "ub" | "senmen" | "kitchen" | "toilet";
export type QuoteOutputItem = SelectedWorkItem & {
  quoteTitle?: string;
  quoteUnpriced?: boolean;
  quoteGenerated?: boolean;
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
