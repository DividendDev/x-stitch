/**
 * Hand a generated file to the user: the share sheet on touch devices (iPad →
 * Save to Files), a download elsewhere. Returns false if the user cancelled.
 */
export async function deliverFile(file: File): Promise<boolean> {
  const touch = navigator.maxTouchPoints > 1 && matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
      // Fall through to download if sharing is refused (e.g. not a user gesture).
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

export function safeFileName(s: string): string {
  return (
    s
      .replace(/[\\/:*?"<>|]+/g, '')
      .trim()
      .slice(0, 80) || 'pattern'
  );
}
