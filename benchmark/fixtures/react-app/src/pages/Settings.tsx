import { Button } from '../components/Button';

export default function SettingsPage() {
  return <Button label="Simpan" onClick={() => save()} />;
}

function save() {
  localStorage.setItem('saved', '1');
}
