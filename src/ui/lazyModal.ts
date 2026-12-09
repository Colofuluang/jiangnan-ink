interface Modal {
  open: (optionId?: string) => void;
  close: () => void;
  isOpen: () => boolean;
  dispose: () => void;
}

export interface LazyModal<T extends Modal> {
  open: (optionId?: string) => Promise<void>;
  close: () => void;
  isOpen: () => boolean;
  isLoading: () => boolean;
  get: () => T | null;
  dispose: () => void;
}

export function createLazyModal<T extends Modal>(options: {
  load: () => Promise<() => T>;
  beforeOpen: () => void;
  onError: () => void;
  isBlocked?: () => boolean;
}): LazyModal<T> {
  let instance: T | null = null;
  let pending: Promise<() => T> | null = null;
  let loading = false;
  let disposed = false;
  let request = 0;

  const close = (): void => {
    request++;
    loading = false;
    instance?.close();
  };

  return {
    open: async (optionId) => {
      if (disposed || loading || instance?.isOpen() || options.isBlocked?.()) return;
      const current = ++request;
      loading = true;
      try {
        options.beforeOpen();
        pending ??= options.load();
        const create = await pending;
        // A cancelled/unloaded request may finish importing, but must never mount or open.
        if (disposed || current !== request) return;
        instance ??= create();
        instance.open(optionId);
      } catch {
        pending = null;
        if (!disposed && current === request) options.onError();
      } finally {
        if (current === request) loading = false;
      }
    },
    close,
    isOpen: () => loading || (instance?.isOpen() ?? false),
    isLoading: () => loading,
    get: () => instance,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      close();
      instance?.dispose();
      instance = null;
      pending = null;
    },
  };
}
