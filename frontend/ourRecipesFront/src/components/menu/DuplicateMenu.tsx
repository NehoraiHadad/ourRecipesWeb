import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import Modal from '@/components/Modal';
import { menuService } from '@/services/menuService';
import type { Menu } from '@/types';

export default function DuplicateMenu({ menu, disabled }: { menu: Menu; disabled: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [servings, setServings] = useState(menu.total_servings);
  const saveId = useRef<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  async function save() {
    setSaving(true);
    setError(false);
    try {
      const meals = menu.meals ?? [];
      const result = await menuService.saveMenu({ meals }, {
        name: name.trim(), servings, description: menu.description, dietary_type: menu.dietary_type,
        event_type: menu.event_type ?? 'אחר', meal_types: meals.map(meal => meal.meal_type)
      }, saveId.current);
      if (!result.menu) throw new Error('Missing menu');
      setOpen(false);
      router.push(`/menus/${result.menu.id}`);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <Button size="sm" variant="secondary" disabled={disabled} onClick={() => {
      setName(`עותק של ${menu.name}`.slice(0, 200));
      setServings(menu.total_servings);
      setError(false);
      saveId.current = crypto.randomUUID?.();
      setOpen(true);
    }}>שכפול תפריט</Button>
    <Modal title="שכפול תפריט" size="sm" isOpen={open} onClose={() => { if (!saving) setOpen(false); }}>
      <form className="grid gap-4" onSubmit={e => { e.preventDefault(); if (!saving && name.trim()) void save(); }}>
        <p>העותק יהיה פרטי ויקבל רשימת קניות חדשה. רק מתכונים שעדיין זמינים לתכנון ייכללו בו.</p>
        <label>שם העותק<input disabled={saving} required maxLength={200} className="block border rounded-lg p-2 w-full"
          value={name} onChange={e => setName(e.target.value)} /></label>
        <label>סועדים<input disabled={saving} required type="number" min={1} max={50} className="block border rounded-lg p-2 w-full"
          value={servings || ''} onChange={e => setServings(Number(e.target.value))} /></label>
        {error && <p role="alert">השכפול נכשל. נסו שוב.</p>}
        <Button type="submit" disabled={!name.trim() || saving}>שמירת עותק</Button>
      </form>
    </Modal>
  </>;
}
