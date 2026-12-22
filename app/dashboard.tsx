"use client";

import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Dumbbell,
  Flame,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Sun,
  Moon,
  Target,
  Users,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  startTransition,
} from "react";

type Category = { id: string; name: string };
type Exercise = {
  id: string;
  name: string;
  categoryId: string;
  description: string;
};
type Routine = {
  id: string;
  name: string;
  scheduledDate?: string;
  categoryIds: string[];
  exerciseIds: string[];
  mealIdeas: string[];
  notes: string;
};
type Member = { id: string; name: string; initials: string; color: string };
type CompletedSession = {
  id: string;
  routineName: string;
  completedAt: string;
  exerciseIds: string[];
  mealIdeas: string[];
};
type AppData = {
  version: 1;
  theme: "light" | "dark";
  categories: Category[];
  exercises: Exercise[];
  routines: Routine[];
  completedSessions: CompletedSession[];
  members: Member[];
  attendance: Record<string, string[]>;
  widgets: { attendance: boolean; progress: boolean; nextSession: boolean };
};
type Modal = "exercise" | "routine" | "widgets" | "members" | "confirm" | null;
type Section = "dashboard" | "sessions" | "exercises" | "room";
type ChartRange = 7 | 30 | 90 | 365;

const CURRENT_USER = "me";
const STORE_KEY = "repere-mvp-v1";

const starterCategories = [
  "Pecs 1",
  "Pecs 2",
  "Dos 1",
  "Dos 2",
  "Jambes 1",
  "Jambes 2",
  "Épaules",
  "Biceps",
  "Triceps",
  "Abdos",
  "Mollets",
  "Avant-bras",
  "Trapèze",
  "Cardio 1",
  "Cardio 2",
  "Cardio 3",
  "Calisthénie",
  "Kettlebell",
  "Running",
];

const starterMembers: Member[] = [
  { id: "me", name: "Alex Martin", initials: "AM", color: "#5bd6a0" },
  { id: "lea", name: "Léa Bernard", initials: "LB", color: "#8797ff" },
  { id: "thomas", name: "Thomas Petit", initials: "TP", color: "#f6af66" },
  { id: "ines", name: "Inès Moreau", initials: "IM", color: "#ee86b1" },
];

function makeDefaultData(): AppData {
  const categories = starterCategories.map((name) => ({
    id: name.toLowerCase().replaceAll(" ", "-"),
    name,
  }));
  const exercises: Exercise[] = [
    { id: "squat", name: "Squat", categoryId: "jambes-1", description: "Mouvement composé · quadriceps, fessiers" },
    { id: "fente", name: "Fentes marchées", categoryId: "jambes-1", description: "Unilatéral · quadriceps, fessiers" },
    { id: "corde", name: "Corde à sauter", categoryId: "cardio-1", description: "Échauffement · 3 × 60 secondes" },
    { id: "ischios", name: "Leg curl", categoryId: "jambes-1", description: "Isolation · ischio-jambiers" },
    { id: "developpe", name: "Développé couché", categoryId: "pecs-1", description: "Mouvement composé · pectoraux" },
    { id: "rowing", name: "Rowing barre", categoryId: "dos-1", description: "Mouvement composé · dos" },
    { id: "gainage", name: "Gainage", categoryId: "abdos", description: "Stabilité · 3 × 45 secondes" },
    { id: "tractions", name: "Tractions", categoryId: "dos-1", description: "Poids du corps · dos et biceps" },
  ];
  return {
    version: 1,
    theme: "light",
    categories,
    exercises,
    routines: [
      {
        id: "routine-jambes",
        name: "Jambes 1",
        scheduledDate: "",
        categoryIds: ["jambes-1"],
        exerciseIds: ["squat", "fente", "corde", "ischios"],
        mealIdeas: ["Bol protéiné après séance", "Préparer une collation"],
        notes: "Séance complète · 50 min",
      },
      {
        id: "routine-haut",
        name: "Haut du corps",
        scheduledDate: "",
        categoryIds: ["pecs-1", "dos-1"],
        exerciseIds: ["developpe", "rowing", "tractions"],
        mealIdeas: ["Déjeuner équilibré"],
        notes: "Alterner poussée et tirage",
      },
    ],
    completedSessions: [],
    members: starterMembers,
    attendance: {},
    widgets: { attendance: true, progress: true, nextSession: true },
  };
}

function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function validStoredData(value: unknown): value is AppData {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<AppData>;
  return (
    data.version === 1 &&
    (data.theme === "light" || data.theme === "dark") &&
    Array.isArray(data.categories) &&
    Array.isArray(data.exercises) &&
    Array.isArray(data.routines) &&
    Array.isArray(data.completedSessions) &&
    Array.isArray(data.members) &&
    typeof data.attendance === "object" &&
    data.attendance !== null &&
    typeof data.widgets === "object" &&
    data.widgets !== null
  );
}

const serverData = makeDefaultData();
let localSeed: AppData | null = null;
let cachedSerialized: string | null = null;
let cachedData: AppData = serverData;
let storageIssue = "";

function getLocalData(): AppData {
  try {
    const serialized = window.localStorage.getItem(STORE_KEY);
    if (serialized === null) {
      storageIssue = "";
      localSeed ??= makeDefaultData();
      return localSeed;
    }
    if (serialized === cachedSerialized) return cachedData;
    const parsed: unknown = JSON.parse(serialized);
    if (!validStoredData(parsed)) {
      storageIssue = "Les données locales sont illisibles. Les valeurs de départ sont chargées.";
      cachedSerialized = serialized;
      cachedData = makeDefaultData();
      return cachedData;
    }
    storageIssue = "";
    cachedSerialized = serialized;
    cachedData = parsed;
    return cachedData;
  } catch {
    storageIssue = "Le stockage local est indisponible. Les modifications ne seront pas conservées.";
    return localSeed ?? serverData;
  }
}

