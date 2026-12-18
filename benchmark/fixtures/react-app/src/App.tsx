import Counter from './components/Counter';
import List from './components/List';
import { lazy } from 'react';

const Settings = lazy(() => import('./pages/Settings'));

export function App() {
  return (
    <>
      <Counter />
      <List items={['a', 'b']} />
      <Settings />
    </>
  );
}
