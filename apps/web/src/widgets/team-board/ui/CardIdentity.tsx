import type { ReactNode } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui';
import { initialsOf } from '@/entities/team-member';

/** A person on a card: the picture when there is one (initials until it loads, and without it), the name, the e-mail, and a line of `note` under them. */
export function CardIdentity({ name, email, avatar, note }: { name: string; email: string; avatar?: string | null; note?: ReactNode }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      <Avatar>
        {avatar ? <AvatarImage src={avatar} alt="" /> : null}
        <AvatarFallback>{initialsOf(name)}</AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium">{name}</span>
        <span className="truncate text-xs text-muted-foreground">{email}</span>
        {note}
      </span>
    </span>
  );
}
