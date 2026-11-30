import { useEffect } from 'react';
import { initStorage } from '../../storage/persist';
import { loadThreadCharts } from './threads';
import { ConverterScreen } from '../converter/ConverterScreen';
import { LibraryScreen } from '../library/LibraryScreen';
import { TrackerScreen } from '../tracker/TrackerScreen';
import { ThreadsScreen } from '../threads/ThreadsScreen';
import { useRoute } from './router';
import { useDocumentTheme } from './theme';
import { UpdatePrompt } from './UpdatePrompt';

export function App() {
  const route = useRoute();
  useDocumentTheme();
  useEffect(() => {
    void initStorage();
    void loadThreadCharts();
  }, []);
  return (
    <>
      {route.name === 'new' ? (
        <ConverterScreen />
      ) : route.name === 'threads' ? (
        <ThreadsScreen />
      ) : route.name === 'pattern' ? (
        <TrackerScreen key={route.id} id={route.id} />
      ) : (
        <LibraryScreen />
      )}
      <UpdatePrompt />
    </>
  );
}
