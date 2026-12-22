"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { db, iso } from "@/lib/supabase";
import Items, { labels, type Kind } from "@/components/Items";

type Room = { id: string; name: string; owner_id: string };
type Member = { user_id: string; profiles: { name: string } };
type Att = { user_id: string; attendance_date: string };
const card = "rounded-2xl border border-neutral-500/20 p-5 shadow-sm";
const input = "rounded-lg border border-neutral-500/30 bg-transparent px-3 py-2";
const btn = "rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white disabled:opacity-50";
const colors = ["#10b981", "#6366f1", "#f59e0b", "#ef4444", "#06b6d4", "#d946ef"];

export default function Home() {
  const [session, setSession] = useState<Session | null | undefined>();
  useEffect(() => {
    const invite = new URLSearchParams(location.search).get("invite");
    if (invite) localStorage.setItem("invite", invite);
    db.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = db.auth.onAuthStateChange((_, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <p className="p-8">Chargement…</p>;
  return session ? <Dashboard uid={session.user.id} /> : <Auth />;
}

function Auth() {
  const [signup, setSignup] = useState(false);
  const [msg, setMsg] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const { data, error } = signup
      ? await db.auth.signUp({ email: f.email, password: f.password, options: { data: { name: f.name }, emailRedirectTo: location.origin } })
      : await db.auth.signInWithPassword({ email: f.email, password: f.password });
    setMsg(error?.message ?? (data.session ? "" : "Vérifiez vos e-mails pour confirmer."));
  }
  return (
    <main className="mx-auto mt-20 max-w-sm p-4">
      <form onSubmit={submit} className={`${card} flex flex-col gap-3`}>
        <h1 className="text-2xl font-bold">Suivi de progression</h1>
        {signup && <input name="name" placeholder="Nom" required maxLength={60} className={input} />}
        <input name="email" type="email" placeholder="E-mail" required className={input} />
        <input name="password" type="password" placeholder="Mot de passe" required minLength={8} className={input} />
        <button className={btn}>{signup ? "Créer un compte" : "Se connecter"}</button>
        <button type="button" onClick={() => setSignup(!signup)} className="text-sm underline">{signup ? "J’ai déjà un compte" : "S’inscrire"}</button>
        <p className="text-sm">{msg}</p>
      </form>
    </main>
  );
}

function Dashboard({ uid }: { uid: string }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [rid, setRid] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [att, setAtt] = useState<Att[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [range, setRange] = useState(30);
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState<Kind | "home">("home");
  const [who, setWho] = useState(uid);
  const [copied, setCopied] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHidden(JSON.parse(localStorage.getItem("hidden") ?? "[]"));
    document.documentElement.dataset.theme = localStorage.getItem("theme") ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }, []);
  function theme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("theme", next);
  }
  function toggleWidget(w: string) {
    const next = hidden.includes(w) ? hidden.filter((h) => h !== w) : [...hidden, w];
    setHidden(next);
    localStorage.setItem("hidden", JSON.stringify(next));
  }
  async function quit() {
    if (!confirm(owner ? "Supprimer la Room et toutes ses données ?" : "Quitter la Room ? Vos données y seront supprimées.")) return;
    const { error } = owner ? await db.from("rooms").delete().eq("id", rid) : await db.from("room_members").delete().match({ room_id: rid, user_id: uid });
    if (error) return setMsg(error.message);
    setRid("");
    loadRooms();
  }
  const names = Object.fromEntries(members.map((m) => [m.user_id, m.profiles.name]));
  const viewed = members.some((m) => m.user_id === who) ? who : uid;
  const room = rooms.find((r) => r.id === rid);
  const owner = room?.owner_id === uid;

  const loadRooms = useCallback(async (select?: string) => {
    const { data, error } = await db.from("rooms").select("id,name,owner_id").order("created_at");
    if (error) return setMsg(error.message);
    setRooms(data);
    setRid((c) => select ?? (c || (data[0]?.id ?? "")));
  }, []);

  const load = useCallback(async () => {
    if (!rid) return;
    const m = await db.from("room_members").select("user_id,profiles(name)").eq("room_id", rid).order("joined_at");
    const all: Att[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("attendance").select("user_id,attendance_date").eq("room_id", rid).order("attendance_date").order("user_id").range(from, from + 999);
      if (error) return setMsg(error.message);
      all.push(...data);
      if (data.length < 1000) break;
    }
    setMembers((m.data ?? []) as unknown as Member[]);
    setAtt(all);
  }, [rid]);

  useEffect(() => {
    (async () => {
      const token = localStorage.getItem("invite");
      if (!token) return loadRooms();
      localStorage.removeItem("invite");
      history.replaceState(null, "", "/");
      const { data, error } = await db.rpc("join_room", { t: token });
      if (error) setMsg(error.message);
      await loadRooms(data ?? undefined);
    })();
  }, [loadRooms]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get("name")).trim();
    if (!name) return;
    const { data, error } = await db.from("rooms").insert({ name }).select("id").single();
    if (error) return setMsg(error.message);
    form.reset();
    loadRooms(data.id);
  }
  async function invite() {
    const { data, error } = await db.from("invitations").insert({ room_id: rid }).select("token").single();
    if (error) return setMsg(error.message);
    const url = `${location.origin}/?invite=${data.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMsg(`Copiez ce lien (7 jours) : ${url}`);
    }
  }
  async function toggle(date: string) {
    const on = att.some((a) => a.user_id === uid && a.attendance_date === date);
    const { error } = on
      ? await db.from("attendance").delete().match({ room_id: rid, user_id: uid, attendance_date: date })
      : await db.from("attendance").insert({ room_id: rid, attendance_date: date });
    if (error) setMsg(error.message);
    load();
  }
  async function remove(id: string) {
    if (!confirm("Retirer ce membre ? Ses présences seront supprimées.")) return;
    const { error } = await db.from("room_members").delete().match({ room_id: rid, user_id: id });
    if (error) setMsg(error.message);
    load();
  }

  const today = iso(new Date());
  const mine = new Set(att.filter((a) => a.user_id === viewed).map((a) => a.attendance_date));
  const present = att.some((a) => a.user_id === uid && a.attendance_date === today);
  const days: string[] = [];
  for (const d = new Date(year, 0, 1); d.getFullYear() === year; d.setDate(d.getDate() + 1)) days.push(iso(d));
  const pad = (new Date(year, 0, 1).getDay() + 6) % 7;
  const points = Array.from({ length: range }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - range + 1 + i);
    const date = iso(d);
    const p: Record<string, string | number> = { date: date.slice(5) };
    // cumul sur la période affichée
    const start = new Date();
    start.setDate(start.getDate() - range + 1);
    for (const m of members) p[m.user_id] = att.filter((a) => a.user_id === m.user_id && a.attendance_date >= iso(start) && a.attendance_date <= date).length;
    return p;
  });

  return (
    <div className="mx-auto flex max-w-7xl flex-col md:flex-row">
    <nav className="sticky top-0 z-10 flex bg-[var(--background)] border-b md:border-b-0 md:self-start shrink-0 gap-1 overflow-x-auto border-neutral-500/20 p-3 md:min-h-screen md:w-52 md:flex-col md:border-r">
      <b className="hidden px-3 py-2 md:block">Progression</b>
      {(["home", ...Object.keys(labels)] as (Kind | "home")[]).map((k) => <button key={k} onClick={() => setTab(k)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-left ${tab === k ? "bg-emerald-600/15 text-emerald-500" : ""}`}>{k === "home" ? "Dashboard" : labels[k]}</button>)}
    </nav>
    <main className="flex min-w-0 flex-1 flex-col gap-5 p-4">
      <header className="flex flex-wrap items-center gap-3">
        <select value={rid} onChange={(e) => setRid(e.target.value)} className={input} aria-label="Room">
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <form onSubmit={create} className="flex gap-2">
          <input name="name" placeholder="Nouvelle Room" required maxLength={60} className={input} />
          <button className={btn}>Créer</button>
        </form>
        <button onClick={theme} className={`${input} ml-auto`} aria-label="Changer de thème">◐ Thème</button>
        {room && <button onClick={quit} className="text-red-500">{owner ? "Supprimer la Room" : "Quitter la Room"}</button>}
        <button onClick={() => db.auth.signOut()} className="underline">Déconnexion</button>
      </header>
      {msg && <p className="break-all text-sm">{msg}</p>}
      {!room ? <p className={card}>Créez une Room ou ouvrez un lien d’invitation.</p> : tab !== "home" ? <Items key={tab + rid} kind={tab} rid={rid} uid={uid} names={names} /> : <>
        <div className="flex flex-wrap gap-2">
          {[["att", "Présences"], ["chart", "Graphique"], ["today", "Prochaine séance"], ["recipes", "Repas"], ["recent", "Dernières séances"], ["members", "Room"]].map(([w, l]) => <button key={w} onClick={() => toggleWidget(w)} aria-pressed={!hidden.includes(w)} className={`rounded-full border border-neutral-500/30 px-3 py-1 text-xs ${hidden.includes(w) ? "opacity-50" : ""}`}>{hidden.includes(w) ? "+" : "✓"} {l}</button>)}
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,.7fr)]">
          {!hidden.includes("today") && <Items key={"today" + rid} widget="today" kind="session" rid={rid} uid={uid} names={names} />}
          {!hidden.includes("recipes") && <Items key={"recipes" + rid} widget="recipes" kind="recipe" rid={rid} uid={uid} names={names} />}
        </div>
        <section className={`${card} !p-3 sm:!p-4`} hidden={hidden.includes("members")}>
          <div className="mb-2 flex items-center gap-2">
            <h2 className="mr-auto text-sm font-semibold">Dans la room</h2>
            <span className="text-xs opacity-60">{members.length} membre{members.length === 1 ? "" : "s"}</span>
            {owner && <button onClick={invite} className="rounded-lg border border-neutral-500/30 px-3 py-1.5 text-xs">{copied ? "Lien copié" : "Inviter"}</button>}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {members.map((m) => <div key={m.user_id} className="flex min-w-0 items-center gap-2 text-sm">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-[10px] font-semibold" style={{ backgroundColor: "var(--green-tint)", color: "var(--green-dark)" }}>{(names[m.user_id] ?? "M").split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</span>
              <span className="max-w-36 truncate">{m.user_id === uid ? `${names[m.user_id] ?? "Moi"} (vous)` : names[m.user_id] ?? "Membre"}</span>
              <span className="text-xs opacity-50">{att.filter((a) => a.user_id === m.user_id).length} séances</span>
              {owner && m.user_id !== uid && <button onClick={() => remove(m.user_id)} className="text-xs text-red-500" aria-label={`Retirer ${names[m.user_id] ?? "ce membre"}`}>Retirer</button>}
            </div>)}
          </div>
        </section>
        <section className={card} hidden={hidden.includes("att")}>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <button onClick={() => toggle(today)} className={btn}>{present ? "✓ Présent (annuler)" : "Je suis présent"}</button>
            <span className="text-sm">{days.filter((d) => mine.has(d)).length} présences en {year}</span>
            <div className="ml-auto flex gap-3">
              <button onClick={() => setYear(year - 1)} aria-label="Année précédente">←</button>
              <b>{year}</b>
              <button onClick={() => setYear(year + 1)} aria-label="Année suivante">→</button>
            </div>
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
            {members.map((m) => <button key={m.user_id} onClick={() => setWho(m.user_id)} className={m.user_id === viewed ? btn : input}>{m.user_id === uid ? "Moi" : m.profiles.name}</button>)}
          </div>
          <div className="overflow-x-auto pb-2">
            <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
              {Array.from({ length: pad }, (_, i) => <span key={i} />)}
              {days.map((d) => (
                <button key={d} title={d} aria-label={d} aria-pressed={mine.has(d)} disabled={d > today || viewed !== uid} onClick={() => toggle(d)}
                  className={`h-3.5 w-3.5 rounded-sm disabled:opacity-40 ${mine.has(d) ? "bg-emerald-500" : "bg-neutral-500/20"}`} />
              ))}
            </div>
          </div>
        </section>
        <section className={card} hidden={hidden.includes("chart")}>
          <div className="mb-3 flex flex-wrap gap-2">
            <h2 className="mr-auto font-semibold">Progression collective</h2>
            {[7, 30, 90, 365].map((r) => <button key={r} onClick={() => setRange(r)} className={r === range ? btn : input}>{r === 365 ? "1 an" : `${r} j`}</button>)}
          </div>
          <div className="h-72">
            <ResponsiveContainer>
              <LineChart data={points}>
                <CartesianGrid strokeOpacity={0.15} />
                <XAxis dataKey="date" minTickGap={24} />
                <YAxis allowDecimals={false} width={32} />
                <Tooltip />
                <Legend />
                {members.map((m, i) => <Line key={m.user_id} dataKey={m.user_id} name={names[m.user_id] ?? "Membre"} type="monotone" stroke={colors[i % colors.length]} strokeWidth={2.5} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} connectNulls />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
        {!hidden.includes("recent") && <Items key={"recent" + rid} widget="recent" kind="session" rid={rid} uid={uid} names={names} />}
      </>}
    </main>
    </div>
  );
}
