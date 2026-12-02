export type {
  StartupItem,
  BackgroundServiceItem,
  BackgroundExtensionItem,
} from "@/types";

export interface ToggleStartupItemPayload {
  path: string;
  enable: boolean;
}

export type StartupSortOption =
  | "name_asc"
  | "name_desc"
  | "status_active"
  | "status_disabled"
  | "scope_user";
