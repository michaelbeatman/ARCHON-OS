import type { AgentProfile } from "@/lib/api";
import { profileAvatarUrl } from "@/views/profiles/shared";

import type { ChatProfile } from "./chatProfiles";

/* Name und Bild eines Agenten, gleich im Master Chat und im Agenten-Kader. */

export const personName = (profile: ChatProfile) => profile.person_name || profile.name || profile.id;
export const avatarOf = (profile: ChatProfile) => profileAvatarUrl(profile as unknown as AgentProfile);

export function findPerson(profiles: ReadonlyArray<ChatProfile>, id: string) {
  const found = profiles.find((entry) => entry.id === id);
  return found ? { name: personName(found), avatarUrl: avatarOf(found) } : null;
}
