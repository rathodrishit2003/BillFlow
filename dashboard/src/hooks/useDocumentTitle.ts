import { useEffect } from 'react';

/**
 * Custom hook to set document title dynamically.
 * Automatically appends " | BillFlow" suffix.
 */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${title} | BillFlow`;

    return () => {
      document.title = previousTitle;
    };
  }, [title]);
}
