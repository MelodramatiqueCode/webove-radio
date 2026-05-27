import type { User } from "../types";
import { ROLE_LABELS } from "../lib/userStorage";
import { IconRadio } from "./Icons";

type UserPickerProps = {
  users: User[];
  onSelect: (user: User) => void;
};

export function UserPicker({ users, onSelect }: UserPickerProps) {
  return (
    <div className="user-screen">
      <div className="ambient" aria-hidden />
      <div className="user-screen__inner">
        <header className="user-screen__header">
          <span className="user-screen__logo" aria-hidden>
            <IconRadio size={32} />
          </span>
          <h1 className="user-screen__title">Kto počúva?</h1>
          <p className="user-screen__subtitle">
            Vyberte profil — každý má vlastné playlisty a nastavenia
          </p>
        </header>

        <div className="user-grid" role="list">
          {users.map((user) => (
            <button
              key={user.id}
              type="button"
              className="user-card"
              style={{ ["--user-color" as string]: user.color }}
              onClick={() => onSelect(user)}
            >
              <span className="user-card__avatar" aria-hidden>
                {user.avatar}
              </span>
              <span className="user-card__name">{user.name}</span>
              <span className="user-card__role">{ROLE_LABELS[user.role]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
