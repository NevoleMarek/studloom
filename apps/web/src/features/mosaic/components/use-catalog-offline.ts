import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

const subscribe = (notify: () => void) => onlineManager.subscribe(notify);
const offline = () => !onlineManager.isOnline();

export function useCatalogOffline() {
  return useSyncExternalStore(subscribe, offline, offline);
}
