import type { OrgChartAgent, OrgHierarchyNode } from "@/lib/api";

type Person = OrgHierarchyNode | OrgChartAgent;

export function nameOf(person: Person): string {
  return person.person_name || person.name || person.id;
}

export function roleOf(person: Person): string {
  const role = person.role || person.category || "";
  if (person.name && person.name !== nameOf(person)) return person.name;
  return role === nameOf(person) ? "" : role;
}

export function avatarOf(person: { id: string; avatar?: string | null }): string {
  return person.avatar || `/static/avatars/${encodeURIComponent(person.id)}.png`;
}
