export type GroupType = "SYSTEM_CONTACT_GROUP" | "USER_CONTACT_GROUP";

export interface GroupItem {
  id: number;
  name: string;
  groupType: GroupType;
  color: string | null;
  contactCount: number;
}

export interface ContactListItem {
  id: number;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  organizationName: string | null;
  organizationTitle: string | null;
  photoUrl: string | null;
  primaryPhone: string | null;
  primaryEmail: string | null;
  phones: string[];
  emails: string[];
  groupIds: number[];
  hasNotes: boolean;
  updatedAt: string;
}

export interface LabeledValue {
  id?: number;
  label: string | null;
  value: string;
}

export interface AddressValue {
  id?: number;
  label: string | null;
  formatted: string | null;
  street: string | null;
  city: string | null;
  poBox: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  extendedAddress: string | null;
}

export interface ContactDetail {
  id: number;
  googleResourceName: string | null;
  etag: string | null;
  source: string;
  displayName: string;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  namePrefix: string | null;
  nameSuffix: string | null;
  nickname: string | null;
  organizationName: string | null;
  organizationTitle: string | null;
  organizationDepartment: string | null;
  birthday: string | null;
  notes: string | null;
  photoUrl: string | null;
  createdAt: string;
  updatedAt: string;
  lastSyncedAt: string | null;
  emails: LabeledValue[];
  phones: LabeledValue[];
  addresses: AddressValue[];
  websites: LabeledValue[];
  events: LabeledValue[];
  groupIds: number[];
}

export interface ContactInput {
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  namePrefix?: string | null;
  nameSuffix?: string | null;
  nickname?: string | null;
  organizationName?: string | null;
  organizationTitle?: string | null;
  organizationDepartment?: string | null;
  birthday?: string | null;
  notes?: string | null;
  photoUrl?: string | null;
  emails?: LabeledValue[];
  phones?: LabeledValue[];
  addresses?: AddressValue[];
  websites?: LabeledValue[];
  events?: LabeledValue[];
  groupIds?: number[];
}

export interface WorkspacePayload {
  contacts: ContactListItem[];
  groups: GroupItem[];
}
