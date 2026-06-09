import { useEffect, useState } from "react";
import { IconRadio } from "./Icons";
import { fetchSpotifyConfig } from "../lib/spotifyApi";
import { fetchSpotifyLoginUrl } from "../lib/auth";

type EmailLoginProps = {
  onLogin: (email: string, password: string) => Promise<void>;
};

export function EmailLogin({ onLogin }: EmailLoginProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [spotifyReady, setSpotifyReady] = useState(false);
  const [showStaffLogin, setShowStaffLogin] = useState(false);

  useEffect(() => {
    void fetchSpotifyConfig().then((c) => setSpotifyReady(c.configured));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await onLogin(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prihlásenie zlyhalo");
    } finally {
      setLoading(false);
    }
  };

  const loginWithSpotify = async () => {
    setError(null);
    setLoading(true);
    try {
      const url = await fetchSpotifyLoginUrl();
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Spotify nie je pripravené");
      setLoading(false);
    }
  };

  return (
    <div className="user-screen">
      <div className="ambient" aria-hidden />
      <div className="user-screen__inner user-screen__inner--narrow">
        <header className="user-screen__header">
          <span className="user-screen__logo" aria-hidden>
            <IconRadio size={32} />
          </span>
          <h1 className="user-screen__title">Webové Rádio</h1>
          <p className="user-screen__subtitle">
            Prihláste sa cez Spotify Premium — playlisty, hlášky a reklamy na jednej stránke
          </p>
        </header>

        {spotifyReady && (
          <div className="login-form login-form--spotify-first">
            <button
              type="button"
              className="login-form__spotify"
              disabled={loading}
              onClick={() => void loginWithSpotify()}
            >
              Prihlásiť sa cez Spotify
            </button>
            <p className="login-form__hint">
              Potrebujete Spotify Premium. Po prihlásení ostanete na webrádiu.
            </p>
            {!showStaffLogin && error && (
              <p className="login-form__error" role="alert">
                {error}
              </p>
            )}
          </div>
        )}

        {!spotifyReady && (
          <p className="login-form__hint login-form__hint--warn">
            Spotify login ešte nie je nakonfigurovaný na serveri — použite e-mail personálu.
          </p>
        )}

        <div className="login-form__divider">
          <span>{spotifyReady ? "alebo personál" : "Prihlásenie personálu"}</span>
        </div>

        {!showStaffLogin && spotifyReady ? (
          <button
            type="button"
            className="login-form__link-btn"
            onClick={() => setShowStaffLogin(true)}
          >
            E-mail a heslo (recepcia / admin)
          </button>
        ) : (
          <form className="login-form" onSubmit={handleSubmit}>
            <label className="login-form__field">
              <span>E-mail</span>
              <input
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                placeholder="meno@firma.sk"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                disabled={loading}
              />
            </label>

            <label className="login-form__field">
              <span>Heslo</span>
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
              />
            </label>

            {error && (
              <p className="login-form__error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="login-form__submit" disabled={loading}>
              {loading ? "Prihlasujem…" : "Prihlásiť sa e-mailom"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
