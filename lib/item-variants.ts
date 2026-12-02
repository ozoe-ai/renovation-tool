import type { SelectedWorkItem } from "./types";

// Only newly saved multi-selection items are expanded; legacy quotes stay unchanged.
export function expandItemVariants(items: SelectedWorkItem[]): SelectedWorkItem[] {
  return items.flatMap((item) => {
    if (!item.concentSwitchTypes || item.selectedOption !== "change") return [item];
    return item.concentSwitchTypes.map((type) => {
      const qty = Math.max(0, Math.trunc(Number(item.concentSwitchQuantities?.[type]) || 0));
      return {
        ...item,
        concentSwitchTypes: undefined,
        concentSwitchType: type,
        qty,
        lineSubtotal: qty * item.unitPrice,
        instanceId: `${item.instanceId || item.workItemId}-${type}`,
      };
    });
  });
}
