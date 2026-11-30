import { parseOxs, type OxsResult } from '../../core/import/oxs';
import { getThreadLibrary } from '../app/threads';

/** Read a text file as UTF-8, falling back to Windows-1252 for older writers. */
async function readText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export async function readPatternFile(file: File): Promise<OxsResult> {
  const lib = getThreadLibrary();
  return parseOxs(await readText(file), {
    findThread: (ref) => lib.find(ref),
    fallbackTitle: file.name.replace(/\.[^.]+$/, ''),
  });
}
