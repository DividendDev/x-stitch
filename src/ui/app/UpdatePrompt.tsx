import { useRegisterSW } from 'virtual:pwa-register/react';
import { Icon } from '../components/Icon';

/** Shows a small pill when a new version has been downloaded; tapping it reloads. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Check for updates hourly while the app stays open.
      if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000);
    },
  });
  if (!needRefresh) return null;
  return (
    <button type="button" className="update-pill" onClick={() => void updateServiceWorker(true)}>
      <Icon name="refresh" size={18} /> Update
    </button>
  );
}
