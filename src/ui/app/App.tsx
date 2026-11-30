import { useEffect } from 'react';
import { initStorage } from '../../storage/persist';
import { ConverterScreen } from '../converter/ConverterScreen';
import { LibraryScreen } from '../library/LibraryScreen';
import { TrackerScreen } from '../tracker/TrackerScreen';
import { useRoute } from './router';

export function App() {
  const route = useRoute();
  useEffect(() => {
    void initStorage();
  }, []);
  switch (route.name) {
    case 'new':
      return <ConverterScreen />;
    case 'pattern':
      return <TrackerScreen key={route.id} id={route.id} />;
    default:
      return <LibraryScreen />;
  }
}
