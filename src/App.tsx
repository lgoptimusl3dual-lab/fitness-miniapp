import React, { useEffect, useMemo, useRef, useState } from "react";

/* ============================
   TYPES
============================ */

type TgUser = {
  id: number;
  username?: string;
  first_name?: string;
  last_name?: string;
};

type SetRow = {
  id: string;
  reps: number | "";
  weight_kg: number | "";
  rpe?: number | "";
  note?: string;
};

type ExerciseRow = {
  id: string;
  name: string;
  position: number;
  sets: SetRow[];
  note?: string;
};

type WorkoutPayload = {
  workout_date: string; // YYYY-MM-DD
  title?: string | null;
  notes?: string | null;
  exercises: Array<{
    name: string;
    sets: Array<{ reps: number; weight_kg: number; rpe?: number | null; note?: string | null }>;
    note?: string | null;
  }>;
};

type WorkoutResponse =
  | {
      id: string;
      user_id: number;
      workout_date: string;
      title: string | null;
      notes: string | null;
      exercises: Array<{
        id: string;
        name: string;
        position: number;
        sets: Array<{ id: string; exercise_id: string; set_no: number; reps: number; weight_kg: number }>;
      }>;
    }
  | null;

type Template = {
  id: string;
  name: string;
  exercises: Array<{
    name: string;
    defaultSets: Array<{ reps: number; weight_kg: number }>;
  }>;
  createdAt: number;
};

// Lessons / Books types
type LessonEntry = {
  id: string;
  user_id: number;
  lesson_date: string; // YYYY-MM-DD
  course: string;
  topic: string | null;
  homework: string | null;
  notes: string | null;
  links: string[] | null;
  created_at: string;
};

type Book = {
  id: string;
  user_id: number;
  title: string;
  author: string | null;
  total_pages: number | null;
  status: "planned" | "reading" | "done" | string;
  created_at: string;
};

type ReadingLog = {
  id: string;
  user_id: number;
  book_id: string;
  read_date: string;
  pages_from: number | null;
  pages_to: number | null;
  minutes: number | null;
  note: string | null;
  quote: string | null;
  created_at: string;
};

type TabKey = "workout" | "history" | "templates" | "stats" | "lessons" | "books" | "settings";

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL as string | undefined;

/* ============================
   UTILS
============================ */

