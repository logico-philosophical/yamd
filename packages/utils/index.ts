export function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

export function matchString<
  T extends string,
  R,
  A extends {
    [Property in T]: (value: Property) => R;
  },
>(
  value: string extends T ? never : T,
  arms: keyof A extends T ? A : never,
): R & ReturnType<A[keyof A]> {
  return arms[value as T](value) as R & ReturnType<A[keyof A]>;
}

export function matchObject<
  O extends { readonly type: string },
  R,
  A extends {
    [Property in O["type"]]: (object: Extract<O, { readonly type: Property }>) => R;
  },
>(
  object: string extends O["type"] ? never : O,
  arms: keyof A extends O["type"] ? A : never,
): R & ReturnType<A[keyof A]> {
  const arm = (arms as unknown as Record<string, (value: O) => R>)[object.type];
  return arm(object) as R & ReturnType<A[keyof A]>;
}
