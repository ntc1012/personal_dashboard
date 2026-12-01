/** Three-way merge of JSON objects. A conflicting field is never silently replaced. */
export type FieldConflict = {
  field: string;
  base: unknown;
  local: unknown;
  remote: unknown;
  basePresent: boolean;
  localPresent: boolean;
  remotePresent: boolean;
};

export type MergeResult = {
  merged: Record<string, unknown>;
  conflicts: FieldConflict[];
};

function equivalent(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((value, i) => equivalent(value, b[i]));
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) || Array.isArray(b)) return false;
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && equivalent(left[key], right[key]))
  );
}

export function mergeFields(
  base: Record<string, unknown>,
  local: Record<string, unknown>,
  remote: Record<string, unknown>,
): MergeResult {
  const merged: Record<string, unknown> = {};
  const conflicts: FieldConflict[] = [];
  for (const field of new Set([
    ...Object.keys(base),
    ...Object.keys(local),
    ...Object.keys(remote),
  ])) {
    const original = base[field],
      ours = local[field],
      theirs = remote[field];
    const localChanged =
      Object.hasOwn(local, field) !== Object.hasOwn(base, field) || !equivalent(ours, original);
    const remoteChanged =
      Object.hasOwn(remote, field) !== Object.hasOwn(base, field) || !equivalent(theirs, original);
    if (
      localChanged &&
      remoteChanged &&
      (Object.hasOwn(local, field) !== Object.hasOwn(remote, field) || !equivalent(ours, theirs))
    ) {
      conflicts.push({
        field,
        base: original,
        local: ours,
        remote: theirs,
        basePresent: Object.hasOwn(base, field),
        localPresent: Object.hasOwn(local, field),
        remotePresent: Object.hasOwn(remote, field),
      });
      if (Object.hasOwn(local, field)) merged[field] = ours;
    } else {
      const source = localChanged ? local : remote;
      if (Object.hasOwn(source, field)) merged[field] = source[field];
    }
  }
  return { merged, conflicts };
}
