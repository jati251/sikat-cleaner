export type { AppItem } from "@/types";

export interface UninstallAppPayload {
  appPath: string;
  leftoverPaths: string[];
  uninstallCommand?: string | null;
}

export type AppSortOption =
  | "size_desc"
  | "size_asc"
  | "name_asc"
  | "name_desc"
  | "leftovers_desc";
