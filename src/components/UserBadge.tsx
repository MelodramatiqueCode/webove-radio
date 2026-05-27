import type { User } from "../types";
import { ROLE_LABELS } from "../lib/userStorage";

type UserBadgeProps = {
  user: User;
  onSwitch: () => void;
};

export function UserBadge({ user, onSwitch }: UserBadgeProps) {
  return (
    <button
      type="button"
      className="user-badge"
      style={{ ["--user-color" as string]: user.color }}
      onClick={onSwitch}
      aria-label={`Prepnúť používateľa, aktuálne ${user.name}`}
    >
      <span className="user-badge__avatar" aria-hidden>
        {user.avatar}
      </span>
      <span className="user-badge__info">
        <span className="user-badge__name">{user.name}</span>
        <span className="user-badge__role">{ROLE_LABELS[user.role]}</span>
      </span>
      <span className="user-badge__switch" aria-hidden>
        Zmeniť
      </span>
    </button>
  );
}