function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`;
}

function todayISO() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function safeJsonParse<T>(s: string | null, fallback: T): T {
  try {
    if (!s) return fallback;
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

function clampNum(n: number, min: number, max: number) {
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function normalizeNumberInput(v: string): number | "" {
  const trimmed = v.trim().replace(",", ".");
  if (!trimmed) return "";
  const num = Number(trimmed);
  if (Number.isNaN(num)) return "";
  return num;
}

function volumeForExercise(ex: ExerciseRow) {
  let vol = 0;
  for (const s of ex.sets) {
    const reps = typeof s.reps === "number" ? s.reps : 0;
    const w = typeof s.weight_kg === "number" ? s.weight_kg : 0;
    vol += reps * w;
  }
  return vol;
}

function volumeForWorkout(exercises: ExerciseRow[]) {
  return exercises.reduce((acc, ex) => acc + volumeForExercise(ex), 0);
}

function formatKg(n: number) {
  return Number.isInteger(n) ? String(n) : String(n);
}

// nicer date label
function prettyDate(iso: string) {
  // iso: YYYY-MM-DD
  try {
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return iso;
    return `${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.${y}`;
  } catch {
    return iso;
  }
}

/* ============================
   NEON GYM THEME
============================ */

const NEON_GYM_CSS = `
  :root{
    color-scheme: dark;
  }

  *{ -webkit-tap-highlight-color: transparent; }

  html, body { height: 100%; }

  button, input, textarea {
    font-family: inherit;
  }

  input::placeholder, textarea::placeholder {
    color: rgba(255,255,255,0.45);
  }

  input:focus, textarea:focus {
    outline: none;
    border-color: rgba(0,255,209,.55) !important;
    box-shadow: 0 0 0 4px rgba(0,255,209,.15), 0 0 28px rgba(0,255,209,.14);
  }

  button {
    transition: transform .08s ease, filter .12s ease, box-shadow .12s ease, opacity .12s ease;
  }

  button:active { transform: scale(.98); }
  button:disabled { opacity: .55; cursor: not-allowed; }

  a { transition: filter .12s ease; }
  a:hover { filter: brightness(1.08); }

  ::-webkit-scrollbar{ height: 10px; width: 10px; }
  ::-webkit-scrollbar-thumb{
    background: rgba(255,255,255,.12);
    border-radius: 999px;
  }
  ::-webkit-scrollbar-track{
    background: rgba(255,255,255,.04);
  }

  @media (prefers-reduced-motion: reduce){
    button{ transition: none !important; }
    button:active{ transform: none !important; }
  }
`;

const stylesVars = {
  bg0: "#04050a",
  bg1: "#070a12",
  text: "rgba(255,255,255,0.92)",
  muted: "rgba(255,255,255,0.64)",
  border: "rgba(255,255,255,0.10)",
  borderStrong: "rgba(255,255,255,0.16)",
  neonCyan: "#00ffd1",
  neonPink: "#ff2bd6",
  neonViolet: "#8b5cf6",
  neonBlue: "#22d3ee",
  ok: "#22c55e",
  danger: "#ff3b3b",
  warn: "#f59e0b",
};

/* ============================
   APP
============================ */

export default function App() {
  const [tab, setTab] = useState<TabKey>("workout");

  // Telegram detection
  const [hasTg, setHasTg] = useState(false);
  const [tgInitData, setTgInitData] = useState<string>("");
  const [tgUser, setTgUser] = useState<TgUser | null>(null);

  // Auth / backend
  const [authStatus, setAuthStatus] = useState<
    "idle" | "missing_backend" | "no_telegram" | "authorizing" | "ok" | "error"
  >("idle");
  const [authError, setAuthError] = useState<any>(null);
  const [telegramId, setTelegramId] = useState<number | null>(null);

  // Workout state
  const [date, setDate] = useState<string>(todayISO());
  const [title, setTitle] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [exercises, setExercises] = useState<ExerciseRow[]>([]);
  const [loadingWorkout, setLoadingWorkout] = useState(false);
  const [savingWorkout, setSavingWorkout] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string>("");

  // History stored locally (because backend has only get-by-date)
  const [historyDates, setHistoryDates] = useState<string[]>([]);

  // Templates
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tplName, setTplName] = useState("");
  const [tplFromCurrentName, setTplFromCurrentName] = useState("");

  // lessons state
  const [lessons, setLessons] = useState<LessonEntry[]>([]);
  const [lessonsLoading, setLessonsLoading] = useState(false);
  const [lessonDate, setLessonDate] = useState(todayISO());
  const [lessonCourse, setLessonCourse] = useState("");
  const [lessonTopic, setLessonTopic] = useState("");
  const [lessonHomework, setLessonHomework] = useState("");
  const [lessonNotes, setLessonNotes] = useState("");
  const [lessonLinks, setLessonLinks] = useState(""); // multiline
  const [lessonSaving, setLessonSaving] = useState(false);

  // books state
  const [books, setBooks] = useState<Book[]>([]);
  const [booksLoading, setBooksLoading] = useState(false);
  const [bookTitle, setBookTitle] = useState("");
  const [bookAuthor, setBookAuthor] = useState("");
  const [bookTotalPages, setBookTotalPages] = useState<number | "">("");
  const [bookSaving, setBookSaving] = useState(false);

  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const activeBook = useMemo(() => books.find((b) => b.id === activeBookId) ?? null, [books, activeBookId]);

  const [readingLogs, setReadingLogs] = useState<ReadingLog[]>([]);
  const [readingLoading, setReadingLoading] = useState(false);
  const [readDate, setReadDate] = useState(todayISO());
  const [readFrom, setReadFrom] = useState<number | "">("");
  const [readTo, setReadTo] = useState<number | "">("");
  const [readMinutes, setReadMinutes] = useState<number | "">("");
  const [readNote, setReadNote] = useState("");
  const [readingSaving, setReadingSaving] = useState(false);

  // Stats
  const totalVolume = useMemo(() => volumeForWorkout(exercises), [exercises]);

  // misc
  const toastTimer = useRef<number | null>(null);

  const wAny = window as any;
  const tg = wAny.Telegram?.WebApp;

  const storageKeyBase = useMemo(() => {
    const u = telegramId ? String(telegramId) : "anon";
    return `fitnessMiniApp:${u}`;
  }, [telegramId]);

  const draftKey = `${storageKeyBase}:draft`;
  const historyKey = `${storageKeyBase}:history`;
  const templatesKey = `${storageKeyBase}:templates`;

  function haptic(type: "impact" | "success" | "error" | "warning" = "impact") {
    try {
      const hf = tg?.HapticFeedback;
      if (!hf) return;
      if (type === "impact") hf.impactOccurred("light");
      if (type === "success") hf.notificationOccurred("success");
      if (type === "error") hf.notificationOccurred("error");
      if (type === "warning") hf.notificationOccurred("warning");
    } catch {}
  }

  function toast(msg: string) {
    setSaveMsg(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setSaveMsg(""), 2200);
  }

  // ---- API helpers (Mini App) ----
  async function apiFetch(path: string, init?: RequestInit) {
    if (!BACKEND_URL) throw new Error("Missing VITE_BACKEND_URL");
    const headers: Record<string, string> = {
      "x-telegram-initdata": tgInitData,
      ...(init?.headers as any),
    };
    const r = await fetch(`${BACKEND_URL}${path}`, { ...init, headers });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw j;
    return j;
  }

  // --- boot: Telegram + ready/expand ---
  useEffect(() => {
    const w: any = window;
    const tg2 = w.Telegram?.WebApp;

    const okTg = !!w.Telegram && !!tg2;
    setHasTg(okTg);

    if (!BACKEND_URL) {
      setAuthStatus("missing_backend");
      return;
    }
    if (!okTg) {
      setAuthStatus("no_telegram");
      return;
    }

    try {
      tg2.ready();
      tg2.expand();
    } catch {}

    const initData = tg2.initData || "";
    setTgInitData(initData);

    const user = tg2.initDataUnsafe?.user as TgUser | undefined;
    setTgUser(user ?? null);

    setAuthStatus("authorizing");
  }, []);

  // --- load local templates + history (after telegramId changes) ---
  useEffect(() => {
    const tpls = safeJsonParse<Template[]>(localStorage.getItem(templatesKey), []);
    setTemplates(Array.isArray(tpls) ? tpls.sort((a, b) => b.createdAt - a.createdAt) : []);

    const h = safeJsonParse<string[]>(localStorage.getItem(historyKey), []);
    setHistoryDates(Array.isArray(h) ? h : []);

    const draft = safeJsonParse<any>(localStorage.getItem(draftKey), null);
    if (draft && typeof draft === "object") {
      if (draft.date) setDate(draft.date);
      if (typeof draft.title === "string") setTitle(draft.title);
      if (typeof draft.notes === "string") setNotes(draft.notes);
      if (Array.isArray(draft.exercises)) setExercises(draft.exercises);
    } else {
      setExercises([
        {
          id: uid("ex"),
          name: "Жим лёжа",
          position: 1,
          sets: [
            { id: uid("set"), reps: 8, weight_kg: 40 },
            { id: uid("set"), reps: 8, weight_kg: 40 },
            { id: uid("set"), reps: 8, weight_kg: 40 },
          ],
        },
      ]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [telegramId]);

  // --- autosave draft ---
  useEffect(() => {
    const payload = { date, title, notes, exercises };
    try {
      localStorage.setItem(draftKey, JSON.stringify(payload));
    } catch {}
  }, [date, title, notes, exercises, draftKey]);

  // --- authorize with backend ---
  useEffect(() => {
    if (authStatus !== "authorizing") return;
    if (!BACKEND_URL) return;
    if (!tgInitData) {
      const t = setTimeout(() => {
        const initData = (window as any).Telegram?.WebApp?.initData || "";
        setTgInitData(initData);
      }, 250);
      return () => clearTimeout(t);
    }

    (async () => {
      try {
        setAuthError(null);

        const r = await fetch(`${BACKEND_URL}/api/auth/telegram`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ initData: tgInitData }),
        });

        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
          setAuthStatus("error");
          setAuthError(j);
          haptic("error");
          return;
        }
        setTelegramId(j.telegramId);
        setAuthStatus("ok");
        haptic("success");
      } catch (e: any) {
        setAuthStatus("error");
        setAuthError({ error: String(e?.message ?? e) });
        haptic("error");
      }
    })();
  }, [authStatus, tgInitData]);

  // --- load workout by date (when auth ok & date changes) ---
  useEffect(() => {
    if (authStatus !== "ok") return;
    if (!BACKEND_URL) return;

    let aborted = false;
    (async () => {
      setLoadingWorkout(true);
      try {
        const r = await fetch(`${BACKEND_URL}/api/workouts?date=${encodeURIComponent(date)}`, {
          headers: { "x-telegram-initdata": tgInitData },
        });

        const j = (await r.json().catch(() => null)) as WorkoutResponse | any;
        if (aborted) return;

        if (!r.ok) {
          setAuthError(j);
          setLoadingWorkout(false);
          return;
        }

        if (j === null) {
          setTitle("");
          setNotes("");
          setExercises([]);
          setLoadingWorkout(false);
          return;
        }

        setTitle(j.title ?? "");
        setNotes(j.notes ?? "");
        const exUi: ExerciseRow[] = (j.exercises ?? [])
          .slice()
          .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))
          .map((e: any, idx: number) => ({
            id: e.id ?? uid("ex"),
            name: e.name ?? `Exercise ${idx + 1}`,
            position: e.position ?? idx + 1,
            sets: (e.sets ?? [])
              .slice()
              .sort((a: any, b: any) => (a.set_no ?? 0) - (b.set_no ?? 0))
              .map((s: any) => ({
                id: s.id ?? uid("set"),
                reps: typeof s.reps === "number" ? s.reps : 0,
                weight_kg: typeof s.weight_kg === "number" ? s.weight_kg : 0,
              })),
          }));

        setExercises(exUi);
        setLoadingWorkout(false);
      } catch (e: any) {
        if (aborted) return;
        setAuthError({ error: String(e?.message ?? e) });
        setLoadingWorkout(false);
      }
    })();

    return () => {
      aborted = true;
    };
  }, [authStatus, date, tgInitData]);

  // load lessons when tab opened
  useEffect(() => {
    if (authStatus !== "ok") return;
    if (tab !== "lessons") return;
    let abort = false;
    (async () => {
      setLessonsLoading(true);
      try {
        const j = (await apiFetch(`/api/lessons?limit=80`)) as LessonEntry[];
        if (abort) return;
        setLessons(Array.isArray(j) ? j : []);
        setLessonsLoading(false);
      } catch (e: any) {
        if (abort) return;
        setAuthError(e);
        setLessonsLoading(false);
      }
    })();
    return () => {
      abort = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, authStatus]);

  // load books when tab opened
  useEffect(() => {
    if (authStatus !== "ok") return;
    if (tab !== "books") return;
    let abort = false;
    (async () => {
      setBooksLoading(true);
      try {
        const j = (await apiFetch(`/api/books?limit=120`)) as Book[];
        if (abort) return;
        const arr = Array.isArray(j) ? j : [];
        setBooks(arr);
        if (!activeBookId && arr.length) setActiveBookId(arr[0].id);
        setBooksLoading(false);
      } catch (e: any) {
        if (abort) return;
        setAuthError(e);
        setBooksLoading(false);
      }
    })();
    return () => {
      abort = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, authStatus]);

  // load reading logs when active book changes
  useEffect(() => {
    if (authStatus !== "ok") return;
    if (tab !== "books") return;
    if (!activeBookId) {
      setReadingLogs([]);
      return;
    }
    let abort = false;
    (async () => {
      setReadingLoading(true);
      try {
        const j = (await apiFetch(`/api/books/${activeBookId}/reading?limit=250`)) as ReadingLog[];
        if (abort) return;
        setReadingLogs(Array.isArray(j) ? j : []);
        setReadingLoading(false);
      } catch (e: any) {
        if (abort) return;
        setAuthError(e);
        setReadingLoading(false);
      }
    })();
    return () => {
      abort = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBookId, tab, authStatus]);

  // ---- helpers for UI actions ----
  function addExercise(name?: string) {
    const nm = (name ?? "").trim() || "Новое упражнение";
    setExercises((prev) => {
      const nextPos = prev.length + 1;
      return [
        ...prev,
        {
          id: uid("ex"),
          name: nm,
          position: nextPos,
          sets: [{ id: uid("set"), reps: 8, weight_kg: 0 }],
        },
      ];
    });
    haptic("impact");
  }

  function removeExercise(exId: string) {
    setExercises((prev) => prev.filter((e) => e.id !== exId).map((e, idx) => ({ ...e, position: idx + 1 })));
    haptic("warning");
  }

  function moveExercise(exId: string, dir: -1 | 1) {
    setExercises((prev) => {
      const idx = prev.findIndex((e) => e.id === exId);
      if (idx < 0) return prev;
      const j = idx + dir;
      if (j < 0 || j >= prev.length) return prev;
      const copy = prev.slice();
      const tmp = copy[idx];
      copy[idx] = copy[j];
      copy[j] = tmp;
      return copy.map((e, k) => ({ ...e, position: k + 1 }));
    });
    haptic("impact");
  }

  function updateExerciseName(exId: string, name: string) {
    setExercises((prev) => prev.map((e) => (e.id === exId ? { ...e, name } : e)));
  }

  function updateExerciseNote(exId: string, note: string) {
    setExercises((prev) => prev.map((e) => (e.id === exId ? { ...e, note } : e)));
  }

  function addSet(exId: string, copyPrev = true) {
    setExercises((prev) =>
      prev.map((e) => {
        if (e.id !== exId) return e;
        const last = e.sets[e.sets.length - 1];
        const newSet: SetRow = {
          id: uid("set"),
          reps: copyPrev && last ? last.reps : 8,
          weight_kg: copyPrev && last ? last.weight_kg : 0,
        };
        return { ...e, sets: [...e.sets, newSet] };
      })
    );
    haptic("impact");
  }

  function removeSet(exId: string, setId: string) {
    setExercises((prev) =>
      prev.map((e) => (e.id !== exId ? e : { ...e, sets: e.sets.filter((s) => s.id !== setId) }))
    );
    haptic("warning");
  }

  function updateSetField(exId: string, setId: string, field: keyof SetRow, value: any) {
    setExercises((prev) =>
      prev.map((e) =>
        e.id !== exId
          ? e
          : {
              ...e,
              sets: e.sets.map((s) => (s.id === setId ? { ...s, [field]: value } : s)),
            }
      )
    );
  }

  function clearWorkoutToEmpty() {
    setTitle("");
    setNotes("");
    setExercises([]);
    toast("Очищено");
  }

  function addDateToHistory(d: string) {
    setHistoryDates((prev) => {
      const next = [d, ...prev.filter((x) => x !== d)].slice(0, 60);
      try {
        localStorage.setItem(historyKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  function saveTemplates(next: Template[]) {
    setTemplates(next);
    try {
      localStorage.setItem(templatesKey, JSON.stringify(next));
    } catch {}
  }

  async function confirmPopup(title: string, message: string) {
    try {
      if (tg?.showConfirm) {
        return await new Promise<boolean>((resolve) => {
          tg.showConfirm(message, (ok: boolean) => resolve(!!ok));
        });
      }
    } catch {}
    return window.confirm(`${title}\n\n${message}`);
  }

  async function saveWorkout() {
    if (authStatus !== "ok") return;
    if (!BACKEND_URL) return;

    const cleanExercises = exercises
      .map((e) => ({
        name: e.name.trim(),
        note: (e.note ?? "").trim() || null,
        sets: e.sets
          .map((s) => ({
            reps: typeof s.reps === "number" ? Math.floor(clampNum(s.reps, 0, 999)) : 0,
            weight_kg: typeof s.weight_kg === "number" ? clampNum(s.weight_kg, 0, 999.99) : 0,
            rpe: typeof s.rpe === "number" ? clampNum(s.rpe, 0, 10) : null,
            note: (s.note ?? "").trim() || null,
          }))
          .filter((s) => s.reps > 0 || s.weight_kg > 0),
      }))
      .filter((e) => e.name.length > 0);

    const payload: WorkoutPayload = {
      workout_date: date,
      title: title.trim() || null,
      notes: notes.trim() || null,
      exercises: cleanExercises,
    };

    setSavingWorkout(true);
    try {
      const r = await fetch(`${BACKEND_URL}/api/workouts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-telegram-initdata": tgInitData,
        },
        body: JSON.stringify(payload),
      });

      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setAuthError(j);
        setSavingWorkout(false);
        haptic("error");
        return;
      }

      addDateToHistory(date);
      setSavingWorkout(false);
      toast("Сохранено ✅");
      haptic("success");
    } catch (e: any) {
      setSavingWorkout(false);
      setAuthError({ error: String(e?.message ?? e) });
      haptic("error");
    }
  }

  // Telegram MainButton (nice UX)
  useEffect(() => {
    if (!tg) return;
    try {
      tg.MainButton.setText(savingWorkout ? "Сохранение..." : "Сохранить");
      tg.MainButton.onClick(saveWorkout);
      tg.MainButton.show();
      tg.MainButton.enable();
      return () => {
        try {
          tg.MainButton.offClick(saveWorkout);
        } catch {}
      };
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tg, savingWorkout, date, title, notes, exercises]);

  // --- UI blocks ---
  const statusLine = useMemo(() => {
    if (authStatus === "missing_backend") return "Ошибка: не задан VITE_BACKEND_URL";
    if (authStatus === "no_telegram") return "Открой Mini App внутри Telegram";
    if (authStatus === "authorizing") return "Авторизация...";
    if (authStatus === "ok") return "OK";
    if (authStatus === "error") return "Ошибка авторизации";
    return "…";
  }, [authStatus]);

  // ---------- actions: lessons ----------
  async function refreshLessons() {
    setLessonsLoading(true);
    try {
      const j = (await apiFetch(`/api/lessons?limit=80`)) as LessonEntry[];
      setLessons(Array.isArray(j) ? j : []);
      setLessonsLoading(false);
    } catch (e: any) {
      setAuthError(e);
      setLessonsLoading(false);
    }
  }

  async function createLesson() {
    const course = lessonCourse.trim();
    if (!course) return toast("Введи предмет/курс");
    setLessonSaving(true);
    try {
      const linksArr = lessonLinks
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      await apiFetch(`/api/lessons`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lesson_date: lessonDate,
          course,
          topic: lessonTopic.trim() || null,
          homework: lessonHomework.trim() || null,
          notes: lessonNotes.trim() || null,
          links: linksArr,
        }),
      });

      setLessonTopic("");
      setLessonHomework("");
      setLessonNotes("");
      setLessonLinks("");
      toast("Урок сохранён ✅");
      haptic("success");
      await refreshLessons();
    } catch (e: any) {
      setAuthError(e);
      toast("Ошибка сохранения");
      haptic("error");
    } finally {
      setLessonSaving(false);
    }
  }

  async function deleteLesson(id: string) {
    const ok = await confirmPopup("Удалить", "Удалить запись урока?");
    if (!ok) return;
    try {
      await apiFetch(`/api/lessons/${id}`, { method: "DELETE" });
      toast("Удалено");
      await refreshLessons();
    } catch (e: any) {
      setAuthError(e);
      toast("Ошибка удаления");
    }
  }

  // ---------- actions: books ----------
  async function refreshBooks() {
    setBooksLoading(true);
    try {
      const j = (await apiFetch(`/api/books?limit=120`)) as Book[];
      const arr = Array.isArray(j) ? j : [];
      setBooks(arr);
      if (!arr.find((b) => b.id === activeBookId)) {
        setActiveBookId(arr.length ? arr[0].id : null);
      }
      setBooksLoading(false);
    } catch (e: any) {
      setAuthError(e);
      setBooksLoading(false);
    }
  }

  async function createBook() {
    const t = bookTitle.trim();
    if (!t) return toast("Введи название книги");
    setBookSaving(true);
    try {
      await apiFetch(`/api/books`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: t,
          author: bookAuthor.trim() || null,
          total_pages: bookTotalPages === "" ? null : Number(bookTotalPages),
        }),
      });
      setBookTitle("");
      setBookAuthor("");
      setBookTotalPages("");
      toast("Книга добавлена ✅");
      haptic("success");
      await refreshBooks();
    } catch (e: any) {
      setAuthError(e);
      toast("Ошибка добавления книги");
      haptic("error");
    } finally {
      setBookSaving(false);
    }
  }

  async function deleteBook(id: string) {
    const ok = await confirmPopup("Удалить", "Удалить книгу? Логи чтения тоже удалятся.");
    if (!ok) return;
    try {
      await apiFetch(`/api/books/${id}`, { method: "DELETE" });
      toast("Книга удалена");
      await refreshBooks();
    } catch (e: any) {
      setAuthError(e);
      toast("Ошибка удаления");
    }
  }

  async function refreshReading() {
    if (!activeBookId) return;
    setReadingLoading(true);
    try {
      const j = (await apiFetch(`/api/books/${activeBookId}/reading?limit=250`)) as ReadingLog[];
      setReadingLogs(Array.isArray(j) ? j : []);
      setReadingLoading(false);
    } catch (e: any) {
      setAuthError(e);
      setReadingLoading(false);
    }
  }

  async function addReading() {
    if (!activeBookId) return toast("Выбери книгу");
    setReadingSaving(true);
    try {
      await apiFetch(`/api/books/${activeBookId}/reading`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          read_date: readDate,
          pages_from: readFrom === "" ? null : Number(readFrom),
          pages_to: readTo === "" ? null : Number(readTo),
          minutes: readMinutes === "" ? null : Number(readMinutes),
          note: readNote.trim() || null,
        }),
      });
      setReadFrom("");
      setReadTo("");
      setReadMinutes("");
      setReadNote("");
      toast("Запись чтения добавлена ✅");
      haptic("success");
      await refreshReading();
    } catch (e: any) {
      setAuthError(e);
      toast("Ошибка добавления");
      haptic("error");
    } finally {
      setReadingSaving(false);
    }
  }

  async function deleteReading(id: string) {
    const ok = await confirmPopup("Удалить", "Удалить запись чтения?");
    if (!ok) return;
    try {
      await apiFetch(`/api/reading/${id}`, { method: "DELETE" });
      toast("Удалено");
      await refreshReading();
    } catch (e: any) {
      setAuthError(e);
      toast("Ошибка удаления");
    }
  }

  const readingProgress = useMemo(() => {
    if (!activeBook) return null;
    const total = activeBook.total_pages ?? null;
    let maxTo: number | null = null;
    for (const l of readingLogs) {
      if (typeof l.pages_to === "number") maxTo = maxTo == null ? l.pages_to : Math.max(maxTo, l.pages_to);
    }
    if (total && maxTo != null) {
      const pct = Math.max(0, Math.min(100, Math.round((maxTo / total) * 100)));
      return { total, current: maxTo, pct };
    }
    if (maxTo != null) return { total, current: maxTo, pct: null as any };
    return { total, current: null as any, pct: null as any };
  }, [activeBook, readingLogs]);

  // ---------- render ----------
  return (
    <div style={styles.page}>
      <style>{NEON_GYM_CSS}</style>

      <div style={styles.header}>
        <div style={styles.headerTop}>
          <div style={{ display: "grid", gap: 2 }}>
            <div style={styles.h1}>
              Fitness Mini App{" "}
              <span style={styles.h1Glow}>
                NEON
              </span>
            </div>

            <div style={styles.sub}>
              Статус:{" "}
              <b
                style={{
                  color:
                    authStatus === "ok"
                      ? stylesVars.ok
                      : authStatus === "authorizing"
                      ? stylesVars.neonBlue
                      : stylesVars.danger,
                  textShadow:
                    authStatus === "ok"
                      ? "0 0 18px rgba(34,197,94,0.20)"
                      : "0 0 18px rgba(0,255,209,0.14)",
                }}
              >
                {statusLine}
              </b>
              <span style={{ marginLeft: 10, opacity: 0.75 }}>
                initData: {tgInitData?.length ?? 0}
              </span>
            </div>

            {tgUser?.id ? (
              <div style={styles.sub2}>
                Пользователь:{" "}
                <b style={{ color: stylesVars.neonCyan }}>@{tgUser.username ?? "no_username"}</b>{" "}
                <span style={{ opacity: 0.8 }}>(id: {tgUser.id})</span>
              </div>
            ) : null}

            {!BACKEND_URL ? (
              <div style={{ ...styles.badge, borderColor: "rgba(255,59,59,0.35)", background: "rgba(255,59,59,0.10)" }}>
                Добавь в Vercel env: <b>VITE_BACKEND_URL</b>
              </div>
            ) : null}

            {saveMsg ? <div style={styles.toast}>{saveMsg}</div> : null}
          </div>

          <div style={styles.brandChip} title="Neon Gym UI">
            <div style={styles.brandDot} />
            <div style={{ fontWeight: 950 }}>GYM</div>
            <div style={{ opacity: 0.7, fontSize: 12 }}>v2</div>
          </div>
        </div>

        <div style={styles.tabs}>
          <Tab label="Тренировка" active={tab === "workout"} onClick={() => setTab("workout")} />
          <Tab label="История" active={tab === "history"} onClick={() => setTab("history")} />
          <Tab label="Шаблоны" active={tab === "templates"} onClick={() => setTab("templates")} />
          <Tab label="Статистика" active={tab === "stats"} onClick={() => setTab("stats")} />
          <Tab label="Уроки" active={tab === "lessons"} onClick={() => setTab("lessons")} />
          <Tab label="Книги" active={tab === "books"} onClick={() => setTab("books")} />
          <Tab label="Настройки" active={tab === "settings"} onClick={() => setTab("settings")} />
        </div>
      </div>

      <div style={styles.body}>
        {authStatus !== "ok" ? (
          <div style={styles.card}>
            <div style={styles.cardTitle}>Проверка окружения</div>
            <div style={styles.p}>
              <b>Telegram найден:</b> {String(hasTg)}
            </div>
            <div style={styles.p}>
              <b>Backend URL:</b> {BACKEND_URL ?? "не задан"}
            </div>
            {authError ? (
              <pre style={styles.pre}>{JSON.stringify(authError, null, 2)}</pre>
            ) : (
              <div style={{ opacity: 0.8 }}>
                Если статус “Открой Mini App внутри Telegram” — запускай через кнопку меню бота.
              </div>
            )}
          </div>
        ) : tab === "workout" ? (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={styles.card}>
              <div style={styles.rowBetween}>
                <div>
                  <div style={styles.cardTitle}>Тренировка</div>
                  <div style={styles.muted}>Заполни дату, упражнения и нажми сохранить.</div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    style={styles.btnGhost}
                    onClick={async () => {
                      const ok = await confirmPopup("Очистить", "Очистить тренировку на экране?");
                      if (ok) clearWorkoutToEmpty();
                    }}
                  >
                    Очистить
                  </button>
                  <button style={styles.btnPrimary} onClick={saveWorkout} disabled={savingWorkout}>
                    {savingWorkout ? "Сохранение..." : "Сохранить"}
                  </button>
                </div>
              </div>

              <div style={styles.grid2}>
                <label style={styles.field}>
                  <div style={styles.label}>Дата</div>
                  <input style={styles.input} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>

                <label style={styles.field}>
                  <div style={styles.label}>Название (опционально)</div>
                  <input
                    style={styles.input}
                    placeholder="Напр. Грудь/Трицепс"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
              </div>

              <label style={styles.field}>
                <div style={styles.label}>Заметки</div>
                <textarea
                  style={styles.textarea}
                  placeholder="Как прошло, самочувствие, сон и т.д."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>

              {loadingWorkout ? <div style={{ opacity: 0.75 }}>Загрузка тренировки…</div> : null}

              <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <button style={styles.btn} onClick={() => addExercise("")}>
                  + Упражнение
                </button>

                <button
                  style={styles.btn}
                  onClick={() => {
                    if (!templates.length) return toast("Шаблонов нет");
                    setTab("templates");
                    toast("Выбери шаблон и нажми «Применить»");
                  }}
                >
                  Применить шаблон →
                </button>

                <div style={styles.badgeNeon}>
                  Объём: <b>{formatKg(totalVolume)}</b> <span style={{ opacity: 0.8 }}>(кг×повт)</span>
                </div>
              </div>
            </div>

            <div style={styles.card}>
              <div style={styles.cardTitle}>Упражнения</div>

              {exercises.length === 0 ? (
                <div style={styles.empty}>
                  <div style={{ fontWeight: 950 }}>Пока пусто</div>
                  <div style={{ opacity: 0.8 }}>Нажми “+ Упражнение” или применяй шаблоны.</div>
                </div>
              ) : null}

              <div style={{ display: "grid", gap: 10 }}>
                {exercises
                  .slice()
                  .sort((a, b) => a.position - b.position)
                  .map((ex, idx) => (
                    <div key={ex.id} style={styles.exercise}>
                      <div style={styles.rowBetween}>
                        <div style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0 }}>
                          <div style={styles.exerciseIndex}>{idx + 1}</div>
                          <input
                            style={{ ...styles.input, width: "min(520px, 72vw)" }}
                            value={ex.name}
                            onChange={(e) => updateExerciseName(ex.id, e.target.value)}
                          />
                        </div>

                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button style={styles.btnTiny} onClick={() => moveExercise(ex.id, -1)} title="Вверх">
                            ↑
                          </button>
                          <button style={styles.btnTiny} onClick={() => moveExercise(ex.id, 1)} title="Вниз">
                            ↓
                          </button>
                          <button
                            style={styles.btnDangerTiny}
                            onClick={() => removeExercise(ex.id)}
                            title="Удалить"
                          >
                            ✕
                          </button>
                        </div>
                      </div>

                      <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
                        <div style={styles.setHeader}>
                          <div>#</div>
                          <div>Вес</div>
                          <div>Повт</div>
                          <div style={{ opacity: 0.7 }}>RPE</div>
                          <div />
                        </div>

                        {ex.sets.map((s, sIdx) => (
                          <div key={s.id} style={styles.setRow}>
                            <div style={{ opacity: 0.8 }}>{sIdx + 1}</div>

                            <input
                              style={styles.input}
                              inputMode="decimal"
                              placeholder="0"
                              value={s.weight_kg === "" ? "" : String(s.weight_kg)}
                              onChange={(e) => updateSetField(ex.id, s.id, "weight_kg", normalizeNumberInput(e.target.value))}
                            />

                            <input
                              style={styles.input}
                              inputMode="numeric"
                              placeholder="0"
                              value={s.reps === "" ? "" : String(s.reps)}
                              onChange={(e) => updateSetField(ex.id, s.id, "reps", normalizeNumberInput(e.target.value))}
                            />

                            <input
                              style={styles.input}
                              inputMode="decimal"
                              placeholder="—"
                              value={s.rpe === undefined || s.rpe === "" ? "" : String(s.rpe)}
                              onChange={(e) => updateSetField(ex.id, s.id, "rpe", normalizeNumberInput(e.target.value))}
                            />

                            <button style={styles.btnTiny} onClick={() => removeSet(ex.id, s.id)} title="Удалить подход">
                              🗑
                            </button>
                          </div>
                        ))}

                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
                          <button style={styles.btn} onClick={() => addSet(ex.id, true)}>
                            + Подход (копия)
                          </button>
                          <button style={styles.btnGhost} onClick={() => addSet(ex.id, false)}>
                            + Пустой
                          </button>
                          <div style={styles.badge}>
                            Объём: <b>{formatKg(volumeForExercise(ex))}</b>
                          </div>
                        </div>

                        <label style={{ marginTop: 8 }}>
                          <div style={styles.label}>Комментарий к упражнению</div>
                          <input
                            style={styles.input}
                            placeholder="Опционально: техника, пауза, темп…"
                            value={ex.note ?? ""}
                            onChange={(e) => updateExerciseNote(ex.id, e.target.value)}
                          />
                        </label>
                      </div>
                    </div>
                  ))}
              </div>

              {authError ? (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 950, marginBottom: 6, color: stylesVars.danger }}>Ошибка (последняя):</div>
                  <pre style={styles.pre}>{JSON.stringify(authError, null, 2)}</pre>
                </div>
              ) : null}
            </div>
          </div>
        ) : tab === "lessons" ? (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={styles.card}>
              <div style={styles.rowBetween}>
                <div>
                  <div style={styles.cardTitle}>Уроки</div>
                  <div style={styles.muted}>Записывай тему, домашку и заметки — всё хранится в Supabase.</div>
                </div>
                <button style={styles.btnGhost} onClick={refreshLessons} disabled={lessonsLoading}>
                  {lessonsLoading ? "Обновление..." : "Обновить"}
                </button>
              </div>

              <div style={styles.grid2}>
                <label style={styles.field}>
                  <div style={styles.label}>Дата</div>
                  <input style={styles.input} type="date" value={lessonDate} onChange={(e) => setLessonDate(e.target.value)} />
                </label>
                <label style={styles.field}>
                  <div style={styles.label}>Предмет / курс</div>
                  <input
                    style={styles.input}
                    placeholder="Напр. Математика / English"
                    value={lessonCourse}
                    onChange={(e) => setLessonCourse(e.target.value)}
                  />
                </label>
              </div>

              <label style={styles.field}>
                <div style={styles.label}>Тема</div>
                <input style={styles.input} placeholder="Что проходили?" value={lessonTopic} onChange={(e) => setLessonTopic(e.target.value)} />
              </label>

              <label style={styles.field}>
                <div style={styles.label}>Домашка</div>
                <textarea
                  style={styles.textarea}
                  placeholder="Что нужно сделать?"
                  value={lessonHomework}
                  onChange={(e) => setLessonHomework(e.target.value)}
                />
              </label>

              <label style={styles.field}>
                <div style={styles.label}>Заметки</div>
                <textarea
                  style={styles.textarea}
                  placeholder="Важно запомнить, ошибки, правила…"
                  value={lessonNotes}
                  onChange={(e) => setLessonNotes(e.target.value)}
                />
              </label>

              <label style={styles.field}>
                <div style={styles.label}>Ссылки (каждая с новой строки)</div>
                <textarea
                  style={{ ...styles.textarea, minHeight: 70 }}
                  placeholder="https://...\nhttps://..."
                  value={lessonLinks}
                  onChange={(e) => setLessonLinks(e.target.value)}
                />
              </label>

              <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <button style={styles.btnPrimary} onClick={createLesson} disabled={lessonSaving}>
                  {lessonSaving ? "Сохранение..." : "Сохранить урок"}
                </button>
                <div style={styles.badge}>
                  Записей: <b>{lessons.length}</b>
                </div>
              </div>
            </div>

            <div style={styles.card}>
              <div style={styles.cardTitle}>Последние уроки</div>

              {lessonsLoading ? <div style={{ opacity: 0.75 }}>Загрузка…</div> : null}

              {!lessonsLoading && lessons.length === 0 ? (
                <div style={styles.empty}>
                  <div style={{ fontWeight: 950 }}>Пока нет записей</div>
                  <div style={{ opacity: 0.8 }}>Добавь первый урок сверху.</div>
                </div>
              ) : null}

              <div style={{ display: "grid", gap: 10 }}>
                {lessons.map((l) => (
                  <div key={l.id} style={styles.listItem}>
                    <div style={styles.rowBetween}>
                      <div>
                        <div style={{ fontWeight: 950 }}>
                          {prettyDate(l.lesson_date)} • {l.course}
                        </div>
                        {l.topic ? <div style={{ opacity: 0.85, marginTop: 2 }}>{l.topic}</div> : null}
                      </div>
                      <button style={styles.btnDangerTiny} onClick={() => deleteLesson(l.id)} title="Удалить">
                        ✕
                      </button>
                    </div>

                    {l.homework ? (
                      <div style={{ marginTop: 8 }}>
                        <div style={styles.smallLabel}>Домашка</div>
                        <div style={styles.smallText}>{l.homework}</div>
                      </div>
                    ) : null}

                    {l.notes ? (
                      <div style={{ marginTop: 8 }}>
                        <div style={styles.smallLabel}>Заметки</div>
                        <div style={styles.smallText}>{l.notes}</div>
                      </div>
                    ) : null}

                    {Array.isArray(l.links) && l.links.length ? (
                      <div style={{ marginTop: 8 }}>
                        <div style={styles.smallLabel}>Ссылки</div>
                        <div style={{ display: "grid", gap: 4 }}>
                          {l.links.slice(0, 6).map((x, idx) => (
                            <a key={idx} href={x} target="_blank" rel="noreferrer" style={styles.link}>
                              {x}
                            </a>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : tab === "books" ? (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={styles.card}>
              <div style={styles.rowBetween}>
                <div>
                  <div style={styles.cardTitle}>Книги</div>
                  <div style={styles.muted}>Добавляй книги и фиксируй чтение по датам.</div>
                </div>
                <button style={styles.btnGhost} onClick={refreshBooks} disabled={booksLoading}>
                  {booksLoading ? "Обновление..." : "Обновить"}
                </button>
              </div>

              <div style={styles.grid3}>
                <label style={styles.field}>
                  <div style={styles.label}>Название</div>
                  <input style={styles.input} value={bookTitle} onChange={(e) => setBookTitle(e.target.value)} placeholder="Напр. Гарри Поттер" />
                </label>
                <label style={styles.field}>
                  <div style={styles.label}>Автор (опц.)</div>
                  <input style={styles.input} value={bookAuthor} onChange={(e) => setBookAuthor(e.target.value)} placeholder="J.K. Rowling" />
                </label>
                <label style={styles.field}>
                  <div style={styles.label}>Страниц всего (опц.)</div>
                  <input
                    style={styles.input}
                    inputMode="numeric"
                    value={bookTotalPages === "" ? "" : String(bookTotalPages)}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      if (!v) return setBookTotalPages("");
                      const n = Number(v);
                      if (Number.isNaN(n)) return;
                      setBookTotalPages(Math.max(1, Math.floor(n)));
                    }}
                    placeholder="350"
                  />
                </label>
              </div>

              <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <button style={styles.btnPrimary} onClick={createBook} disabled={bookSaving}>
                  {bookSaving ? "Добавление..." : "Добавить книгу"}
                </button>
                <div style={styles.badge}>
                  Книг: <b>{books.length}</b>
                </div>
              </div>
            </div>

            <div style={styles.twoCol}>
              <div style={styles.card}>
                <div style={styles.cardTitle}>Мои книги</div>

                {booksLoading ? <div style={{ opacity: 0.75 }}>Загрузка…</div> : null}

                {!booksLoading && books.length === 0 ? (
                  <div style={styles.empty}>
                    <div style={{ fontWeight: 950 }}>Список пуст</div>
                    <div style={{ opacity: 0.8 }}>Добавь книгу сверху.</div>
                  </div>
                ) : null}

                <div style={{ display: "grid", gap: 10 }}>
                  {books.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => setActiveBookId(b.id)}
                      style={{
                        ...styles.bookItem,
                        ...(b.id === activeBookId ? styles.bookItemActive : {}),
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                        <div style={{ textAlign: "left", minWidth: 0 }}>
                          <div style={{ fontWeight: 950, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {b.title}
                          </div>
                          <div style={{ opacity: 0.72, fontSize: 12, marginTop: 2 }}>
                            {b.author ? b.author : "—"} • {b.total_pages ? `${b.total_pages} стр.` : "без страниц"}
                          </div>
                        </div>
                        <button
                          style={styles.btnDangerTiny}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            deleteBook(b.id);
                          }}
                          title="Удалить книгу"
                        >
                          ✕
                        </button>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div style={styles.card}>
                <div style={styles.rowBetween}>
                  <div>
                    <div style={styles.cardTitle}>Чтение</div>
                    <div style={styles.muted}>{activeBook ? activeBook.title : "Выбери книгу слева"}</div>
                  </div>
                  <button style={styles.btnGhost} onClick={refreshReading} disabled={readingLoading || !activeBookId}>
                    {readingLoading ? "..." : "Обновить"}
                  </button>
                </div>

                {activeBook ? (
                  <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <div style={styles.badge}>
                      Логов: <b>{readingLogs.length}</b>
                    </div>

                    {readingProgress?.current != null ? (
                      <div style={styles.badgeNeon}>
                        Прогресс: <b>{readingProgress.current}</b>
                        {readingProgress.total ? <> / {readingProgress.total}</> : null}
                        {readingProgress.total && readingProgress.pct != null ? <> • {readingProgress.pct}%</> : null}
                      </div>
                    ) : (
                      <div style={styles.badge}>Прогресс: —</div>
                    )}
                  </div>
                ) : null}

                <div style={{ marginTop: 14 }}>
                  <div style={styles.smallLabel}>Добавить запись</div>
                  <div style={styles.grid4}>
                    <label style={styles.field}>
                      <div style={styles.label}>Дата</div>
                      <input style={styles.input} type="date" value={readDate} onChange={(e) => setReadDate(e.target.value)} />
                    </label>
                    <label style={styles.field}>
                      <div style={styles.label}>С</div>
                      <input
                        style={styles.input}
                        inputMode="numeric"
                        value={readFrom === "" ? "" : String(readFrom)}
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          if (!v) return setReadFrom("");
                          const n = Number(v);
                          if (!Number.isNaN(n)) setReadFrom(Math.max(0, Math.floor(n)));
                        }}
                        placeholder="1"
                      />
                    </label>
                    <label style={styles.field}>
                      <div style={styles.label}>До</div>
                      <input
                        style={styles.input}
                        inputMode="numeric"
                        value={readTo === "" ? "" : String(readTo)}
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          if (!v) return setReadTo("");
                          const n = Number(v);
                          if (!Number.isNaN(n)) setReadTo(Math.max(0, Math.floor(n)));
                        }}
                        placeholder="12"
                      />
                    </label>
                    <label style={styles.field}>
                      <div style={styles.label}>Минут</div>
                      <input
                        style={styles.input}
                        inputMode="numeric"
                        value={readMinutes === "" ? "" : String(readMinutes)}
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          if (!v) return setReadMinutes("");
                          const n = Number(v);
                          if (!Number.isNaN(n)) setReadMinutes(Math.max(0, Math.floor(n)));
                        }}
                        placeholder="20"
                      />
                    </label>
                  </div>

                  <label style={{ ...styles.field, marginTop: 8 }}>
                    <div style={styles.label}>Заметка</div>
                    <input style={styles.input} value={readNote} onChange={(e) => setReadNote(e.target.value)} placeholder="Коротко: что понял, мысли…" />
                  </label>

                  <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <button style={styles.btnPrimary} onClick={addReading} disabled={!activeBookId || readingSaving}>
                      {readingSaving ? "Сохранение..." : "Добавить"}
                    </button>
                    {!activeBookId ? <div style={{ opacity: 0.75 }}>Выбери книгу слева</div> : null}
                  </div>
                </div>

                <div style={{ marginTop: 16 }}>
                  <div style={styles.cardTitle}>История чтения</div>

                  {readingLoading ? <div style={{ opacity: 0.75 }}>Загрузка…</div> : null}

                  {!readingLoading && activeBookId && readingLogs.length === 0 ? (
                    <div style={styles.empty}>
                      <div style={{ fontWeight: 950 }}>Пока нет записей</div>
                      <div style={{ opacity: 0.8 }}>Добавь первую запись выше.</div>
                    </div>
                  ) : null}

                  <div style={{ display: "grid", gap: 10 }}>
                    {readingLogs.map((l) => (
                      <div key={l.id} style={styles.listItem}>
                        <div style={styles.rowBetween}>
                          <div>
                            <div style={{ fontWeight: 950 }}>{prettyDate(l.read_date)}</div>
                            <div style={{ opacity: 0.8, fontSize: 13, marginTop: 2 }}>
                              {typeof l.pages_from === "number" || typeof l.pages_to === "number" ? (
                                <>
                                  Страницы:{" "}
                                  <b>
                                    {l.pages_from ?? "—"}–{l.pages_to ?? "—"}
                                  </b>
                                </>
                              ) : (
                                "Страницы: —"
                              )}
                              {typeof l.minutes === "number" ? (
                                <>
                                  {" "}
                                  • Минут: <b>{l.minutes}</b>
                                </>
                              ) : null}
                            </div>
                          </div>
                          <button style={styles.btnDangerTiny} onClick={() => deleteReading(l.id)} title="Удалить">
                            ✕
                          </button>
                        </div>

                        {l.note ? (
                          <div style={{ marginTop: 8 }}>
                            <div style={styles.smallLabel}>Заметка</div>
                            <div style={styles.smallText}>{l.note}</div>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {authError ? (
              <div style={styles.card}>
                <div style={{ fontWeight: 950, marginBottom: 6, color: stylesVars.danger }}>Ошибка (последняя):</div>
                <pre style={styles.pre}>{JSON.stringify(authError, null, 2)}</pre>
              </div>
            ) : null}
          </div>
        ) : tab === "history" ? (
          <div style={styles.card}>
            <div style={styles.rowBetween}>
              <div style={styles.cardTitle}>История (локально)</div>
              <button
                style={styles.btnGhost}
                onClick={async () => {
                  const ok = await confirmPopup("Очистить историю", "Удалить список дат истории на этом устройстве?");
                  if (!ok) return;
                  setHistoryDates([]);
                  localStorage.removeItem(historyKey);
                  toast("История очищена");
                }}
              >
                Очистить историю
              </button>
            </div>

            <div style={styles.p}>
              Backend сейчас умеет получать тренировку <b>по дате</b>. Поэтому список дат хранится <b>локально</b>.
            </div>

            <label style={styles.field}>
              <div style={styles.label}>Быстрый переход по дате</div>
              <input
                style={styles.input}
                type="date"
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setTab("workout");
                }}
              />
            </label>

            <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
              {historyDates.length === 0 ? (
                <div style={{ opacity: 0.8 }}>Пока пусто. Сохрани тренировку — дата появится здесь.</div>
              ) : (
                historyDates.map((d) => (
                  <button
                    key={d}
                    style={styles.historyItem}
                    onClick={() => {
                      setDate(d);
                      setTab("workout");
                    }}
                  >
                    {d}
                  </button>
                ))
              )}
            </div>
          </div>
        ) : tab === "templates" ? (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={styles.card}>
              <div style={styles.cardTitle}>Шаблоны тренировок</div>

              <div style={styles.p}>
                Шаблоны хранятся <b>локально</b>. Позже можно перенести в Supabase.
              </div>

              <div style={{ display: "grid", gap: 8 }}>
                <div style={styles.rowBetween}>
                  <input
                    style={{ ...styles.input, flex: 1 }}
                    placeholder="Название нового шаблона"
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                  />
                  <button
                    style={styles.btn}
                    onClick={() => {
                      const name = tplName.trim();
                      if (!name) return toast("Введи название шаблона");
                      const t: Template = { id: uid("tpl"), name, exercises: [], createdAt: Date.now() };
                      saveTemplates([t, ...templates]);
                      setTplName("");
                      toast("Шаблон создан");
                    }}
                  >
                    Создать
                  </button>
                </div>

                <div style={styles.rowBetween}>
                  <input
                    style={{ ...styles.input, flex: 1 }}
                    placeholder="Создать шаблон из текущей тренировки (название)"
                    value={tplFromCurrentName}
                    onChange={(e) => setTplFromCurrentName(e.target.value)}
                  />
                  <button
                    style={styles.btnPrimary}
                    onClick={() => {
                      const name = tplFromCurrentName.trim();
                      if (!name) return toast("Введи название");
                      const t: Template = {
                        id: uid("tpl"),
                        name,
                        exercises: exercises.map((ex) => ({
                          name: ex.name,
                          defaultSets: ex.sets.map((s) => ({
                            reps: typeof s.reps === "number" ? s.reps : 0,
                            weight_kg: typeof s.weight_kg === "number" ? s.weight_kg : 0,
                          })),
                        })),
                        createdAt: Date.now(),
                      };
                      saveTemplates([t, ...templates]);
                      setTplFromCurrentName("");
                      toast("Шаблон сохранён");
                    }}
                    disabled={!exercises.length}
                    title={!exercises.length ? "Нет упражнений" : ""}
                  >
                    Сохранить из текущей
                  </button>
                </div>
              </div>
            </div>

            <div style={styles.card}>
              <div style={styles.cardTitle}>Список шаблонов</div>

              {templates.length === 0 ? (
                <div style={{ opacity: 0.8 }}>Шаблонов нет.</div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {templates.map((t) => (
                    <div key={t.id} style={styles.templateCard}>
                      <div style={styles.rowBetween}>
                        <div>
                          <div style={{ fontWeight: 950 }}>{t.name}</div>
                          <div style={{ opacity: 0.7, fontSize: 12, marginTop: 2 }}>
                            Упражнений: {t.exercises.length} • {new Date(t.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button
                            style={styles.btnPrimary}
                            onClick={async () => {
                              const ok = await confirmPopup("Применить шаблон", `Заменить текущие упражнения на «${t.name}»?`);
                              if (!ok) return;

                              setExercises(
                                t.exercises.map((ex, idx) => ({
                                  id: uid("ex"),
                                  name: ex.name,
                                  position: idx + 1,
                                  sets: (ex.defaultSets?.length ? ex.defaultSets : [{ reps: 8, weight_kg: 0 }]).map((s) => ({
                                    id: uid("set"),
                                    reps: s.reps,
                                    weight_kg: s.weight_kg,
                                  })),
                                }))
                              );
                              setTab("workout");
                              toast("Шаблон применён");
                              haptic("success");
                            }}
                          >
                            Применить
                          </button>
                          <button
                            style={styles.btnGhost}
                            onClick={async () => {
                              const ok = await confirmPopup("Удалить шаблон", `Удалить «${t.name}»?`);
                              if (!ok) return;
                              const next = templates.filter((x) => x.id !== t.id);
                              saveTemplates(next);
                              toast("Удалено");
                            }}
                          >
                            Удалить
                          </button>
                        </div>
                      </div>

                      {t.exercises.length ? (
                        <div style={{ marginTop: 10, display: "grid", gap: 4 }}>
                          {t.exercises.map((ex, i) => (
                            <div key={i} style={{ opacity: 0.88 }}>
                              • {ex.name} <span style={{ opacity: 0.65 }}>({(ex.defaultSets ?? []).length || 0} сетов)</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div style={{ opacity: 0.7, marginTop: 8 }}>Пустой шаблон</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : tab === "stats" ? (
          <div style={styles.card}>
            <div style={styles.cardTitle}>Статистика (по текущему экрану)</div>
            <div style={styles.p}>Пока статистика считается по выбранной дате. Позже добавим графики.</div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
              <div style={styles.badge}>
                Дата: <b>{date}</b>
              </div>
              <div style={styles.badge}>
                Упражнений: <b>{exercises.length}</b>
              </div>
              <div style={styles.badge}>
                Подходов: <b>{exercises.reduce((a, e) => a + e.sets.length, 0)}</b>
              </div>
              <div style={styles.badgeNeon}>
                Общий объём: <b>{formatKg(totalVolume)}</b> <span style={{ opacity: 0.8 }}>(кг×повт)</span>
              </div>
            </div>

            <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
              {exercises.length === 0 ? (
                <div style={{ opacity: 0.8 }}>Нет данных.</div>
              ) : (
                exercises
                  .slice()
                  .sort((a, b) => volumeForExercise(b) - volumeForExercise(a))
                  .map((ex) => (
                    <div key={ex.id} style={styles.statRow}>
                      <div style={{ fontWeight: 950 }}>{ex.name}</div>
                      <div style={{ opacity: 0.78, fontSize: 12, marginTop: 2 }}>
                        Сетов: {ex.sets.length} • Объём: <b>{formatKg(volumeForExercise(ex))}</b>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={styles.card}>
              <div style={styles.cardTitle}>Настройки</div>

              <div style={styles.p}>Экспорт/импорт и сброс локальных данных.</div>

              <div style={{ display: "grid", gap: 10 }}>
                <button
                  style={styles.btn}
                  onClick={() => {
                    const exportObj = {
                      version: 1,
                      telegramId,
                      historyDates,
                      templates,
                      draft: { date, title, notes, exercises },
                      exportedAt: new Date().toISOString(),
                    };
                    const text = JSON.stringify(exportObj, null, 2);
                    try {
                      navigator.clipboard.writeText(text);
                      toast("Экспорт скопирован в буфер ✅");
                    } catch {
                      window.prompt("Скопируй JSON:", text);
                    }
                  }}
                >
                  Экспорт (скопировать JSON)
                </button>

                <button
                  style={styles.btnGhost}
                  onClick={() => {
                    const s = window.prompt("Вставь JSON экспорта:");
                    if (!s) return;
                    const obj = safeJsonParse<any>(s, null);
                    if (!obj || typeof obj !== "object") return toast("Неверный JSON");

                    if (Array.isArray(obj.historyDates)) {
                      setHistoryDates(obj.historyDates);
                      localStorage.setItem(historyKey, JSON.stringify(obj.historyDates));
                    }
                    if (Array.isArray(obj.templates)) {
                      saveTemplates(obj.templates);
                    }
                    if (obj.draft && typeof obj.draft === "object") {
                      if (obj.draft.date) setDate(obj.draft.date);
                      setTitle(obj.draft.title ?? "");
                      setNotes(obj.draft.notes ?? "");
                      if (Array.isArray(obj.draft.exercises)) setExercises(obj.draft.exercises);
                      localStorage.setItem(draftKey, JSON.stringify(obj.draft));
                    }
                    toast("Импортировано ✅");
                  }}
                >
                  Импорт (вставить JSON)
                </button>

                <button
                  style={styles.btnDanger}
                  onClick={async () => {
                    const ok = await confirmPopup("Сброс", "Удалить шаблоны/историю/черновик на этом устройстве?");
                    if (!ok) return;
                    localStorage.removeItem(historyKey);
                    localStorage.removeItem(templatesKey);
                    localStorage.removeItem(draftKey);
                    setHistoryDates([]);
                    setTemplates([]);
                    clearWorkoutToEmpty();
                    toast("Сброшено");
                  }}
                >
                  Полный сброс (локальные данные)
                </button>
              </div>
            </div>

            <div style={styles.card}>
              <div style={styles.cardTitle}>Отладка</div>
              <pre style={styles.pre}>
{JSON.stringify(
  {
    BACKEND_URL,
    authStatus,
    telegramId,
    tgUser,
    initDataPreview: tgInitData ? tgInitData.slice(0, 80) + "…" : null,
  },
  null,
  2
)}
              </pre>
              {authError ? (
                <>
                  <div style={{ fontWeight: 950, color: stylesVars.danger, marginTop: 12 }}>Последняя ошибка:</div>
                  <pre style={styles.pre}>{JSON.stringify(authError, null, 2)}</pre>
                </>
              ) : null}
            </div>
          </div>
        )}
      </div>

      <div style={styles.footer}>
        <div style={{ opacity: 0.72 }}>
          {tab === "workout" ? "Совет: вводи вес и повторы, добавляй подходы копией — быстрее." : null}
        </div>
      </div>
    </div>
  );
}

function Tab({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ ...styles.tab, ...(active ? styles.tabActive : {}) }}>
      {label}
    </button>
  );
}

/* ============================
   STYLES (NEON GYM)
============================ */

const styles: Record<string, React.CSSProperties> = {
  page: {
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial",
    minHeight: "100vh",
    color: stylesVars.text,
    background: `
      radial-gradient(950px 520px at 12% -10%, rgba(255, 43, 214, 0.30), transparent 60%),
      radial-gradient(900px 520px at 96% 6%, rgba(0, 255, 209, 0.20), transparent 58%),
      radial-gradient(900px 620px at 45% 118%, rgba(139, 92, 246, 0.18), transparent 62%),
      linear-gradient(180deg, ${stylesVars.bg0} 0%, ${stylesVars.bg1} 55%, ${stylesVars.bg0} 100%)
    `,
  },

  header: {
    padding: "14px 14px 10px",
    background: "linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0.04))",
    borderBottom: `1px solid ${stylesVars.border}`,
    position: "sticky",
    top: 0,
    zIndex: 10,
    backdropFilter: "blur(16px)",
  },

  headerTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
    flexWrap: "wrap",
  },

  h1: { fontSize: 20, fontWeight: 990, letterSpacing: 0.2, lineHeight: 1.1 },
  h1Glow: {
    marginLeft: 6,
    padding: "2px 10px",
    borderRadius: 999,
    border: `1px solid rgba(0,255,209,0.22)`,
    background: "linear-gradient(135deg, rgba(0,255,209,0.18), rgba(255,43,214,0.14))",
    boxShadow: "0 0 28px rgba(0,255,209,0.10), 0 0 28px rgba(255,43,214,0.08)",
  },

  brandChip: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 10px",
    borderRadius: 999,
    border: `1px solid ${stylesVars.borderStrong}`,
    background: "rgba(0,0,0,0.20)",
    boxShadow: "0 18px 55px rgba(0,0,0,0.45)",
  },
  brandDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    background: `linear-gradient(135deg, ${stylesVars.neonCyan}, ${stylesVars.neonPink})`,
    boxShadow: "0 0 22px rgba(0,255,209,0.18), 0 0 22px rgba(255,43,214,0.12)",
  },

  sub: { marginTop: 4, fontSize: 13, opacity: 0.92 },
  sub2: { marginTop: 4, fontSize: 12, opacity: 0.78 },
  muted: { marginTop: 2, fontSize: 12, color: stylesVars.muted },

  tabs: {
    display: "flex",
    gap: 8,
    marginTop: 10,
    overflowX: "auto",
    paddingBottom: 6,
  },

  tab: {
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.06)",
    padding: "10px 14px",
    borderRadius: 999,
    fontSize: 13,
    cursor: "pointer",
    whiteSpace: "nowrap",
    color: stylesVars.text,
    boxShadow: "0 10px 22px rgba(0,0,0,0.22)",
  },

  tabActive: {
    borderColor: "rgba(0,255,209,0.35)",
    background: `linear-gradient(135deg, rgba(0,255,209,0.22), rgba(255,43,214,0.18))`,
    boxShadow:
      "0 18px 40px rgba(0,255,209,0.12), 0 18px 40px rgba(255,43,214,0.10), inset 0 1px 0 rgba(255,255,255,0.12)",
    transform: "translateY(-1px)",
  },

  body: { padding: 14, display: "grid", gap: 12 },
  footer: { padding: 14, paddingBottom: 20 },

  card: {
    background: "linear-gradient(180deg, rgba(255,255,255,0.09), rgba(255,255,255,0.05))",
    border: `1px solid ${stylesVars.border}`,
    borderRadius: 22,
    padding: 14,
    boxShadow: "0 22px 70px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.04) inset",
    backdropFilter: "blur(16px)",
  },

  cardTitle: { fontSize: 16, fontWeight: 990, marginBottom: 10 },
  p: { fontSize: 13, opacity: 0.88, lineHeight: 1.45, marginBottom: 10 },

  rowBetween: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" },

  grid2: { display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" },
  grid3: { display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" },
  grid4: { display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))" },
  twoCol: { display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))" },

  field: { display: "grid", gap: 6 },

  label: { fontSize: 12, opacity: 0.78, fontWeight: 900 },
  smallLabel: { fontSize: 12, opacity: 0.74, fontWeight: 950 },
  smallText: { fontSize: 13, opacity: 0.92, lineHeight: 1.35 },

  link: {
    fontSize: 13,
    color: stylesVars.neonCyan,
    textDecoration: "none",
    wordBreak: "break-word" as any,
    textShadow: "0 0 18px rgba(0,255,209,0.18)",
  },

  input: {
    border: `1px solid ${stylesVars.border}`,
    borderRadius: 14,
    padding: "12px 12px",
    fontSize: 14,
    outline: "none",
    background: "rgba(0,0,0,0.22)",
    color: stylesVars.text,
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.05)",
  },

  textarea: {
    border: `1px solid ${stylesVars.border}`,
    borderRadius: 14,
    padding: "12px 12px",
    fontSize: 14,
    outline: "none",
    minHeight: 90,
    resize: "vertical",
    background: "rgba(0,0,0,0.22)",
    color: stylesVars.text,
    boxShadow: "inset 0 1px 0 rgba(255,255,255,0.05)",
  },

  btn: {
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.07)",
    color: stylesVars.text,
    padding: "12px 14px",
    borderRadius: 14,
    cursor: "pointer",
    fontWeight: 990,
    fontSize: 13,
    boxShadow: "0 16px 40px rgba(0,0,0,0.35)",
  },

  btnGhost: {
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.04)",
    color: stylesVars.text,
    padding: "12px 14px",
    borderRadius: 14,
    cursor: "pointer",
    fontWeight: 990,
    fontSize: 13,
  },

  btnPrimary: {
    border: `1px solid rgba(0,255,209,0.28)`,
    background: `linear-gradient(135deg, rgba(0,255,209,0.22), rgba(255,43,214,0.18))`,
    color: "#fff",
    padding: "12px 14px",
    borderRadius: 14,
    cursor: "pointer",
    fontWeight: 999,
    fontSize: 13,
    boxShadow:
      "0 22px 60px rgba(0,255,209,0.14), 0 22px 60px rgba(255,43,214,0.10), inset 0 1px 0 rgba(255,255,255,0.12)",
    textShadow: "0 0 18px rgba(0,255,209,0.14)",
  },

  btnDanger: {
    border: `1px solid rgba(255,59,59,0.30)`,
    background: "rgba(255,59,59,0.12)",
    color: "#fff",
    padding: "12px 14px",
    borderRadius: 14,
    cursor: "pointer",
    fontWeight: 999,
    fontSize: 13,
    boxShadow: "0 22px 60px rgba(255,59,59,0.10)",
  },

  btnTiny: {
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.06)",
    color: stylesVars.text,
    padding: "9px 10px",
    borderRadius: 12,
    cursor: "pointer",
    fontWeight: 999,
    fontSize: 12,
  },

  btnDangerTiny: {
    border: `1px solid rgba(255,59,59,0.30)`,
    background: "rgba(255,59,59,0.12)",
    color: "#fff",
    padding: "9px 10px",
    borderRadius: 12,
    cursor: "pointer",
    fontWeight: 999,
    fontSize: 12,
  },

  badge: {
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.06)",
    padding: "8px 12px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 950,
    color: stylesVars.text,
    boxShadow: "0 14px 35px rgba(0,0,0,0.35)",
  },

  badgeNeon: {
    border: `1px solid rgba(0,255,209,0.22)`,
    background: "linear-gradient(135deg, rgba(0,255,209,0.12), rgba(255,43,214,0.10))",
    padding: "8px 12px",
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 999,
    color: stylesVars.text,
    boxShadow: "0 18px 45px rgba(0,255,209,0.10), 0 18px 45px rgba(255,43,214,0.08)",
    textShadow: "0 0 18px rgba(0,255,209,0.12)",
  },

  toast: {
    marginTop: 10,
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 12px",
    borderRadius: 999,
    background: "rgba(0,255,209,0.10)",
    border: "1px solid rgba(0,255,209,0.24)",
    color: stylesVars.text,
    fontSize: 12,
    fontWeight: 999,
    boxShadow: "0 18px 45px rgba(0,255,209,0.10)",
  },

  pre: {
    whiteSpace: "pre-wrap",
    background: "rgba(0,0,0,0.45)",
    color: "rgba(255,255,255,0.86)",
    borderRadius: 14,
    padding: 12,
    fontSize: 12,
    overflowX: "auto",
    border: `1px solid rgba(255,255,255,0.08)`,
  },

  empty: {
    border: `1px dashed rgba(255,255,255,0.14)`,
    borderRadius: 18,
    padding: 14,
    background: "rgba(255,255,255,0.04)",
    display: "grid",
    gap: 4,
  },

  exercise: {
    border: `1px solid ${stylesVars.border}`,
    borderRadius: 18,
    padding: 12,
    background: "rgba(0,0,0,0.18)",
    boxShadow: "0 18px 50px rgba(0,0,0,0.35)",
  },

  exerciseIndex: {
    width: 30,
    height: 30,
    borderRadius: 999,
    display: "grid",
    placeItems: "center",
    background: `linear-gradient(135deg, ${stylesVars.neonCyan}, ${stylesVars.neonPink})`,
    color: "#05060a",
    fontWeight: 999,
    fontSize: 12,
    boxShadow: "0 0 22px rgba(0,255,209,0.18), 0 0 22px rgba(255,43,214,0.12)",
  },

  setHeader: {
    display: "grid",
    gridTemplateColumns: "24px 1fr 1fr 1fr 44px",
    gap: 8,
    fontSize: 12,
    fontWeight: 990,
    opacity: 0.78,
    padding: "0 2px",
  },

  setRow: {
    display: "grid",
    gridTemplateColumns: "24px 1fr 1fr 1fr 44px",
    gap: 8,
    alignItems: "center",
  },

  historyItem: {
    textAlign: "left",
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.06)",
    padding: "12px 12px",
    borderRadius: 16,
    cursor: "pointer",
    fontWeight: 999,
    color: stylesVars.text,
    boxShadow: "0 16px 44px rgba(0,0,0,0.35)",
  },

  templateCard: {
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.06)",
    borderRadius: 18,
    padding: 12,
    boxShadow: "0 16px 44px rgba(0,0,0,0.35)",
  },

  statRow: {
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.06)",
    borderRadius: 16,
    padding: 12,
  },

  listItem: {
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.06)",
    borderRadius: 18,
    padding: 12,
    boxShadow: "0 16px 44px rgba(0,0,0,0.32)",
  },

  bookItem: {
    textAlign: "left",
    border: `1px solid ${stylesVars.border}`,
    background: "rgba(255,255,255,0.06)",
    padding: 12,
    borderRadius: 18,
    cursor: "pointer",
    color: stylesVars.text,
  },

  bookItemActive: {
    borderColor: "rgba(0,255,209,0.35)",
    boxShadow: "0 0 0 4px rgba(0,255,209,0.12), 0 18px 50px rgba(0,0,0,0.35)",
  },
};