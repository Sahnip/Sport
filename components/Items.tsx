"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { db, iso } from "@/lib/supabase";

export type Kind = "session" | "template" | "exercise" | "recipe" | "goal" | "avoid";
type SetRow = { x: string; s: number | null; r: number | null; kg: number | null };
type Item = { id: string; kind: Kind; user_id: string; title: string; body: string; day: string | null; tags: string[]; links: string[]; photos: string[]; sets: SetRow[] };
type RecipeDetails = { prepTime: string; servings: string; ingredients: string; instructions: string };
export const labels: Record<Kind, string> = { session: "Séances", template: "Séances types", exercise: "Exercices", recipe: "Recettes", goal: "Objectifs", avoid: "Indésirables" };
const groups = ["Dos", "Pecs", "Jambes", "Épaules", "Bras", "Abdos", "Cardio"];
const cats = ["Pecs 1", "Pecs 2", "Dos 1", "Dos 2", "Jambes 1", "Jambes 2", "Épaules", "Biceps", "Triceps", "Abdos", "Mollets", "Avant-bras", "Trapèze", "Cardio 1", "Cardio 2", "Cardio 3", "Calisthénie", "Kettlebell", "Running"];
const input = "rounded-lg border border-neutral-500/30 bg-transparent px-3 py-2";
const small = "w-16 rounded border border-neutral-500/30 bg-transparent px-1 py-1";
const btn = "rounded-lg bg-emerald-600 px-4 py-2 font-medium text-white disabled:opacity-50";
const setText = (v?: SetRow) => v ? [[v.s, v.r].filter((n) => n != null).join(" × "), v.kg != null ? `${v.kg} kg` : ""].filter(Boolean).join(" @ ") : "";
const recipePrefix = "repere-recipe-v1:";
const emptyRecipe: RecipeDetails = { prepTime: "", servings: "", ingredients: "", instructions: "" };

function getRecipeDetails(body: string): RecipeDetails {
  if (!body.startsWith(recipePrefix)) return { ...emptyRecipe, instructions: body };
  try {
    const details: unknown = JSON.parse(body.slice(recipePrefix.length));
    if (details && typeof details === "object") {
      return {
        prepTime: typeof (details as RecipeDetails).prepTime === "string" ? (details as RecipeDetails).prepTime : "",
        servings: typeof (details as RecipeDetails).servings === "string" ? (details as RecipeDetails).servings : "",
        ingredients: typeof (details as RecipeDetails).ingredients === "string" ? (details as RecipeDetails).ingredients : "",
        instructions: typeof (details as RecipeDetails).instructions === "string" ? (details as RecipeDetails).instructions : "",
      };
    }
  } catch {
    return { ...emptyRecipe, instructions: body };
  }
  return { ...emptyRecipe, instructions: body };
}

