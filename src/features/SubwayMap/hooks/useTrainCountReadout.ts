import { useEffect } from "react";

/** DialKit currently exposes text inputs without a read-only option. */
export function useTrainCountReadout() {
  useEffect(() => {
    const makeReadOnly = () => {
      const input = document.querySelector<HTMLTextAreaElement>(
        '.dialkit-text-input[placeholder="Train count"]',
      );

      if (!input || input.readOnly) return;

      input.readOnly = true;
      input.tabIndex = -1;
    };

    // The native panel mounts its fields each time it opens.
    const observer = new MutationObserver(makeReadOnly);
    observer.observe(document.body, { childList: true, subtree: true });
    makeReadOnly();

    return () => observer.disconnect();
  }, []);
}
