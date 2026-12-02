import type { DiskStats } from "@/types";

export interface PathSegment {
  name: string;
  path: string;
}

/**
 * Splits either a POSIX path (`/Users/foo/CODE`) or a Windows path (`C:\Users\foo\CODE`)
 * into clickable breadcrumb segments.
 */
export function splitPathSegments(
  currentPath: string,
  rootLabel: string
): PathSegment[] {
  if (!currentPath) return [];

  // Windows drive path (e.g. "C:\Users\foo" or "C:/Users/foo")
  const winDriveMatch = currentPath.match(/^([A-Za-z]:)(?:[\\/](.*))?$/);
  if (winDriveMatch) {
    const drive = winDriveMatch[1].toUpperCase();
    const driveRoot = `${drive}\\`;
    const rest = winDriveMatch[2] ?? "";
    const parts = rest.split(/[\\/]+/).filter(Boolean);

    const segments: PathSegment[] = [
      {
        name: drive === "C:" ? rootLabel : `Drive (${drive})`,
        path: driveRoot,
      },
    ];

    let accum = drive;
    for (const part of parts) {
      accum += `\\${part}`;
      segments.push({ name: part, path: accum });
    }
    return segments;
  }

  // POSIX path (e.g. "/Users/foo/CODE")
  const parts = currentPath.split("/").filter(Boolean);
  const segments: PathSegment[] = [{ name: rootLabel, path: "/" }];
  let accum = "";
  for (const part of parts) {
    accum += `/${part}`;
    segments.push({ name: part, path: accum });
  }
  return segments;
}

/**
 * Shortens an absolute path under the user's home directory to `~/...` or `~\...`.
 */
export function shortenHomePath(fullPath: string, homeDir?: string): string {
  if (!fullPath) return fullPath;
  if (homeDir) {
    const normHome = homeDir.replace(/[\\/]+$/, "");
    if (
      fullPath.toLowerCase().startsWith(normHome.toLowerCase()) &&
      (fullPath.length === normHome.length ||
        fullPath[normHome.length] === "/" ||
        fullPath[normHome.length] === "\\")
    ) {
      return `~${fullPath.slice(normHome.length)}`;
    }
  }
  return fullPath
    .replace(/^\/Users\/[^/]+/, "~")
    .replace(/^[A-Za-z]:\\Users\\[^\\]+/i, "~");
}

/**
 * Finds the primary boot volume across macOS (`/`) and Windows (`C:\`).
 */
export function findPrimaryDisk(disks: DiskStats[]): DiskStats | undefined {
  return (
    disks.find((d) => d.is_primary) ??
    disks.find(
      (d) => d.mount_point === "/" || d.mount_point.toUpperCase() === "C:\\"
    ) ??
    disks[0]
  );
}

/**
 * Returns false for virtual backend identifiers (Windows Registry keys, Scheduled Tasks, Recycle Bin sentinel).
 */
export function isRevealableFilesystemPath(path?: string | null): boolean {
  if (!path) return false;
  return (
    !path.startsWith("reg:") &&
    !path.startsWith("task:") &&
    !path.startsWith("windows://")
  );
}
