import { memo } from 'react';

type Props = { label: string; onClick: () => void };

export const Button = memo(function Button({ label, onClick }: Props) {
  return <button onClick={onClick}>{label}</button>;
});
