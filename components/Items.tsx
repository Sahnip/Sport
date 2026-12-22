"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { db, iso } from "@/lib/supabase";

export type Kind = "session" | "exercise" | "recipe" | "goal" | "avoid";
type Item = { id: string; user_id: string; title: string; body: string; day: string | null; tags: string[]; links: string[]; photos: string[] };
export const labels: Record<Kind, string> = { session: "Séances", exercise: "Exercices", recipe: "Recettes", goal: "Objectifs", avoid: "Indésirables" };
const cats = ["Pecs 1", "Pecs 2", "Dos 1", "Dos 2", "Jambes 1", "Jambes 2", "Épaules", "Biceps", "Triceps", "Abdos", "Mollets", "Avant-bras", "Trapèze", "Cardio 1", "Cardio 2", "Cardio 3", "Calisthénie", "Kettlebell", "Running"];
const input = "rounded-lg border border-neutral-500/30 bg-transparent px-3 py-2";
const btn = "rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white disabled:opacity-50";

export default function Items({ kind, rid, uid, names }: { kind: Kind; rid: string; uid: string; names: Record<string, string> }) {
  const [list, setList] = useState<Item[]>([]);
  const [exercises, setExercises] = useState<Item[]>([]);
  const [view, setView] = useState<Item | null>(null);
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const q = (k: Kind) => db.from("items").select("*").eq("room_id", rid).eq("kind", k).order("day", { ascending: false }).order("created_at", { ascending: false });
    const { data, error } = await q(kind);
    if (error) return setMsg(error.message);
    setList(data);
    if (kind === "session") setExercises((await q("exercise")).data ?? []);
    const paths = (data as Item[]).flatMap((i) => i.photos);
    if (paths.length) {
      const signed = await db.storage.from("photos").createSignedUrls(paths, 3600);
      setUrls(Object.fromEntries((signed.data ?? []).map((s) => [s.path, s.signedUrl])));
    }
  }, [kind, rid]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const custom = String(f.get("custom") ?? "").trim();
    const tags = [...(f.getAll("tags") as string[]), ...(custom ? [custom] : [])];
    if (tags.length > 4) return setMsg("4 catégories maximum.");
    setBusy(true);
    const photos = [...(edit?.photos ?? [])];
    for (const file of f.getAll("files") as File[]) {
      if (!file.size) continue;
      const path = `${rid}/${uid}/${crypto.randomUUID()}`;
      const { error } = await db.storage.from("photos").upload(path, file);
      if (error) { setBusy(false); return setMsg(error.message); }
      photos.push(path);
    }
    const row = { title: String(f.get("title")).trim(), body: String(f.get("body")), day: String(f.get("day") ?? "") || null, tags, links: f.getAll("links") as string[], photos };
    const { error } = edit?.id ? await db.from("items").update(row).eq("id", edit.id) : await db.from("items").insert({ ...row, kind, room_id: rid });
    setBusy(false);
    if (error) return setMsg(error.message);
    setEdit(null);
    setMsg("");
    load();
  }
  async function remove(item: Item) {
    if (!confirm("Supprimer ?")) return;
    const { error } = await db.from("items").delete().eq("id", item.id);
    if (error) return setMsg(error.message);
    if (item.photos.length) await db.storage.from("photos").remove(item.photos);
    setView(null);
    load();
  }
  const allTags = [...new Set([...cats, ...list.flatMap((i) => i.tags)])];
  const modal = (close: () => void) => ({
    ref: (d: HTMLDialogElement | null) => { if (d && !d.open) d.showModal(); },
    onClose: close,
    onClick: (e: React.MouseEvent) => { if (e.target === e.currentTarget) close(); },
    className: "w-[min(92vw,32rem)] rounded-2xl border border-neutral-500/30",
  });

  return (
    <section>
      <div className="mb-4 flex items-center">
        <h2 className="mr-auto text-xl font-semibold">{labels[kind]}</h2>
        <button className={btn} onClick={() => setEdit(kind === "session" ? { day: iso(new Date()) } : {})}>+ Ajouter</button>
      </div>
      {msg && <p className="mb-2 text-sm text-red-500">{msg}</p>}
      {!list.length && <p className="opacity-60">Rien pour le moment.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((i) => (
          <button key={i.id} onClick={() => setView(i)} className="rounded-2xl border border-neutral-500/20 p-4 text-left shadow-sm">
            <b>{i.title}</b>
            <p className="text-xs opacity-60">{[i.day, names[i.user_id]].filter(Boolean).join(" · ")}</p>
            <p className="mt-1 text-sm text-emerald-500">{i.tags.join(", ")}</p>
          </button>
        ))}
      </div>
      {view && (
        <dialog {...modal(() => setView(null))}>
          <div className="space-y-3 p-5">
            <div className="flex"><h3 className="mr-auto text-lg font-bold">{view.title}</h3><button onClick={() => setView(null)} aria-label="Fermer">✕</button></div>
            <p className="text-sm opacity-60">{[view.day, names[view.user_id], view.tags.join(", ")].filter(Boolean).join(" · ")}</p>
            <p className="whitespace-pre-wrap">{view.body}</p>
            <ul className="list-disc pl-5">{exercises.filter((x) => view.links.includes(x.id)).map((x) => <li key={x.id}>{x.title}</li>)}</ul>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {view.photos.map((p) => <img key={p} src={urls[p]} alt={view.title} className="rounded-lg" />)}
            {view.user_id === uid && <div className="flex gap-3">
              <button className={btn} onClick={() => { setEdit(view); setView(null); }}>Modifier</button>
              <button className="text-red-500" onClick={() => remove(view)}>Supprimer</button>
            </div>}
          </div>
        </dialog>
      )}
      {edit && (
        <dialog {...modal(() => setEdit(null))}>
          <form onSubmit={save} className="flex flex-col gap-3 p-5">
            <button type="button" className="self-end" onClick={() => setEdit(null)} aria-label="Fermer">✕</button>
            <input name="title" required maxLength={100} placeholder="Titre" defaultValue={edit.title} className={input} />
            {(kind === "session" || kind === "goal") && <input type="date" name="day" defaultValue={edit.day ?? ""} className={input} />}
            <textarea name="body" rows={6} maxLength={5000} placeholder="Description, blocs de texte, notes" defaultValue={edit.body} className={input} />
            {kind === "session" && <>
              <div className="flex max-h-32 flex-wrap gap-2 overflow-auto text-sm">
                {allTags.map((t) => <label key={t}><input type="checkbox" name="tags" value={t} defaultChecked={edit.tags?.includes(t)} /> {t}</label>)}
              </div>
              <input name="custom" placeholder="Catégorie personnalisée" maxLength={30} className={input} />
              <div className="flex max-h-32 flex-col overflow-auto text-sm">
                {exercises.map((x) => <label key={x.id}><input type="checkbox" name="links" value={x.id} defaultChecked={edit.links?.includes(x.id)} /> {x.title}</label>)}
              </div>
            </>}
            {(kind === "exercise" || kind === "recipe") && <input type="file" name="files" multiple accept="image/jpeg,image/png,image/webp" />}
            {msg && <p className="text-sm text-red-500">{msg}</p>}
            <button className={btn} disabled={busy}>{busy ? "Envoi…" : "Enregistrer"}</button>
          </form>
        </dialog>
      )}
    </section>
  );
}
