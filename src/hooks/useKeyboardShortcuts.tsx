import { useEffect } from "react";

interface KeyboardShortcut {
  key: string;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  action: () => void;
  description?: string;
}

export function useKeyboardShortcuts(shortcuts: KeyboardShortcut[]) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger shortcuts when user is typing in inputs, textareas, or contenteditable elements
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable ||
        (target.tagName === "BUTTON" && target.getAttribute("type") !== "button")
      ) {
        return;
      }

      shortcuts.forEach((shortcut) => {
        const matchesKey = e.key === shortcut.key || e.key.toLowerCase() === shortcut.key.toLowerCase();
        const matchesCtrl = shortcut.ctrlKey === undefined ? true : e.ctrlKey === shortcut.ctrlKey;
        const matchesShift = shortcut.shiftKey === undefined ? true : e.shiftKey === shortcut.shiftKey;
        const matchesAlt = shortcut.altKey === undefined ? true : e.altKey === shortcut.altKey;

        if (matchesKey && matchesCtrl && matchesShift && matchesAlt) {
          e.preventDefault();
          shortcut.action();
        }
      });
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [shortcuts]);
}

// Common keyboard shortcuts for the app.
// Keep this to keys the browser does not use. Ctrl+P, Ctrl+D, Ctrl+H and Ctrl+O belong to the browser
// (print, bookmark, history, open file). Dialogs close themselves on Escape.
export function useAppKeyboardShortcuts() {
  useKeyboardShortcuts([
    {
      key: "/",
      ctrlKey: false,
      action: () => {
        // Focus search input if available
        const searchInput = document.querySelector('input[type="text"][placeholder*="Search"], input[placeholder*="search"]') as HTMLInputElement;
        if (searchInput) {
          searchInput.focus();
        }
      },
      description: "Focus search",
    },
  ]);
}
