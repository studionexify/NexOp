import { useState } from "preact/hooks";
import { createOwner } from "../data/auth";

/** Shown once, on the first run. The owner creates the first login; other logins are added later in Settings → Team & users. */
export function OwnerSetup() {
  const [name, setName] = useState(""), [email, setEmail] = useState(""), [p1, setP1] = useState(""), [p2, setP2] = useState(""), [msg, setMsg] = useState("");
  const submit = (e: Event) => { e.preventDefault(); const err = createOwner(name, email, p1, p2); if (err) setMsg(err); };
  const input = "w-full h-11 px-3 rounded-2xl bg-c1 text-c4 text-[15px] outline-none focus:ring-2 focus:ring-c2";
  return (
    <main class="min-h-dvh grid place-items-center bg-canvas px-4">
      <form onSubmit={submit} class="w-full max-w-[340px] grid gap-3">
        <h1 class="t-title text-center mb-2">Welcome to Emerald</h1>
        <p class="t-meta text-center">Create the owner login. You do this once on this computer. You can add other people later in Settings → Team & users.</p>
        <label class="grid gap-1"><span class="t-meta">Your name</span><input class={input} autocomplete="name" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} required /></label>
        <label class="grid gap-1"><span class="t-meta">Email (your login name)</span><input class={input} type="email" autocomplete="username" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} required /></label>
        <label class="grid gap-1"><span class="t-meta">Password (8 or more characters)</span><input class={input} type="password" autocomplete="new-password" value={p1} onInput={(e) => setP1((e.target as HTMLInputElement).value)} required /></label>
        <label class="grid gap-1"><span class="t-meta">Password again</span><input class={input} type="password" autocomplete="new-password" value={p2} onInput={(e) => setP2((e.target as HTMLInputElement).value)} required /></label>
        <button class="h-11 rounded-2xl bg-c4 text-c0 font-semibold text-[15px] mt-1">Create owner login</button>
        <p class="t-meta text-center min-h-4" role="status">{msg}</p>
      </form>
    </main>
  );
}