export default function Items({ kind, rid, uid, names, widget }: { widget?: "today" | "recent" | "recipes"; kind: Kind; rid: string; uid: string; names: Record<string, string> }) {
  const [list, setList] = useState<Item[]>([]);
  const [exercises, setExercises] = useState<Item[]>([]);
  const [view, setView] = useState<Item | null>(null);
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [folder, setFolder] = useState("");
  const [find, setFind] = useState("");
  const isPlan = kind === "session" || kind === "template";

  const load = useCallback(async () => {
    const q = (k: Kind) => db.from("items").select("*").eq("room_id", rid).eq("kind", k).order("day", { ascending: false }).order("created_at", { ascending: false });
    const { data, error } = await q(kind);
    if (error) return setMsg(error.message);
    setList(data);
    if (kind === "session" || kind === "template") setExercises([...((await q("exercise")).data ?? []), ...((await q("recipe")).data ?? [])]);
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
    const links = f.getAll("links") as string[];
    const num = (name: string) => { const v = f.get(name); return v ? Number(v) : null; };
    const sets = links
      .map((x) => ({ x, s: num(`s:${x}`), r: num(`r:${x}`), kg: num(`kg:${x}`) }))
      .filter((v) => v.s != null || v.r != null || v.kg != null);
    const recipe = kind === "recipe" ? {
      prepTime: String(f.get("prepTime") ?? ""),
      servings: String(f.get("servings") ?? ""),
      ingredients: String(f.get("ingredients") ?? "").trim(),
      instructions: String(f.get("instructions") ?? "").trim(),
    } : null;
    const row = { title: String(f.get("title")).trim(), body: recipe ? `${recipePrefix}${JSON.stringify(recipe)}` : String(f.get("body") ?? ""), day: String(f.get("day") ?? "") || null, tags, links, photos, sets };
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
  async function copy(item: Item, as: "session" | "template") {
    const { error } = await db.from("items").insert({ kind: as, room_id: rid, title: item.title, body: item.body, tags: item.tags, links: item.links, sets: item.sets, day: as === "session" ? iso(new Date()) : null });
    setView(null);
    setMsg(error ? error.message : as === "session" ? "Séance ajoutée aujourd’hui." : "Séance type enregistrée.");
    load();
  }
  // cocher une catégorie (ex. Jambes 1) coche les exercices du groupe (Jambes)
  function autoCheck(e: React.ChangeEvent<HTMLInputElement>) {
    if (!e.target.checked) return;
    const group = e.target.value.replace(/ \d+$/, "");
    for (const x of exercises.filter((x) => x.tags[0] === group))
      e.target.form?.querySelectorAll<HTMLInputElement>(`input[name=links][value="${x.id}"]`).forEach((c) => (c.checked = true));
  }
  function open(item: Partial<Item>) {
    setFind("");
    setMsg("");
    setEdit(item);
  }
  const folders = [...new Set([...groups, ...list.map((i) => i.tags[0] ?? "Sans catégorie")])];
  const inFolder = (i: Item) => (i.tags[0] ?? "Sans catégorie") === folder;
  const today = iso(new Date());
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = iso(tomorrowDate);
  const upcomingSessions = list.filter((item) => item.day && item.day >= today).sort((a, b) => (a.day ?? "").localeCompare(b.day ?? ""));
  const shown = widget === "today"
    ? upcomingSessions.slice(0, 1)
    : widget === "recent"
      ? list.slice(0, 5)
      : widget === "recipes"
        ? list.filter((item) => item.day === today || item.day === tomorrow)
        : kind === "exercise"
          ? list.filter(inFolder)
          : list;
  const allTags = [...new Set([...cats, ...list.flatMap((i) => i.tags)])];
  const modal = (close: () => void) => ({
    ref: (d: HTMLDialogElement | null) => { if (d && !d.open) d.showModal(); },
    onClose: close,
    onClick: (e: React.MouseEvent) => { if (e.target === e.currentTarget) close(); },
    className: "w-[min(92vw,32rem)] rounded-2xl border border-neutral-500/30",
  });

  return (
    <section className={widget ? "rounded-2xl border border-neutral-500/20 bg-[var(--background)] p-4 shadow-sm" : ""}>
      <div className="mb-4 flex items-center">
        <h2 className={`mr-auto font-semibold ${widget ? "text-base" : "text-xl"}`}>{widget === "today" ? "Prochaine séance" : widget === "recent" ? "Dernières séances" : widget === "recipes" ? "À table" : folder || labels[kind]}</h2>
        {folder && <button className="mr-3 underline" onClick={() => setFolder("")}>← Catégories</button>}
        {(!widget || widget === "today" || widget === "recipes") && <button className={`${widget ? "grid h-8 w-8 place-items-center rounded-lg border border-neutral-500/30 text-base" : btn}`} aria-label={widget ? `Ajouter ${kind === "recipe" ? "une recette" : "une séance"}` : undefined} onClick={() => open(kind === "session" ? { day: today } : widget === "recipes" ? { day: today } : folder ? { tags: [folder] } : {})}>{widget ? "+" : "+ Ajouter"}</button>}
      </div>
      {msg && <p className="mb-2 text-sm text-red-500">{msg}</p>}
      {widget === "today" && shown.length > 0 && <button onClick={() => setView(shown[0])} className="w-full rounded-xl bg-emerald-600/5 p-3 text-left hover:bg-emerald-600/10">
        <span className="text-xs opacity-60">{shown[0].day === today ? "Aujourd’hui" : shown[0].day ? new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "short" }).format(new Date(`${shown[0].day}T12:00:00`)) : ""} · {names[shown[0].user_id] ?? "Room"}</span>
        <strong className="mt-1 block text-lg">{shown[0].title}</strong>
        {shown[0].tags.length > 0 && <span className="mt-1 block truncate text-xs opacity-60">{shown[0].tags.join(" · ")}</span>}
      </button>}
      {widget === "recent" && shown.length > 0 && <div className="space-y-1">
        {shown.map((item) => <button key={item.id} onClick={() => setView(item)} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-emerald-600/5">
          <span className="truncate">{item.title}</span><span className="shrink-0 text-xs opacity-60">{item.day ?? names[item.user_id] ?? ""}</span>
        </button>)}
      </div>}
      {widget === "recipes" && <div className="grid gap-4 sm:grid-cols-2">
        {[["Aujourd’hui", today], ["Demain", tomorrow]].map(([label, day]) => {
          const recipes = shown.filter((item) => item.day === day);
          return <div key={day} className="min-w-0">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide opacity-60">{label}</h3>
            {recipes.length ? <ul className="space-y-1.5">
              {recipes.slice(0, 3).map((recipe) => <li key={recipe.id}>
                <button onClick={() => setView(recipe)} className="w-full truncate rounded-lg bg-emerald-600/5 px-3 py-2 text-left text-sm hover:bg-emerald-600/10">{recipe.title}</button>
              </li>)}
              {recipes.length > 3 && <li className="px-3 text-xs opacity-60">+{recipes.length - 3} autres</li>}
            </ul> : <p className="rounded-lg border border-dashed border-neutral-500/30 px-3 py-2 text-xs opacity-60">Aucun plat planifié</p>}
          </div>;
        })}
      </div>}
      {widget === "today" && !shown.length && <p className="text-sm opacity-60">Aucune séance à venir. Ajoute une séance pour planifier ton prochain entraînement.</p>}
      {kind === "exercise" && !folder && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {folders.map((f) => <button key={f} onClick={() => setFolder(f)} className="rounded-lg border border-neutral-500/20 p-4 text-left"><b>{f}</b><p className="text-xs opacity-60">{list.filter((i) => (i.tags[0] ?? "Sans catégorie") === f).length} exercice(s)</p></button>)}
      </div>}
      {!widget && !shown.length && (kind !== "exercise" || folder) && <p className="opacity-60">Rien pour le moment.</p>}
      {!widget && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(kind !== "exercise" || folder) && shown.map((i) => (
          <button key={i.id} onClick={() => setView(i)} className="rounded-2xl border border-neutral-500/20 p-4 text-left shadow-sm">
            <b>{i.title}</b>
            <p className="text-xs opacity-60">{[i.day, names[i.user_id]].filter(Boolean).join(" · ")}</p>
            <p className="mt-1 text-sm text-emerald-500">{i.tags.join(", ")}</p>
          </button>
        ))}
      </div>}
      {view && (
        <dialog {...modal(() => setView(null))}>
          <div className="space-y-3 p-5">
            <div className="flex"><h3 className="mr-auto text-lg font-bold">{view.title}</h3><button onClick={() => setView(null)} aria-label="Fermer">✕</button></div>
            <p className="text-sm opacity-60">{[view.day, names[view.user_id], view.tags.join(", ")].filter(Boolean).join(" · ")}</p>
            {view.kind === "recipe" ? <RecipePreview details={getRecipeDetails(view.body)} /> : <p className="whitespace-pre-wrap">{view.body}</p>}
            <ul className="list-disc pl-5">{exercises.filter((x) => view.links.includes(x.id)).map((x) => <li key={x.id}>{x.title} <span className="opacity-60">{setText(view.sets?.find((v) => v.x === x.id))}</span></li>)}</ul>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {view.photos.map((p) => <img key={p} src={urls[p]} alt={view.title} className="rounded-lg" />)}
            {isPlan && <div className="flex gap-3">
              <button className={btn} onClick={() => copy(view, "session")}>Faire aujourd’hui</button>
              {kind === "session" && <button className="underline" onClick={() => copy(view, "template")}>Enregistrer comme type</button>}
            </div>}
            {view.user_id === uid && <div className="flex gap-3">
              <button className={btn} onClick={() => { open(view); setView(null); }}>Modifier</button>
              <button className="text-red-500" onClick={() => remove(view)}>Supprimer</button>
            </div>}
          </div>
        </dialog>
      )}
      {edit && (
        <dialog {...modal(() => setEdit(null))}>
          <form onSubmit={save} className="flex flex-col gap-3 p-5">
            <button type="button" className="self-end" onClick={() => setEdit(null)} aria-label="Fermer">✕</button>
            <input name="title" required maxLength={100} placeholder={kind === "recipe" ? "Nom du plat" : kind === "exercise" ? "Nom de l’exercice" : "Titre"} defaultValue={edit.title} className={input} />
            {(kind === "session" || kind === "goal" || kind === "recipe") && <label className="flex flex-col gap-1 text-sm">{kind === "recipe" ? "À planifier pour" : kind === "session" ? "Date de la séance" : "Date cible"}<input type="date" name="day" defaultValue={edit.day ?? ""} className={input} /></label>}
            {kind === "recipe" ? (() => {
              const details = getRecipeDetails(edit.body ?? "");
              return <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1 text-sm">Préparation (min)<input type="number" name="prepTime" min={1} max={1440} placeholder="25" defaultValue={details.prepTime} className={input} /></label>
                  <label className="flex flex-col gap-1 text-sm">Portions<input type="number" name="servings" min={1} max={50} placeholder="2" defaultValue={details.servings} className={input} /></label>
                </div>
                <label className="flex flex-col gap-1 text-sm">Ingrédients<textarea name="ingredients" rows={4} maxLength={3000} placeholder={"Un ingrédient par ligne\\nEx. 150 g de lentilles"} defaultValue={details.ingredients} className={input} /></label>
                <label className="flex flex-col gap-1 text-sm">Préparation<textarea name="instructions" rows={4} maxLength={5000} placeholder="Étapes de préparation" defaultValue={details.instructions} className={input} /></label>
              </>;
            })() : <textarea name="body" rows={6} maxLength={5000} placeholder={kind === "session" ? "Objectif, échauffement et consignes" : "Description, conseils et notes"} defaultValue={edit.body} className={input} />}
            {kind === "exercise" && <>
              <input name="custom" list="groups" required maxLength={30} placeholder="Catégorie (Dos, Jambes…)" defaultValue={edit.tags?.[0]} className={input} />
              <datalist id="groups">{folders.map((f) => <option key={f} value={f} />)}</datalist>
            </>}
            {isPlan && <>
              <div className="flex max-h-32 flex-wrap gap-2 overflow-auto text-sm">
                {allTags.map((t) => <label key={t}><input type="checkbox" name="tags" value={t} onChange={autoCheck} defaultChecked={edit.tags?.includes(t)} /> {t}</label>)}
              </div>
              <input name="custom" placeholder="Catégorie personnalisée" maxLength={30} className={input} />
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder="Rechercher un exercice" aria-label="Rechercher un exercice" className={input} />
              <div className="max-h-56 overflow-auto text-sm">
                {exercises.map((x) => {
                  const v = edit.sets?.find((s) => s.x === x.id);
                  return (
                    <div key={x.id} hidden={!x.title.toLowerCase().includes(find.toLowerCase())} className="border-b border-neutral-500/20 py-2">
                      <label><input type="checkbox" name="links" value={x.id} defaultChecked={edit.links?.includes(x.id)} /> {x.title}</label>
                      {x.kind === "exercise" && <div className="mt-1 flex gap-2">
                        <input type="number" name={`s:${x.id}`} min={1} max={99} placeholder="Séries" aria-label={`Séries, ${x.title}`} defaultValue={v?.s ?? ""} className={small} />
                        <input type="number" name={`r:${x.id}`} min={1} max={999} placeholder="Reps" aria-label={`Répétitions, ${x.title}`} defaultValue={v?.r ?? ""} className={small} />
                        <input type="number" name={`kg:${x.id}`} min={0} max={999} step="any" placeholder="kg" aria-label={`Charge en kg, ${x.title}`} defaultValue={v?.kg ?? ""} className={small} />
                      </div>}
                    </div>
                  );
                })}
              </div>
              <p className="text-xs opacity-60">Les séries, répétitions et charges sont enregistrées pour les exercices cochés.</p>
            </>}
            {(kind === "exercise" || kind === "recipe") && <label className="flex flex-col gap-1 text-sm">{kind === "recipe" ? "Photos du plat" : "Illustration de l’exercice"}<input type="file" name="files" multiple accept="image/jpeg,image/png,image/webp" className="text-sm" /></label>}
            {msg && <p className="text-sm text-red-500">{msg}</p>}
            <button className={btn} disabled={busy}>{busy ? "Envoi…" : "Enregistrer"}</button>
          </form>
        </dialog>
      )}
    </section>
  );
}

function RecipePreview({ details }: { details: RecipeDetails }) {
  return <div className="space-y-3">
    {(details.prepTime || details.servings) && <p className="text-sm opacity-60">{[
      details.prepTime && `${details.prepTime} min`,
      details.servings && `${details.servings} portion${details.servings === "1" ? "" : "s"}`,
    ].filter(Boolean).join(" · ")}</p>}
    {details.ingredients && <div><h4 className="mb-1 font-semibold">Ingrédients</h4><p className="whitespace-pre-wrap text-sm">{details.ingredients}</p></div>}
    {details.instructions && <div><h4 className="mb-1 font-semibold">Préparation</h4><p className="whitespace-pre-wrap text-sm">{details.instructions}</p></div>}
  </div>;
}
