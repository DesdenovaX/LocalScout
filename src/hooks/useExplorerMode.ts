import { useEffect, useState } from "react";
import { isExplorerModeEnabled, subscribeExplorerMode } from "../services/explorerMode";

export function useExplorerModeEnabled() {
  const [enabled, setEnabled] = useState(isExplorerModeEnabled);

  useEffect(() => subscribeExplorerMode(setEnabled), []);

  return enabled;
}
