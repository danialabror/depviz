import { useCounter } from '../hooks/useCounter';
import { Button } from './Button';
import { formatCount } from '../utils/format';

export default function Counter() {
  const { count, increment } = useCounter();
  return (
    <div>
      <span>{formatCount(count)}</span>
      <Button label="+" onClick={increment} />
    </div>
  );
}