function subscribeToLocalData(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener("repere-update", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("repere-update", onChange);
  };
}

function saveLocalData(data: AppData) {
  const serialized = JSON.stringify(data);
  window.localStorage.setItem(STORE_KEY, serialized);
  cachedSerialized = serialized;
  cachedData = data;
  localSeed = data;
  storageIssue = "";
  window.dispatchEvent(new Event("repere-update"));
}

function getServerData() {
  return serverData;
}

function shortDate(key: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(new Date(`${key}T12:00:00`));
}

function mondayIndex(date: Date) {
  return (date.getDay() + 6) % 7;
}

const navItems: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Vue d’ensemble", icon: LayoutDashboard },
  { id: "sessions", label: "Séances", icon: ListChecks },
  { id: "exercises", label: "Exercices", icon: Dumbbell },
  { id: "room", label: "Ma room", icon: Users },
];

export default function Dashboard() {
  const data = useSyncExternalStore(subscribeToLocalData, getLocalData, getServerData);
  const [activeSection, setActiveSection] = useState<Section>("dashboard");
  const [activeCategory, setActiveCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [confirmAction, setConfirmAction] = useState<(() => void) | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [today, setToday] = useState("");
  const [dateLabel, setDateLabel] = useState("");
  const [year, setYear] = useState<number | null>(null);
  const [currentYear, setCurrentYear] = useState<number | null>(null);
  const [chartRange, setChartRange] = useState<ChartRange>(30);
  const [routineDraft, setRoutineDraft] = useState<Routine | null>(null);
  const [exerciseDraft, setExerciseDraft] = useState<Exercise | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const visibleError = formError || storageIssue;

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2800);
  }, []);

  useEffect(() => {
    startTransition(() => {
      const now = new Date();
      setToday(dateKey(now));
      setDateLabel(new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(now));
      setYear(now.getFullYear());
      setCurrentYear(now.getFullYear());
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = data.theme;
  }, [data.theme]);

  const members = data.members;
  const currentMember = members.find((member) => member.id === CURRENT_USER);
  const presentToday = (data.attendance[today] ?? []).includes(CURRENT_USER);
  const currentYearDates = useMemo(() => {
    if (year === null) return [];
    const start = new Date(year, 0, 1);
    const days = new Date(year + 1, 0, 0).getDate();
    const offset = mondayIndex(start);
    return Array.from({ length: Math.ceil((days + offset) / 7) * 7 }, (_, index) => {
      const date = new Date(year, 0, 1 + index - offset);
      return date.getFullYear() === year ? dateKey(date) : "";
    });
  }, [year]);
  const recentChart = useMemo(() => {
    if (!today) return [];
    const cumulative: Record<string, number> = Object.fromEntries(
      members.map((member) => [member.id, 0]),
    );
    const days = Array.from({ length: chartRange }, (_, index) => {
      const date = new Date(`${today}T12:00:00`);
      date.setDate(date.getDate() - (chartRange - 1 - index));
      const key = dateKey(date);
      const item: Record<string, string | number> = { date: shortDate(key) };
      members.forEach((member) => {
        if ((data.attendance[key] ?? []).includes(member.id)) cumulative[member.id] += 1;
        item[member.id] = cumulative[member.id];
      });
      return item;
    });
    return days;
  }, [chartRange, data.attendance, members, today]);
  const currentStreak = useMemo(() => {
    if (!today) return 0;
    let streak = 0;
    const cursor = new Date(`${today}T12:00:00`);
    if (!presentToday) cursor.setDate(cursor.getDate() - 1);
    while ((data.attendance[dateKey(cursor)] ?? []).includes(CURRENT_USER)) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }, [data.attendance, presentToday, today]);
  const thisMonthCount = today
    ? Object.entries(data.attendance).filter(
        ([key, attendees]) =>
          key.startsWith(today.slice(0, 7)) && attendees.includes(CURRENT_USER),
      ).length
    : 0;
  const activeMembersCount = members.length;
  const workoutToday =
    [...data.routines]
      .filter((routine) => routine.scheduledDate && routine.scheduledDate >= today)
      .sort((first, second) => (first.scheduledDate ?? "").localeCompare(second.scheduledDate ?? ""))[0] ??
    data.routines[0];

  const updateData = (updater: (current: AppData) => AppData) => {
    try {
      saveLocalData(updater(getLocalData()));
      setFormError("");
    } catch {
      setFormError("Impossible d’enregistrer les changements dans ce navigateur.");
    }
  };

  const startRoutine = (routine: Routine) => {
    const completedAt = new Date().toISOString();
    updateData((current) => ({
      ...current,
      attendance: currentMember && !presentToday
        ? { ...current.attendance, [today]: [...(current.attendance[today] ?? []), CURRENT_USER] }
        : current.attendance,
      completedSessions: [
        {
          id: `session-${Date.now()}`,
          routineName: routine.name,
          completedAt,
          exerciseIds: [...routine.exerciseIds],
          mealIdeas: [...routine.mealIdeas],
        },
        ...current.completedSessions,
      ].slice(0, 40),
    }));
    notify(currentMember && !presentToday ? `${routine.name} lancée · présence enregistrée` : `${routine.name} lancée`);
    selectSection("dashboard");
  };

  const toggleAttendance = () => {
    updateData((current) => {
      const attendees = current.attendance[today] ?? [];
      const updated = attendees.includes(CURRENT_USER)
        ? attendees.filter((memberId) => memberId !== CURRENT_USER)
        : [...attendees, CURRENT_USER];
      return {
        ...current,
        attendance: { ...current.attendance, [today]: updated },
      };
    });
    notify(presentToday ? "Présence annulée" : "Présence enregistrée");
  };

  const saveRoutine = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!routineDraft?.name.trim()) {
      setFormError("Donne un nom à cette séance.");
      return;
    }
    if (!routineDraft.exerciseIds.length) {
      setFormError("Ajoute au moins un exercice à la séance.");
      return;
    }
    updateData((current) => ({
      ...current,
      routines: current.routines.some((routine) => routine.id === routineDraft.id)
        ? current.routines.map((routine) =>
            routine.id === routineDraft.id ? routineDraft : routine,
          )
        : [routineDraft, ...current.routines],
    }));
    setFormError("");
    setRoutineDraft(null);
    setModal(null);
    notify("Séance enregistrée");
  };

  const saveExercise = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!exerciseDraft?.name.trim() || !exerciseDraft.categoryId) {
      setFormError("Renseigne un nom et une catégorie.");
      return;
    }
    updateData((current) => ({
      ...current,
      exercises: current.exercises.some((exercise) => exercise.id === exerciseDraft.id)
        ? current.exercises.map((exercise) =>
            exercise.id === exerciseDraft.id ? exerciseDraft : exercise,
          )
        : [exerciseDraft, ...current.exercises],
    }));
    setFormError("");
    setExerciseDraft(null);
    setModal(null);
    notify("Exercice enregistré");
  };

  const addCategory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newCategory.trim();
    if (!name) return;
    if (data.categories.some((category) => category.name.toLowerCase() === name.toLowerCase())) {
      setCategoryError("Cette catégorie existe déjà.");
      return;
    }
    const id = `custom-${Date.now()}`;
    updateData((current) => ({
      ...current,
      categories: [...current.categories, { id, name }],
    }));
    setActiveCategory(id);
    setNewCategory("");
    setCategoryError("");
    notify("Catégorie ajoutée");
  };

  const deleteExercise = (exerciseId: string) => {
    updateData((current) => ({
      ...current,
      exercises: current.exercises.filter((exercise) => exercise.id !== exerciseId),
      routines: current.routines.map((routine) => ({
        ...routine,
        exerciseIds: routine.exerciseIds.filter((id) => id !== exerciseId),
      })),
    }));
    notify("Exercice supprimé de la bibliothèque et des séances");
  };

  const deleteRoutine = (routineId: string) => {
    updateData((current) => ({
      ...current,
      routines: current.routines.filter((routine) => routine.id !== routineId),
    }));
    notify("Séance supprimée");
  };

  const toggleMember = (memberId: string) => {
    if (memberId === CURRENT_USER) {
      setConfirmText("Quitter cette room ? Tu ne verras plus sa progression partagée.");
      setConfirmAction(() => () => {
        updateData((current) => ({
          ...current,
          members: current.members.filter((member) => member.id !== CURRENT_USER),
        }));
        setModal(null);
        notify("Tu as quitté la room");
      });
      setModal("confirm");
      return;
    }
    setConfirmText("Retirer ce membre de la room ?");
    setConfirmAction(() => () => {
      updateData((current) => ({
        ...current,
        members: current.members.filter((member) => member.id !== memberId),
        attendance: Object.fromEntries(
          Object.entries(current.attendance).map(([key, attendees]) => [
            key,
            attendees.filter((id) => id !== memberId),
          ]),
        ),
      }));
      setModal(null);
      notify("Membre retiré de la room");
    });
    setModal("confirm");
  };

  const createInvite = () => {
    notify("Les invitations partageables nécessitent la configuration Supabase.");
  };

  const addRoutine = (routine?: Routine) => {
    setFormError("");
    setRoutineDraft(
      routine
        ? { ...routine, categoryIds: [...routine.categoryIds], exerciseIds: [...routine.exerciseIds] }
        : { id: `routine-${Date.now()}`, name: "", scheduledDate: "", categoryIds: [], exerciseIds: [], mealIdeas: [], notes: "" },
    );
    setModal("routine");
  };

  const addExercise = (exercise?: Exercise) => {
    setFormError("");
    setExerciseDraft(
      exercise
        ? { ...exercise }
        : {
            id: `exercise-${Date.now()}`,
            name: "",
            categoryId: data.categories[0]?.id ?? "",
            description: "",
          },
    );
    setModal("exercise");
  };

  const selectSection = (section: Section) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  const toggleWidget = (key: keyof AppData["widgets"]) => {
    updateData((current) => ({
      ...current,
      widgets: { ...current.widgets, [key]: !current.widgets[key] },
    }));
  };

  const filteredExercises = data.exercises.filter((exercise) => {
    const matchesCategory = activeCategory === "all" || exercise.categoryId === activeCategory;
    const matchesSearch = `${exercise.name} ${exercise.description}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const heatmapLabel = (key: string) => {
    if (!key) return "Hors de l’année sélectionnée";
    const count = data.attendance[key]?.length ?? 0;
    return `${new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" }).format(new Date(`${key}T12:00:00`))} · ${count} présence${count > 1 ? "s" : ""}`;
  };

  return (
    <div className={`app-shell theme-${data.theme}`}>
      {mobileMenuOpen && <button className="mobile-backdrop" aria-label="Fermer le menu" onClick={() => setMobileMenuOpen(false)} />}
      <aside className={`sidebar ${mobileMenuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Activity size={19} strokeWidth={2.5} /></div>
          <span>repère<span className="brand-dot">.</span></span>
          <button className="icon-button mobile-close" aria-label="Fermer le menu" onClick={() => setMobileMenuOpen(false)}><X size={18} /></button>
        </div>
        <div className="workspace-switcher">
          <div className="workspace-avatar">F</div>
          <div className="workspace-copy"><strong>Fit crew</strong><span>Room personnelle</span></div>
          <ChevronDown size={16} className="muted-icon" />
        </div>
        <div className="nav-caption">ESPACE</div>
        <nav className="main-nav" aria-label="Navigation principale">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} className={`nav-link ${activeSection === id ? "active" : ""}`} onClick={() => selectSection(id)}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
              {id === "sessions" && <span className="nav-count">{data.routines.length}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="upgrade-card">
            <div className="upgrade-icon"><Target size={17} /></div>
            <div><strong>Un pas à la fois.</strong><p>La régularité fait la différence.</p></div>
          </div>
          <button className="nav-link" onClick={() => setModal("widgets")}><Settings2 size={18} /><span>Personnaliser l’accueil</span></button>
          <div className="profile-row">
            <div className="avatar avatar-me">{currentMember?.initials ?? "AM"}</div>
            <div className="profile-copy"><strong>{currentMember?.name ?? "Membre"}</strong><span>Plan gratuit</span></div>
            <button className="icon-button" aria-label="Paramètres" onClick={() => selectSection("room")}><MoreHorizontal size={19} /></button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" aria-label="Ouvrir le menu" onClick={() => setMobileMenuOpen(true)}><Menu size={21} /></button>
            <span className="breadcrumb">Fit crew</span><span className="breadcrumb-slash">/</span>
            <span className="breadcrumb-current">{navItems.find((item) => item.id === activeSection)?.label}</span>
          </div>
          <div className="topbar-actions">
            <span className="storage-badge"><span />Données locales</span>
            <button className="icon-button theme-toggle" aria-label={data.theme === "light" ? "Activer le thème sombre" : "Activer le thème clair"} onClick={() => updateData((current) => ({ ...current, theme: current.theme === "light" ? "dark" : "light" }))}>
              {data.theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <button className="icon-button notification-button" aria-label="Notifications"><Bell size={18} /><span /></button>
            <div className="avatar avatar-me top-avatar">{currentMember?.initials ?? "AM"}</div>
          </div>
        </header>

        <div className="content-wrap">
          {visibleError && <div className="inline-alert" role="status">{visibleError}<button onClick={() => setFormError("")} aria-label="Fermer"><X size={15} /></button></div>}
          {!currentMember && <div className="inline-alert room-left-alert">Tu as quitté cette room. Les données restent enregistrées dans ce navigateur.<button onClick={() => { updateData((current) => ({ ...current, members: [...current.members, starterMembers[0]] })); notify("Tu as rejoint la room"); }}>Rejoindre à nouveau</button></div>}
          <div className="demo-banner"><CircleHelp size={15} /><span>Prototype local — les données sont enregistrées dans ce navigateur, sans synchronisation entre utilisateurs.</span></div>

          {activeSection === "dashboard" && (
            <>
              <section className="page-heading heading-dashboard">
                <div>
                  <p className="eyebrow">{dateLabel}</p>
                  <h1>On avance ensemble<span className="heading-period">.</span></h1>
                  <p className="page-subtitle">Un petit effort aujourd’hui, une vraie progression demain.</p>
                </div>
                <button className={`button ${presentToday ? "button-success" : "button-primary"}`} onClick={toggleAttendance} disabled={!currentMember}>
                  {presentToday ? <><Check size={17} /> Présent aujourd’hui</> : <><Plus size={17} /> Valider ma présence</>}
                </button>
              </section>

              <section className="stats-grid" aria-label="Statistiques">
                <StatCard label="Présences ce mois" value={`${thisMonthCount}`} suffix="jours" icon={<CalendarDays size={18} />} trend="+12%" trendDirection="up" />
                <StatCard label="Série actuelle" value={`${currentStreak}`} suffix={currentStreak === 1 ? "jour" : "jours"} icon={<Flame size={18} />} trend={currentStreak ? "En cours" : "À lancer"} trendDirection={currentStreak ? "up" : "neutral"} />
                <StatCard label="Séances préparées" value={`${data.routines.length}`} suffix="modèles" icon={<Dumbbell size={18} />} trend="Bibliothèque" trendDirection="neutral" />
                <StatCard label="Dans la room" value={`${activeMembersCount}`} suffix="membres" icon={<Users size={18} />} trend="En équipe" trendDirection="neutral" />
              </section>

              <section className="dashboard-grid">
                {data.widgets.attendance && (
                  <div className="panel heatmap-panel">
                    <div className="panel-header">
                      <div><h2>Régularité</h2><p>Chaque case est un jour d’entraînement partagé.</p></div>
                      <div className="year-switch"><button aria-label="Année précédente" disabled={year === null} onClick={() => setYear((value) => value === null ? value : value - 1)}><ChevronLeft size={16} /></button><strong>{year ?? "…"}</strong><button aria-label="Année suivante" disabled={year === null || currentYear === null || year >= currentYear} onClick={() => setYear((value) => value === null ? value : value + 1)}><ChevronRight size={16} /></button></div>
                    </div>
                    <div className="heatmap-scroll">
                      <div className="heatmap-layout">
                        <div className="weekday-labels"><span>Lun</span><span>Mer</span><span>Ven</span></div>
                        <div className="heatmap-grid">
                          {currentYearDates.map((key, index) => {
                            const count = key ? data.attendance[key]?.length ?? 0 : 0;
                            const level = count === 0 ? 0 : count === 1 ? 1 : count === 2 ? 2 : 3;
                            return <button key={`${key || "empty"}-${index}`} className={`heatmap-cell heat-level-${level}`} title={heatmapLabel(key)} aria-label={heatmapLabel(key)} disabled={!key || !currentMember} onClick={() => { if (!key) return; updateData((current) => { const attendees = current.attendance[key] ?? []; const next = attendees.includes(CURRENT_USER) ? attendees.filter((id) => id !== CURRENT_USER) : [...attendees, CURRENT_USER]; return { ...current, attendance: { ...current.attendance, [key]: next } }; }); }} />;
                          })}
                        </div>
                      </div>
                    </div>
                    <div className="heatmap-footer"><span>{thisMonthCount} présences ce mois-ci</span><div className="legend"><span>Moins</span><i className="heat-level-0" /><i className="heat-level-1" /><i className="heat-level-2" /><i className="heat-level-3" /><span>Plus</span></div></div>
                  </div>
                )}

                {data.widgets.progress && (
                  <div className="panel progress-panel">
                    <div className="panel-header"><div><h2>Progression du groupe</h2><p>Présences cumulées · {chartRange === 365 ? "1 an" : `${chartRange} jours`}</p></div><div className="chart-controls"><div className="range-switch" aria-label="Période du graphique">{([7, 30, 90, 365] as ChartRange[]).map((range) => <button key={range} className={chartRange === range ? "selected" : ""} onClick={() => setChartRange(range)}>{range === 365 ? "1a" : `${range}j`}</button>)}</div><button className="icon-button panel-more" aria-label="Options du graphique"><MoreHorizontal size={18} /></button></div></div>
                    <div className="chart-summary"><strong>{Object.values(data.attendance).filter((people) => people.length > 0).length}</strong><span>jours actifs cette année</span><span className="positive-change"><ArrowUpRight size={14} /> +8,4%</span></div>
                    <div className="chart-wrap">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={recentChart} margin={{ top: 12, right: 4, left: -20, bottom: 0 }}>
                          <defs>
                            {members.map((member) => <linearGradient key={member.id} id={`fill-${member.id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={member.color} stopOpacity={0.24} /><stop offset="100%" stopColor={member.color} stopOpacity={0} /></linearGradient>)}
                          </defs>
                          <CartesianGrid strokeDasharray="3 5" vertical={false} />
                          <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={10} minTickGap={20} />
                          <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                          <Tooltip />
                          {members.map((member) => <Area key={member.id} type="monotone" dataKey={member.id} name={member.name} stroke={member.color} strokeWidth={2} fill={`url(#fill-${member.id})`} activeDot={{ r: 4 }} />)}
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="chart-legend">{members.map((member) => <span key={member.id}><i style={{ backgroundColor: member.color }} />{member.name.split(" ")[0]}</span>)}</div>
                  </div>
                )}

                {data.widgets.nextSession && (
                  <div className="panel next-session-panel">
                    <div className="panel-header"><div><h2>À venir</h2><p>Ta prochaine séance enregistrée</p></div><span className="panel-icon"><Clock3 size={17} /></span></div>
                    {workoutToday ? (
                      <div className="next-session-content">
                        <div className="session-date-tag"><span className="date-dot" /> {workoutToday.scheduledDate ? `Prévue le ${shortDate(workoutToday.scheduledDate)}` : "Modèle · prêt à lancer"}</div>
                        <h3>{workoutToday.name}</h3>
                        <p>{workoutToday.notes || "Séance personnalisée"}</p>
                        <div className="session-meta"><span><Dumbbell size={15} />{workoutToday.exerciseIds.length} exercices</span><span><Clock3 size={15} />~ 50 min</span></div>
                        <button className="button button-outline full-width" onClick={() => addRoutine(workoutToday)}>Voir / modifier la séance <ArrowRight size={16} /></button>
                      </div>
                    ) : <EmptyState title="Aucune séance enregistrée" action="Créer un modèle" onClick={() => addRoutine()} />}
                  </div>
                )}

                <div className="panel quick-actions-panel">
                  <div className="panel-header"><div><h2>Accès rapide</h2><p>Continue là où tu en étais.</p></div><span className="panel-icon"><BarChart3 size={17} /></span></div>
                  <button className="quick-action" onClick={() => selectSection("sessions")}><span className="quick-icon green"><ListChecks size={17} /></span><span><strong>Mes séances</strong><small>{data.routines.length} modèles disponibles</small></span><ArrowRight size={16} /></button>
                  <button className="quick-action" onClick={() => selectSection("exercises")}><span className="quick-icon purple"><Dumbbell size={17} /></span><span><strong>Bibliothèque</strong><small>{data.exercises.length} exercices répertoriés</small></span><ArrowRight size={16} /></button>
                  <button className="quick-action" onClick={() => selectSection("room")}><span className="quick-icon orange"><Users size={17} /></span><span><strong>La room</strong><small>{activeMembersCount} membres dans l’équipe</small></span><ArrowRight size={16} /></button>
                </div>

                <div className="panel recent-sessions-panel">
                  <div className="panel-header"><div><h2>Dernières séances</h2><p>Ton historique de séances lancées.</p></div><button className="text-button" onClick={() => selectSection("sessions")}>Voir les modèles <ArrowRight size={15} /></button></div>
                  {data.completedSessions.length ? <div className="recent-session-list">{data.completedSessions.slice(0, 4).map((session) => <div className="recent-session-row" key={session.id}><span className="recent-session-icon"><Dumbbell size={16} /></span><div><strong>{session.routineName}</strong><small>{new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(session.completedAt))}</small></div><span className="recent-session-count">{session.exerciseIds.length} exos</span></div>)}</div> : <p className="history-empty">Lance un modèle pour voir apparaître tes séances ici.</p>}
                </div>
              </section>
            </>
          )}

          {activeSection === "sessions" && (
            <section className="inner-page">
              <div className="page-heading">
                <div><p className="eyebrow">BIBLIOTHÈQUE PERSONNELLE</p><h1>Mes séances<span className="heading-period">.</span></h1><p className="page-subtitle">Enregistre tes routines pour les retrouver en un instant.</p></div>
                <button className="button button-primary" onClick={() => addRoutine()}><Plus size={17} /> Nouvelle séance</button>
              </div>
              <div className="section-summary"><span><strong>{data.routines.length}</strong> modèles sauvegardés</span><span>Les séances restent modifiables après leur création.</span></div>
              {data.routines.length ? <div className="routine-grid">{data.routines.map((routine, index) => <RoutineCard key={routine.id} routine={routine} index={index} exercises={data.exercises} categories={data.categories} onEdit={() => addRoutine(routine)} onDelete={() => deleteRoutine(routine.id)} onStart={() => startRoutine(routine)} />)}</div> : <EmptyState title="Aucune séance pour le moment" action="Créer mon premier modèle" onClick={() => addRoutine()} />}
              <div className="session-history"><div className="panel-header"><div><h2>Historique</h2><p>Les dernières séances lancées depuis tes modèles.</p></div><span className="count-pill">{data.completedSessions.length}</span></div>{data.completedSessions.length ? <div className="recent-session-list">{data.completedSessions.slice(0, 8).map((session) => <div className="recent-session-row" key={session.id}><span className="recent-session-icon"><Dumbbell size={16} /></span><div><strong>{session.routineName}</strong><small>{new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(session.completedAt))}</small></div><span className="recent-session-count">{session.exerciseIds.length} exercices</span></div>)}</div> : <p className="history-empty">Aucune séance lancée. Choisis un modèle et appuie sur « Lancer ».</p>}</div>
            </section>
          )}

          {activeSection === "exercises" && (
            <section className="inner-page exercise-page">
              <div className="page-heading">
                <div><p className="eyebrow">TA BASE D’ENTRAÎNEMENT</p><h1>Exercices<span className="heading-period">.</span></h1><p className="page-subtitle">Range tes mouvements par groupe et compose tes séances.</p></div>
                <button className="button button-primary" onClick={() => addExercise()}><Plus size={17} /> Ajouter un exercice</button>
              </div>
              <div className="exercise-toolbar"><div className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un exercice…" /></div><span>{filteredExercises.length} exercices</span></div>
              <div className="exercise-layout">
                <aside className="category-panel">
                  <h3>Catégories</h3>
                  <button className={`category-link ${activeCategory === "all" ? "selected" : ""}`} onClick={() => setActiveCategory("all")}><span>Toutes</span><small>{data.exercises.length}</small></button>
                  {data.categories.map((category) => <button key={category.id} className={`category-link ${activeCategory === category.id ? "selected" : ""}`} onClick={() => setActiveCategory(category.id)}><span>{category.name}</span><small>{data.exercises.filter((exercise) => exercise.categoryId === category.id).length}</small></button>)}
                  <form className="add-category-form" onSubmit={addCategory}><label htmlFor="new-category">Nouvelle catégorie</label><div><input id="new-category" value={newCategory} onChange={(event) => { setNewCategory(event.target.value); setCategoryError(""); }} placeholder="Ex. Mobilité" maxLength={32} /><button className="small-icon-button" type="submit" aria-label="Ajouter une catégorie"><Plus size={16} /></button></div>{categoryError && <span className="field-error">{categoryError}</span>}</form>
                </aside>
                <div className="exercise-list-area">
                  <div className="exercise-grid">{filteredExercises.map((exercise) => <ExerciseCard key={exercise.id} exercise={exercise} category={data.categories.find((category) => category.id === exercise.categoryId)?.name ?? "Sans catégorie"} onEdit={() => addExercise(exercise)} onDelete={() => deleteExercise(exercise.id)} />)}</div>
                  {!filteredExercises.length && <EmptyState title="Aucun exercice trouvé" action="Ajouter un exercice" onClick={() => addExercise()} />}
                </div>
              </div>
            </section>
          )}

          {activeSection === "room" && (
            <section className="inner-page">
              <div className="page-heading">
                <div><p className="eyebrow">PROGRESSION COLLECTIVE</p><h1>Ma room<span className="heading-period">.</span></h1><p className="page-subtitle">Un espace partagé pour rester motivés, ensemble.</p></div>
                <button className="button button-primary" onClick={createInvite}><Plus size={17} /> Inviter un membre</button>
              </div>
              <div className="room-overview panel">
                <div className="room-overview-main"><div className="room-large-avatar">F</div><div><span className="room-label"><span /> ROOM PRIVÉE</span><h2>Fit crew</h2><p>Créée pour progresser ensemble · {members.length} membres</p></div></div>
                <div className="room-overview-actions">                <button className="button button-outline" onClick={createInvite}><Users size={16} /> Inviter un membre</button><button className="icon-button" aria-label="Gérer les membres" onClick={() => setModal("members")}><Settings2 size={18} /></button></div>
              </div>
              <div className="room-columns">
                <div className="panel members-panel"><div className="panel-header"><div><h2>Membres</h2><p>Les personnes qui partagent cette progression.</p></div><span className="count-pill">{members.length}</span></div>
                  <div className="member-list">{members.map((member) => <div className="member-row" key={member.id}><div className="avatar" style={{ backgroundColor: member.color }}>{member.initials}</div><div className="member-details"><strong>{member.name}{member.id === CURRENT_USER && <span className="you-tag">Vous</span>}</strong><small>{member.id === CURRENT_USER ? "Administrateur" : "Membre"} · actif récemment</small></div><div className="member-presence"><i /> Actif</div><button className="icon-button member-menu" aria-label={member.id === CURRENT_USER ? "Quitter la room" : `Retirer ${member.name}`} onClick={() => toggleMember(member.id)}>{member.id === CURRENT_USER ? <LogOut size={17} /> : <X size={17} />}</button></div>)}
                    {!members.length && <p className="empty-room">Cette room n’a plus de membres. Rejoins-la pour continuer.</p>}
                  </div>
                  <div className="members-panel-footer"><button className="text-button" onClick={() => { setModal("members"); }}>Gérer les membres <ArrowRight size={15} /></button><button className="text-button danger-text" onClick={() => toggleMember(CURRENT_USER)}><LogOut size={15} /> Quitter la room</button></div>
                </div>
                <div className="panel room-stats-panel"><div className="panel-header"><div><h2>Activité de la room</h2><p>Les derniers jours, en un coup d’œil.</p></div><span className="panel-icon"><Activity size={17} /></span></div><div className="room-stat"><span>Jours actifs cette année</span><strong>{Object.values(data.attendance).filter((attendees) => attendees.length).length}</strong></div><div className="room-stat"><span>Présences ce mois-ci</span><strong>{Object.entries(data.attendance).filter(([key, attendees]) => key.startsWith(today.slice(0, 7)) && attendees.length > 0).length}</strong></div><div className="room-stat"><span>Séances préparées</span><strong>{data.routines.length}</strong></div><div className="room-invite-note"><CheckCircle2 size={17} /><p>Invite ton équipe pour partager les prochains entraînements.</p></div></div>
              </div>
            </section>
          )}

          <footer className="app-footer"><span>repère<span className="brand-dot">.</span> · chaque séance compte.</span><span>Prototype MVP local</span></footer>
        </div>
      </main>

      {modal === "routine" && routineDraft && <Dialog title={data.routines.some((routine) => routine.id === routineDraft.id) ? "Modifier la séance" : "Nouvelle séance"} subtitle="Construis une routine que tu pourras réutiliser." onClose={() => { setModal(null); setRoutineDraft(null); setFormError(""); }}>
        <form className="modal-form" onSubmit={saveRoutine}>
          <label>Nom de la séance<input autoFocus maxLength={48} value={routineDraft.name} onChange={(event) => setRoutineDraft({ ...routineDraft, name: event.target.value })} placeholder="Ex. Jambes 1" /></label>
          <label>Date prévue<input type="date" value={routineDraft.scheduledDate ?? ""} onChange={(event) => setRoutineDraft({ ...routineDraft, scheduledDate: event.target.value })} /></label>
          <label>Notes<textarea rows={2} maxLength={180} value={routineDraft.notes} onChange={(event) => setRoutineDraft({ ...routineDraft, notes: event.target.value })} placeholder="Objectif, durée, consignes…" /></label>
          <fieldset><legend>Catégories <span>Jusqu’à 4</span></legend><div className="choice-list">{data.categories.map((category) => <label className="check-choice" key={category.id}><input type="checkbox" checked={routineDraft.categoryIds.includes(category.id)} disabled={!routineDraft.categoryIds.includes(category.id) && routineDraft.categoryIds.length >= 4} onChange={(event) => setRoutineDraft({ ...routineDraft, categoryIds: event.target.checked ? [...routineDraft.categoryIds, category.id] : routineDraft.categoryIds.filter((id) => id !== category.id) })} /><span>{category.name}</span></label>)}</div></fieldset>
          <fieldset><legend>Exercices <span>{routineDraft.exerciseIds.length} sélectionné{routineDraft.exerciseIds.length > 1 ? "s" : ""}</span></legend><div className="choice-list exercise-choice-list">{data.exercises.map((exercise) => <label className="check-choice" key={exercise.id}><input type="checkbox" checked={routineDraft.exerciseIds.includes(exercise.id)} onChange={(event) => setRoutineDraft({ ...routineDraft, exerciseIds: event.target.checked ? [...routineDraft.exerciseIds, exercise.id] : routineDraft.exerciseIds.filter((id) => id !== exercise.id) })} /><span>{exercise.name}<small>{data.categories.find((category) => category.id === exercise.categoryId)?.name}</small></span></label>)}</div></fieldset>
          <label>Idées repas / recettes<textarea rows={2} value={routineDraft.mealIdeas.join("\n")} onChange={(event) => setRoutineDraft({ ...routineDraft, mealIdeas: event.target.value.split("\n").map((item) => item.trim()).filter(Boolean) })} placeholder={"Une idée par ligne\nEx. Omelette protéinée"} /></label>
          {formError && <p className="field-error">{formError}</p>}
          <div className="modal-actions"><button type="button" className="button button-outline" onClick={() => { setModal(null); setRoutineDraft(null); }}>Annuler</button><button type="submit" className="button button-primary"><Check size={16} /> Enregistrer</button></div>
        </form>
      </Dialog>}

      {modal === "exercise" && exerciseDraft && <Dialog title={data.exercises.some((exercise) => exercise.id === exerciseDraft.id) ? "Modifier l’exercice" : "Ajouter un exercice"} subtitle="Classe-le pour le retrouver facilement dans tes séances." onClose={() => { setModal(null); setExerciseDraft(null); setFormError(""); }}>
        <form className="modal-form" onSubmit={saveExercise}>
          <label>Nom<input autoFocus maxLength={48} value={exerciseDraft.name} onChange={(event) => setExerciseDraft({ ...exerciseDraft, name: event.target.value })} placeholder="Ex. Squat goblet" /></label>
          <label>Catégorie<select value={exerciseDraft.categoryId} onChange={(event) => setExerciseDraft({ ...exerciseDraft, categoryId: event.target.value })}>{data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label>Description / notes<textarea rows={3} maxLength={240} value={exerciseDraft.description} onChange={(event) => setExerciseDraft({ ...exerciseDraft, description: event.target.value })} placeholder="Muscles sollicités, séries, conseils…" /></label>
          {formError && <p className="field-error">{formError}</p>}
          <div className="modal-actions"><button type="button" className="button button-outline" onClick={() => { setModal(null); setExerciseDraft(null); }}>Annuler</button><button type="submit" className="button button-primary"><Check size={16} /> Enregistrer</button></div>
        </form>
      </Dialog>}

      {modal === "widgets" && <Dialog title="Personnaliser l’accueil" subtitle="Choisis les cartes à afficher sur ton tableau de bord." onClose={() => setModal(null)}>
        <div className="widget-options">{([{ id: "attendance", name: "Régularité", description: "Heatmap de présence", icon: <CalendarDays size={18} /> }, { id: "progress", name: "Progression du groupe", description: "Activité des membres", icon: <BarChart3 size={18} /> }, { id: "nextSession", name: "À venir", description: "Séance enregistrée", icon: <Dumbbell size={18} /> }] as const).map((widget) => <label className="widget-option" key={widget.id}><span className="widget-option-icon">{widget.icon}</span><span><strong>{widget.name}</strong><small>{widget.description}</small></span><input type="checkbox" checked={data.widgets[widget.id]} onChange={() => toggleWidget(widget.id)} /></label>)}</div>
        <div className="modal-actions"><button className="button button-primary" onClick={() => setModal(null)}>Terminé</button></div>
      </Dialog>}

      {modal === "members" && <Dialog title="Gérer les membres" subtitle="Invite de nouvelles personnes ou quitte la room." onClose={() => setModal(null)}>
        <div className="manage-members-list">{members.map((member) => <div className="member-row" key={member.id}><div className="avatar" style={{ backgroundColor: member.color }}>{member.initials}</div><div className="member-details"><strong>{member.name}</strong><small>{member.id === CURRENT_USER ? "Vous · administrateur" : "Membre"}</small></div><button className="text-button danger-text" onClick={() => toggleMember(member.id)}>{member.id === CURRENT_USER ? "Quitter" : "Retirer"}</button></div>)}</div>
        <div className="modal-actions"><button className="button button-outline" onClick={createInvite}><Users size={16} /> Inviter un membre</button></div>
      </Dialog>}

      {modal === "confirm" && <Dialog title="Confirmer l’action" subtitle={confirmText} onClose={() => setModal(null)}><div className="modal-actions confirm-actions"><button className="button button-outline" onClick={() => setModal(null)}>Annuler</button><button className="button button-danger" onClick={() => confirmAction?.()}>Confirmer</button></div></Dialog>}
      {toast && <div className="toast-message" role="status"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  );
}

