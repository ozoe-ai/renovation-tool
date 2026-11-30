import type { StaffMember } from "./types";

export const LOGIN_ASSIGNEE_NAMES: Readonly<Record<string, string>> = {
  "kitajima@norbdence.com": "北島勇一",
  "kawai@norbdence.com": "河合 孝修",
  "hatano@norbdence.com": "畑野 克昂",
  "ozoe@norbdence.com": "尾添",
  "nakamura@norbdence.com": "中村 迅斗",
  "goda@norbdence.com": "合田 天馬",
  "onishi@norbdence.com": "大西 建",
  "tabata@norbdence.com": "田畑 順也",
  "yoshida@norbdence.com": "吉田 昌弥",
  "tomei@norbdence.com": "當銘祐樹",
  "t.yamazumi@norbdence.com": "豪志",
};

const normalizeName = (name: string) => name.replace(/\s/g, "");

// Keep existing staff IDs so list filters and previously saved assignments agree.
// This resolves assignment only; membership and editing permissions remain separate.
export function resolveLoginAssignee(
  user: { uid: string; email?: string | null } | null,
  staff: StaffMember[],
): StaffMember | undefined {
  if (!user) return;
  const name = LOGIN_ASSIGNEE_NAMES[user.email?.trim().toLowerCase() ?? ""];
  if (name) {
    const matches = staff.filter(member => normalizeName(member.name) === normalizeName(name));
    const member = matches.find(member => member.id === user.uid) ?? (matches.length === 1 ? matches[0] : undefined);
    if (member) return member.active ? { ...member, name } : undefined;
    // A UID-based staff record may use a different display name.
    const own = staff.find(member => member.id === user.uid && member.active);
    return own ? { ...own, name } : undefined;
  }
  return staff.find(member => member.id === user.uid && member.active);
}
