// Gives focus back to what opened a panel once the panel closes.
import { useEffect, useState } from "react";

export function useFocusBack() {
  // Read while rendering: by the time effects run, the panel has taken focus.
  const [from] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => () => from?.focus(), [from]);
}