function StatCard({ label, value, suffix, icon, trend, trendDirection }: { label: string; value: string; suffix: string; icon: React.ReactNode; trend: string; trendDirection: "up" | "neutral" }) {
  return <div className="stat-card"><div className="stat-card-top"><span>{label}</span><span className="stat-icon">{icon}</span></div><div className="stat-value">{value}<small>{suffix}</small></div><div className={`stat-trend ${trendDirection === "up" ? "trend-up" : ""}`}>{trendDirection === "up" ? <ArrowUpRight size={14} /> : <Activity size={13} />}{trend}</div></div>;
}

function RoutineCard({ routine, index, exercises, categories, onEdit, onDelete, onStart }: { routine: Routine; index: number; exercises: Exercise[]; categories: Category[]; onEdit: () => void; onDelete: () => void; onStart: () => void }) {
  const colors = ["green", "purple", "orange", "blue"];
  const exerciseNames = routine.exerciseIds.map((id) => exercises.find((exercise) => exercise.id === id)?.name).filter(Boolean);
  return <article className="routine-card"><div className={`routine-card-art ${colors[index % colors.length]}`}><span className="routine-art-icon"><Dumbbell size={23} /></span><button className="icon-button routine-menu" aria-label={`Modifier ${routine.name}`} onClick={onEdit}><MoreHorizontal size={19} /></button><div className="routine-art-label">{routine.categoryIds.map((id) => categories.find((category) => category.id === id)?.name).filter(Boolean).join(" · ") || "Séance personnalisée"}</div></div><div className="routine-card-body"><div className="routine-card-title"><h3>{routine.name}</h3><span>{routine.exerciseIds.length} exos</span></div><p>{routine.notes || "Routine personnalisée à réutiliser."}</p><div className="routine-exercise-list">{exerciseNames.slice(0, 4).map((name, position) => <span key={`${name}-${position}`}>{name}</span>)}{exerciseNames.length > 4 && <span>+{exerciseNames.length - 4}</span>}</div>{routine.mealIdeas.length > 0 && <div className="recipe-note"><span>À table</span>{routine.mealIdeas[0]}{routine.mealIdeas.length > 1 && <small>+{routine.mealIdeas.length - 1}</small>}</div>}<div className="routine-card-actions"><button className="button button-primary" onClick={onStart}><Dumbbell size={15} /> Lancer</button><button className="button button-outline" onClick={onEdit}>Modifier</button><button className="icon-button delete-icon" onClick={onDelete} aria-label={`Supprimer ${routine.name}`}><X size={17} /></button></div></div></article>;
}

