declare const __CALCOUT_BUILD_DATE__: string;
declare const __CALCOUT_BUILD_SHA__: string;

export const buildIdentity = {
  date: __CALCOUT_BUILD_DATE__,
  sha: __CALCOUT_BUILD_SHA__,
} as const;
