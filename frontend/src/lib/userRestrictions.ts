// Mirrors the backend's UserRestrictions flags, sent and received as a list of names.
export const USER_RESTRICTIONS = [
  "SignIn",
  "Comments",
  "CheckIns",
  "Ratings",
  "Spots",
  "Reports",
  "Assistant",
] as const;

export type UserRestrictionFlag = (typeof USER_RESTRICTIONS)[number];

export interface UserRestriction {
  restrictions: UserRestrictionFlag[];
  reason: string;
  expiresAt: string | null;
  createdAt: string;
}
