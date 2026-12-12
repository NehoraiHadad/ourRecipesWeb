import { Button } from "@/components/ui/Button";

interface Props {
  onLogin: () => void;
  pending: 'guest' | 'telegram' | null;
}

export default function GuestLogin({ onLogin, pending }: Props) {
  return (
    <Button onClick={onLogin} disabled={!!pending} aria-busy={pending === 'guest'} className="w-full min-h-12 rounded-xl">
      {pending === 'guest' ? 'מתחברים…' : 'התחבר כאורח'}
    </Button>
  );
}
