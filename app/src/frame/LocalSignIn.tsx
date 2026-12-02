import { useState } from "preact/hooks";
import { login } from "../data/auth";

/** Sign-in against the logins stored on this computer (created by the owner). */
export function LocalSignIn() {
  const [u, setU] = useState(""), [p, setP] = useState(""), [msg, setMsg] = useState("");
  const submit = (e: Event) => { e.preventDefault(); const err = login(u, p); if (err) setMsg(err); };
  const input = "w-full h-11 px-3 rounded-2xl bg-c1 text-c4 text-[15px] outline-none focus:ring-2 focus:ring-c2";
  return (
    <main class="min-h-dvh grid place-items-center bg-canvas px-4">
      <form onSubmit={submit} class="w-full max-w-[340px] grid gap-3">
        <h1 class="t-title text-center mb-2">Emerald</h1>
        <label class="grid gap-1"><span class="t-meta">Email</span><input class={input} type="email" autocomplete="username" autocapitalize="none" spellcheck={false} value={u} onInput={(e) => setU((e.target as HTMLInputElement).value)} required /></label>
        <label class="grid gap-1"><span class="t-meta">Password</span><input class={input} type="password" autocomplete="current-password" value={p} onInput={(e) => setP((e.target as HTMLInputElement).value)} required /></label>
        <button class="h-11 rounded-2xl bg-c4 text-c0 font-semibold text-[15px] mt-1">Sign in</button>
        <p class="t-meta text-center min-h-4" role="status">{msg}</p>
      </form>
    </main>
  );
}