function ExerciseCard({ exercise, category, onEdit, onDelete }: { exercise: Exercise; category: string; onEdit: () => void; onDelete: () => void }) {
  return <article className="exercise-card"><div className="exercise-card-top"><span className="exercise-card-icon"><Dumbbell size={19} /></span><div className="exercise-actions"><button className="icon-button" aria-label={`Modifier ${exercise.name}`} onClick={onEdit}><Settings2 size={16} /></button><button className="icon-button" aria-label={`Supprimer ${exercise.name}`} onClick={onDelete}><X size={16} /></button></div></div><span className="exercise-category-tag">{category}</span><h3>{exercise.name}</h3><p>{exercise.description || "Aucune note pour le moment."}</p></article>;
}

function EmptyState({ title, action, onClick }: { title: string; action: string; onClick: () => void }) {
  return <div className="empty-state"><div><Dumbbell size={21} /></div><h3>{title}</h3><button className="button button-outline" onClick={onClick}>{action} <ArrowRight size={15} /></button></div>;
}

function Dialog({ title, subtitle, onClose, children }: { title: string; subtitle: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);
  return <div className="dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="dialog-header"><div><h2 id="dialog-title">{title}</h2><p>{subtitle}</p></div><button className="icon-button" aria-label="Fermer" onClick={onClose}><X size={18} /></button></div>{children}</section></div>;
}
