/** iOS: the share extension opens the app with "…://dataUrl=…"; that is not a route. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return path.includes('dataUrl=') ? '/' : path;
}
