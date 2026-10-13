import type { TFunction } from "i18next";

export type ConfirmationOptions = {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
};
type Request = ConfirmationOptions & { id: number; host: string; resolve: (accepted: boolean) => void };
let requests: Request[] = [];
let hosts: string[] = [];
let nextId = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const confirmation = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getSnapshot: () => requests[0],
  registerHost(host: string, root: boolean) {
    hosts = root ? [host, ...hosts] : [...hosts, host];
    return () => {
      hosts = hosts.filter((value) => value !== host);
      const abandoned = requests.filter((request) => request.host === host);
      requests = requests.filter((request) => request.host !== host);
      abandoned.forEach((request) => request.resolve(false));
      notify();
    };
  },
  answer(id: number, accepted: boolean) {
    const request = requests[0];
    if (!request || request.id !== id) return;
    requests = requests.slice(1);
    notify();
    request.resolve(accepted);
  },
};

export function confirmAction(options: ConfirmationOptions): Promise<boolean> {
  const host = hosts.at(-1);
  if (!host) return Promise.resolve(false);
  return new Promise((resolve) => {
    requests = [...requests, { ...options, id: ++nextId, host, resolve }];
    notify();
  });
}

// Only an explicit destructive press accepts; dismissal and host teardown cancel.
export function confirmDelete(t: TFunction, item: string): Promise<boolean> {
  return confirmAction({
    title: t("common.deleteConfirmTitle"),
    message: t("common.deleteConfirmBody", { item }),
    cancelLabel: t("common.cancel"),
    confirmLabel: t("common.delete"),
  });
}
