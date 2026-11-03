/**
 * Minimal ambient declarations for the Chrome extension APIs ThaiFix uses.
 *
 * Hand-written instead of depending on @types/chrome (Rule 2 — zero dev-dep
 * creep): every surface below is the smallest shape we actually call, in the
 * promise form (no callback/lastError style — promise rejections replace
 * lastError checks, 2_ARCHITECTURE.md §8).
 *
 * Rule for maintenance: extend ONLY when a new API surface is genuinely
 * needed, and keep each surface to the narrowest used shape. Anything not
 * declared here is deliberately hard to reach — treat compile errors against
 * chrome.* as a privacy review trigger, not an obstacle.
 */

declare namespace chrome {
  interface StorageChange {
    oldValue?: unknown;
    newValue?: unknown;
  }
  type StorageChanges = Record<string, StorageChange>;

  namespace storage {
    interface LocalArea {
      get(keys: string | string[] | null): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string | string[]): Promise<void>;
    }
    const local: LocalArea;
    const onChanged: {
      addListener(cb: (changes: StorageChanges, areaName: string) => void): void;
    };
  }

  namespace runtime {
    interface MessageSender {
      tab?: { id?: number };
    }
    /** Narrowest manifest view used by extension pages (version display). */
    interface ManifestInfo {
      version: string;
    }
    function getManifest(): ManifestInfo;
    function openOptionsPage(): Promise<void>;
    function sendMessage<TResponse = unknown>(msg: unknown): Promise<TResponse>;
    const onMessage: {
      addListener(
        cb: (
          msg: unknown,
          sender: MessageSender,
          sendResponse: (resp: unknown) => void,
        ) => boolean | void,
      ): void;
    };
    const onInstalled: {
      addListener(cb: (details: { reason: string }) => void): void;
    };
  }

  namespace tabs {
    function sendMessage<TResponse = unknown>(tabId: number, msg: unknown): Promise<TResponse>;
    /**
     * Narrowest query shape used by the SW (active tab lookup). `url` is only
     * present because host_permissions grant http/https visibility; SW uses it
     * to extract the hostname for site-state queries — never page content.
     */
    interface Tab {
      id?: number;
      url?: string;
    }
    function query(info: { active?: boolean; lastFocusedWindow?: boolean }): Promise<Tab[]>;
  }

  namespace commands {
    const onCommand: {
      addListener(cb: (command: string) => void): void;
    };
  }

  namespace i18n {
    function getMessage(name: string, substitutions?: string | string[]): string;
  }

  namespace action {
    function setBadgeText(details: { text: string; tabId?: number }): Promise<void>;
    function setBadgeBackgroundColor(details: { color: string }): Promise<void>;
    function setTitle(details: { title: string; tabId?: number }): Promise<void>;
  }
}
