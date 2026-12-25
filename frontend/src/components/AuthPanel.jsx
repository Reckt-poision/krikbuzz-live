import { useEffect, useId, useRef, useState } from "react";
import api, { setAuthToken } from "../services/api";
import "./AuthPanel.css";

export default function AuthPanel({ onUserChange,offline=false }) {
  const [user, setUser] = useState(null);
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sessionNotice, setSessionNotice] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef(null);
  const id = useId();
  useEffect(() => {
    const open=()=>{setSignup(false);setError('');if(!dialog.current?.open)dialog.current?.showModal();};
    window.addEventListener('open-sign-in',open);
    return()=>window.removeEventListener('open-sign-in',open);
  },[]);
  useEffect(() => {
    const expired = () => { setUser(null); onUserChange?.(null); setSessionNotice("Your session expired. Please sign in again."); };
    window.addEventListener("auth-expired", expired);
    return () => window.removeEventListener("auth-expired", expired);
  }, [onUserChange]);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = { email: form.get("email"), password: form.get("password") };
    if (signup) body.name = form.get("name");
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post(`/auth/${signup ? "signup" : "login"}`, body);
      setSessionNotice("");
      setAuthToken(data.token, data.expires_in);
      setUser(data.user);
      onUserChange?.(data.user);
      event.target.reset();
      dialog.current.close();
      setSignup(false);
    } catch (failure) {
      setError(failure.response?.data?.detail || "Unable to connect. Please try again.");
    } finally { setBusy(false); }
  }

  return (
    <div className="account-panel">
      {user ? <>
        <span className="account-name">{user.name} · {user.role}</span>
        <button className="account-button" type="button" onClick={() => { setAuthToken(null); setUser(null); onUserChange?.(null); }}>Sign out</button>
      </> : <button className="account-button" type="button" onClick={() => { setError(""); dialog.current.showModal(); }}>Sign in</button>}
      {sessionNotice && <span className="session-notice" role="status">{sessionNotice}</span>}
      <dialog ref={dialog} className="auth-dialog" aria-labelledby={`${id}-title`}>
        <button className="auth-close" type="button" aria-label="Close account dialog" disabled={busy} onClick={() => dialog.current.close()}>×</button>
        <h2 id={`${id}-title`}>{signup ? "Join Krikbuzz Live" : "Welcome back"}</h2>
        <p>Sign in to your fan account. Sessions last up to one hour.</p>
        <form onSubmit={submit} key={signup ? "signup" : "login"}>
          {signup && <label htmlFor={`${id}-name`}>Name<input id={`${id}-name`} name="name" autoComplete="name" minLength={2} maxLength={80} required disabled={busy} /></label>}
          <label htmlFor={`${id}-email`}>Email<input id={`${id}-email`} name="email" type="email" autoComplete="email" maxLength={254} required disabled={busy} /></label>
          <label htmlFor={`${id}-password`}>Password<input id={`${id}-password`} name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 12 : 1} maxLength={128} required disabled={busy} /></label>
          {signup && <small>Use 12–128 characters. New accounts are fans.</small>}
          <p role="alert" className="auth-error">{error}</p>
          <button className="account-button" type="submit" disabled={busy||offline}>{busy ? "Please wait…" : signup ? "Create account" : "Sign in"}</button>
        </form>
        <button className="auth-switch" type="button" disabled={busy} onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "Already registered? Sign in" : "New here? Create an account"}</button>
        <small className="auth-session-note">Refreshing the page signs you out. Tokens stay in memory.</small>
      </dialog>
    </div>
  );
}
