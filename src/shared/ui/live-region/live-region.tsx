import type { ReactElement } from "react";

import { utils } from "#styles";

type LiveRegionProps = { children: string };

export function LiveRegion({ children }: LiveRegionProps): ReactElement {
  return (
    <output className={utils.visuallyHidden} role="status" aria-live="polite" aria-atomic="true">
      {children}
    </output>
  );
}
