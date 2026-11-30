import { useEffect, useSyncExternalStore } from 'react';
import {
  folderStatus,
  onFolderStatus,
  refreshFolderStatus,
  runAutoBackup,
  type FolderStatus,
} from '../../storage/autoBackup';

export function useFolderStatus(): FolderStatus {
  return useSyncExternalStore(onFolderStatus, folderStatus);
}

/** Back up to the chosen folder when the app starts and whenever it is hidden. */
export function useAutoBackup() {
  useEffect(() => {
    void refreshFolderStatus().then(() => runAutoBackup());
    const onHide = () => {
      if (document.visibilityState === 'hidden') void runAutoBackup();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);
}
