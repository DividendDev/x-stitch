import { useEffect } from 'react';
import { initStorage } from '../../storage/persist';
import { ConverterScreen } from '../converter/ConverterScreen';
import { LibraryScreen } from '../library/LibraryScreen';
import { TrackerScreen } from '../tracker/TrackerScreen';
import { useRoute } from './router';
import { UpdatePrompt } from './UpdatePrompt';

export function App() {
  const route = useRoute();
  useEffect(() => {
    void initStorage();
  }, []);
  return (
    <>
      {route.name === 'new' ? (
        <ConverterScreen />
      ) : route.name === 'pattern' ? (
        <TrackerScreen key={route.id} id={route.id} />
      ) : (
        <LibraryScreen />
      )}
      <UpdatePrompt />
    </>
  );
}
