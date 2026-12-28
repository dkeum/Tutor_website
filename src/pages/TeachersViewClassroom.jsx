// Why do I want to create this page? 

// During my group tutoring I want to be able to keep track of students who are
// (1) doing homework 
// (2) view their performance 
// (3) Keep track of current curriculum
// (4) keep track of their final exam grades
// (5) keep track of their attendance


// Features I need in order to implement this page:
// Only the teacher can view this page, which will be locaetd on the sidebar of the teacher's dashboard.
// this means we need to change the db schema to include a teacher ID in the class schema, and then we can query the classes that belong to that teacher ID.

// a class ID - code to switch between classes
// adding a student ID to a class with recommendations for search feature
// a student ID to remove from a class
// A collective group performance graph for a test or a homework grade
// graph for Homework for particular topics in a section that were due.
// this means that linear relations has domain and range, open and closed dots, piece wise functions, vertical line test, etc, grouping all of this data together. 
// a dashed line to show on the graph to show that's the recommended level of performance for the class.
// a way to choose a selection of homework sections and graph them with students scores and save the results and load it in as default for next time the page is loaded

import React, { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";

import StudentHistory from "./StudentHistory";
import CurriculumPlanner from "./CurriculumPlanner";
import { supabase } from "../db/supabaseclient";



const API_BASE =
    import.meta.env.VITE_ENVIRONMENT === "DEVELOPMENT"
        ? "http://localhost:3000"
        : "https://mathamagic-backend.vercel.app";

const api = axios.create({ baseURL: API_BASE, withCredentials: true });

api.interceptors.request.use(async (config) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) config.headers.Authorization = `Bearer ${session.access_token}`;
    return config;
});

const BAD_RESPONSE = "Unexpected response from the server.";

const card = "bg-white border border-gray-200 rounded-xl p-4";
const input = "border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white text-gray-800";
const button = "rounded-lg px-4 py-2 text-sm font-bold text-white bg-[#5d3fd3] disabled:opacity-40";
const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const today = () => new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD

// Bars = scores, dashed line = recommended level, dot = the highlighted student
function ScoreChart({ bars, target }) {
    if (!bars.length) return <p className="text-sm text-gray-500">Nothing to graph yet.</p>;
    const width = Math.max(560, bars.length * 90 + 40);
    const y = (v) => 210 - v * 1.9;
    const step = (width - 40) / bars.length;
    return (
        <div className="overflow-x-auto">
            <svg width={width} height="250" role="img" aria-label={`Scores against a ${target}% target`}>
                {[0, 25, 50, 75, 100].map((v) => (
                    <g key={v}>
                        <line x1="32" x2={width} y1={y(v)} y2={y(v)} stroke="#eee" />
                        <text x="0" y={y(v) + 4} fontSize="11" fill="#9ca3af">{v}</text>
                    </g>
                ))}
                {bars.map((b, i) => {
                    const x = 40 + i * step + step / 2;
                    return (
                        <g key={b.key}>
                            <title>{`${b.label}: ${b.value ?? "no scores"}${b.value == null ? "" : "%"} ${b.note || ""}`}</title>
                            {b.value != null && (
                                <>
                                    <rect x={x - 22} y={y(b.value)} width="44" height={b.value * 1.9} rx="4" fill="#5d3fd3" />
                                    <text x={x} y={y(b.value) - 5} fontSize="11" textAnchor="middle" fill="#374151">{b.value}%</text>
                                </>
                            )}
                            {b.dot != null && <circle cx={x} cy={y(b.dot)} r="6" fill="#111827" stroke="#fff" strokeWidth="2" />}
                            <text x={x} y="228" fontSize="11" textAnchor="middle" fill="#374151">{String(b.label ?? "").slice(0, 13)}</text>
                            <text x={x} y="242" fontSize="10" textAnchor="middle" fill="#9ca3af">{b.note}</text>
                        </g>
                    );
                })}
                <line x1="32" x2={width} y1={y(target)} y2={y(target)} stroke="#fd8b00" strokeWidth="2" strokeDasharray="7 5" />
            </svg>
        </div>
    );
}

const TeacherViewDashboard = () => {
    const [classrooms, setClassrooms] = useState(null);
    const [classroomId, setClassroomId] = useState("");
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [newName, setNewName] = useState("");
    const [query, setQuery] = useState("");
    const [matches, setMatches] = useState([]);
    const [selected, setSelected] = useState(null); // null = every worksheet
    const [byTopic, setByTopic] = useState(false);
    const [target, setTarget] = useState(75);
    const [highlight, setHighlight] = useState("");
    const [date, setDate] = useState(today());
    const [marks, setMarks] = useState({});
    const [hwId, setHwId] = useState("");
    const [due, setDue] = useState("");
    const [saved, setSaved] = useState("");
    const loadedPrefs = useRef("");
    const current = useRef("");
    const [tab, setTab] = useState("overview");
    current.current = classroomId;

    const fail = (e) => setError(e.response?.data?.error || "That didn't work. Check your connection and try again.");

    const load = useCallback(async (id) => {
        try {
            const res = await api.get("/teacher/view-classroom", { params: { classroom_id: id } });
            if (current.current !== id) return; // teacher switched classes meanwhile
            if (!res.data?.classroom) return setError(BAD_RESPONSE);
            setData(res.data);
            if (loadedPrefs.current !== id) {
                const prefs = res.data.classroom.dashboard_prefs || {};
                setSelected(prefs.selected ?? null);
                setByTopic(!!prefs.byTopic);
                setTarget(Number(res.data.classroom.target_score));
                loadedPrefs.current = id;
            }
        } catch (e) { fail(e); }
    }, []);

    useEffect(() => {
        api.get("/teacher/classrooms")
            .then(({ data }) => {
                if (!Array.isArray(data)) return setError(BAD_RESPONSE);
                setClassrooms(data);
                setClassroomId(data[0]?.id || "");
            })
            .catch(fail);
    }, []);

    useEffect(() => {
        setData(null); setError(""); setQuery(""); setHighlight(""); setSaved(""); setMarks({});
        loadedPrefs.current = "";
        if (classroomId) load(classroomId);
    }, [classroomId, load]);

    // Student suggestions, debounced
    useEffect(() => {
        let stale = false;
        setMatches([]);
        if (query.trim().length < 2) return;
        const t = setTimeout(() => {
            api.get("/teacher/search-students", { params: { classroom_id: classroomId, q: query } })
                .then((r) => !stale && setMatches(Array.isArray(r.data) ? r.data : []))
                .catch(fail);
        }, 300);
        return () => { stale = true; clearTimeout(t); };
    }, [query, classroomId]);

    // Show the stored attendance for the chosen date
    useEffect(() => {
        setMarks(Object.fromEntries((data?.attendance || [])
            .filter((a) => a.session_date === date).map((a) => [a.student_id, a.status])));
    }, [data, date]);

    const mutate = async (request) => {
        setBusy(true); setError("");
        try { await request(); await load(classroomId); return true; }
        catch (e) { fail(e); return false; }
        finally { setBusy(false); }
    };

    const createClassroom = async () => {
        setBusy(true); setError("");
        try {
            const { data: room } = await api.post("/teacher/classrooms", { name: newName });
            if (!room?.id) return setError(BAD_RESPONSE);
            setClassrooms((list) => [...list, room]);
            setClassroomId(room.id);
            setNewName("");
        } catch (e) { fail(e); }
        finally { setBusy(false); }
    };

    if (!classrooms) return <div className="p-6 text-gray-600">{error || "Loading your classes…"}</div>;

    const students = data?.students || [];
    const assignments = data?.assignments || [];
    const library = data?.library || [];
    const attendance = data?.attendance || [];
    const finalExams = data?.finalExams || {};
    const cid = { classroom_id: classroomId };
    const isOn = (id) => selected === null || selected.includes(id);
    const shown = assignments.filter((a) => isOn(a.id));

    const scoresOf = (a) => students.map((s) => a.scores[s.id]).filter((v) => v != null);
    const groups = byTopic
        ? Object.values(shown.reduce((acc, a) => {
            (acc[a.topic] ||= { key: a.topic, label: a.topic, items: [] }).items.push(a);
            return acc;
        }, {}))
        : shown.map((a) => ({ key: a.id, label: a.topic_name, items: [a] }));
    const homeworkBars = groups.map((g) => {
        const all = g.items.flatMap(scoresOf);
        return {
            key: g.key,
            label: g.label,
            value: avg(all),
            dot: highlight ? avg(g.items.map((a) => a.scores[highlight]).filter((v) => v != null)) : null,
            note: `${all.length}/${g.items.length * students.length} done`,
        };
    });
    const examBars = students.filter((s) => finalExams[s.id]).map((s) => ({
        key: s.id, label: s.name, value: Math.round(finalExams[s.id].total_score),
    }));

    const attendanceRate = (id) => {
        const rows = attendance.filter((a) => a.student_id === id);
        return rows.length ? `${Math.round((rows.filter((a) => a.status !== "absent").length / rows.length) * 100)}%` : "–";
    };

    const toggle = (id) => {
        const now = selected ?? assignments.map((a) => a.id);
        setSelected(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
        setSaved("");
    };

    return (
        <div className="p-4 md:p-6 flex flex-col gap-4 text-left" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
            <header className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-extrabold text-gray-900 mr-auto">My classes</h1>
                {classrooms.length > 0 && (
                    <select className={input} aria-label="Class" value={classroomId} onChange={(e) => setClassroomId(e.target.value)}>
                        {classrooms.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.join_code})</option>)}
                    </select>
                )}
                <input className={input} placeholder="New class name" value={newName} onChange={(e) => setNewName(e.target.value)} />
                <button className={button} disabled={busy || !newName.trim()} onClick={createClassroom}>Create class</button>
            </header>

            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {!classroomId && <p className="text-gray-600">Create your first class to start adding students.</p>}
            {classroomId && !data && !error && <p className="text-gray-600">Loading class…</p>}

            {data && (
                <>
                    <nav className="flex gap-2 border-b border-gray-200">
                        {[["overview", "Overview"], ["history", "Homework history"], ["curriculum", "Curriculum"]].map(([key, label]) => (
                            <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}
                                className={`px-4 py-2 text-sm font-bold border-b-2 ${tab === key ? "border-[#5d3fd3] text-[#5d3fd3]" : "border-transparent text-gray-500"}`}>
                                {label}
                            </button>
                        ))}
                    </nav>

                    {tab === "curriculum" && (
                        <CurriculumPlanner key={classroomId} api={api} classroom={data.classroom}
                            assignments={assignments} busy={busy}
                            save={(body) => mutate(() => api.patch("/teacher/curriculum", { ...cid, ...body }))} />
                    )}

                    {tab === "history" && (
                        <StudentHistory key={classroomId} api={api} classroomId={classroomId} students={students} target={target} />
                    )}

                    {tab === "overview" && (
                        <>
                            <section className={card}>
                                <h2 className="font-bold text-gray-800 mb-3">Homework performance</h2>
                                <div className="flex flex-wrap gap-3 mb-3 text-sm text-gray-700">
                                    {assignments.map((a) => (
                                        <label key={a.id} className="flex items-center gap-1">
                                            <input type="checkbox" checked={isOn(a.id)} onChange={() => toggle(a.id)} />
                                            {a.topic_name} ({a.access_code})
                                        </label>
                                    ))}
                                </div>
                                <div className="flex flex-wrap items-center gap-3 mb-3 text-sm text-gray-700">
                                    <label className="flex items-center gap-1">
                                        <input type="checkbox" checked={byTopic} onChange={(e) => setByTopic(e.target.checked)} />
                                        Group by topic
                                    </label>
                                    <label>Target %{" "}
                                        <input type="number" min="0" max="100" className={`${input} w-20`} value={target}
                                            onChange={(e) => { setTarget(Number(e.target.value)); setSaved(""); }} />
                                    </label>
                                    <select className={input} aria-label="Highlight a student" value={highlight} onChange={(e) => setHighlight(e.target.value)}>
                                        <option value="">Class average only</option>
                                        {students.map((s) => <option key={s.id} value={s.id}>Also show {s.name}</option>)}
                                    </select>
                                    <button className={button} disabled={busy} onClick={async () => {
                                        const ok = await mutate(() => api.patch("/teacher/preferences", {
                                            ...cid, target_score: target, dashboard_prefs: { selected, byTopic },
                                        }));
                                        if (ok) setSaved("View saved");
                                    }}>Save view</button>
                                    <span aria-live="polite" className="text-green-700">{saved}</span>
                                </div>
                                <ScoreChart bars={homeworkBars} target={target} />
                            </section>

                            <section className={card}>
                                <h2 className="font-bold text-gray-800 mb-3">Assigned curriculum</h2>
                                <div className="flex flex-wrap gap-2 mb-3">
                                    <select className={input} aria-label="Worksheet" value={hwId} onChange={(e) => setHwId(e.target.value)}>
                                        <option value="">Choose a worksheet</option>
                                        {library.map((h) => <option key={h.id} value={h.id}>Grade {h.grade}: {h.topic_name} ({h.access_code})</option>)}
                                    </select>
                                    <input type="date" className={input} aria-label="Due date" value={due} onChange={(e) => setDue(e.target.value)} />
                                    <button className={button} disabled={busy || !hwId || !due} onClick={async () => {
                                        const id = Number(hwId);
                                        const ok = await mutate(() => api.post("/teacher/assign-homework", {
                                            ...cid, homework_id: id, due_at: new Date(`${due}T23:59:59`).toISOString(),
                                        }));
                                        if (ok) { setSelected((s) => (s && !s.includes(id) ? [...s, id] : s)); setHwId(""); }
                                    }}>Assign</button>
                                </div>
                                <ul className="divide-y divide-gray-100 text-sm text-gray-700">
                                    {assignments.map((a) => {
                                        const missing = students.filter((s) => a.scores[s.id] == null);
                                        const overdue = new Date(a.due_at) < new Date();
                                        return (
                                            <li key={a.id} className="py-2 flex flex-wrap gap-x-4">
                                                <b>{a.topic_name}</b>
                                                <span>Due {new Date(a.due_at).toLocaleDateString()}</span>
                                                <span className={overdue && missing.length ? "text-red-600" : "text-gray-500"}>
                                                    {missing.length ? `${overdue ? "Missing" : "Not yet in"}: ${missing.map((s) => s.name).join(", ")}` : students.length ? "Everyone submitted" : ""}
                                                </span>
                                                <button className="ml-auto text-red-600" disabled={busy}
                                                    onClick={() => mutate(() => api.delete("/teacher/assign-homework", { params: { ...cid, homework_id: a.id } }))}>
                                                    Unassign
                                                </button>
                                            </li>
                                        );
                                    })}
                                    {!assignments.length && <li className="py-2 text-gray-500">Assign a worksheet to start tracking it.</li>}
                                </ul>
                            </section>

                            <section className={card}>
                                <h2 className="font-bold text-gray-800 mb-3">Students</h2>
                                <input className={`${input} w-full max-w-md`} placeholder="Add a student by name or email"
                                    value={query} onChange={(e) => setQuery(e.target.value)} />
                                {matches.length > 0 && (
                                    <ul className="max-w-md border border-gray-200 rounded-lg mt-1 text-sm">
                                        {matches.map((m) => (
                                            <li key={m.id}>
                                                <button className="w-full text-left px-3 py-2 text-gray-700 hover:bg-indigo-50" disabled={busy}
                                                    onClick={async () => {
                                                        if (await mutate(() => api.post("/teacher/add-student", { ...cid, student_id: m.id }))) setQuery("");
                                                    }}>
                                                    Add {m.name}, grade {m.grade || "not set"} ({m.email})
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}

                                <div className="flex flex-wrap items-center gap-3 my-3 text-sm text-gray-700">
                                    <label>Attendance for <input type="date" className={input} value={date} onChange={(e) => setDate(e.target.value)} /></label>
                                    <button className={button} disabled={busy || !date || !Object.keys(marks).length}
                                        onClick={() => mutate(() => api.put("/teacher/attendance", {
                                            ...cid, session_date: date,
                                            records: Object.entries(marks).map(([student_id, status]) => ({ student_id, status })),
                                        }))}>Save attendance</button>
                                </div>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-sm text-gray-700 whitespace-nowrap">
                                        <thead>
                                            <tr className="text-left text-gray-500">
                                                <th className="p-2">Student</th><th className="p-2">This date</th><th className="p-2">Attendance</th>
                                                <th className="p-2">Final exam</th>
                                                {shown.map((a) => <th key={a.id} className="p-2">{a.access_code}</th>)}
                                                <th />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {students.map((s) => (
                                                <tr key={s.id} className="border-t border-gray-100">
                                                    <td className="p-2 font-semibold">{s.name}</td>
                                                    <td className="p-2">
                                                        <select className={input} aria-label={`Attendance for ${s.name}`} value={marks[s.id] || ""}
                                                            onChange={(e) => setMarks((m) => {
                                                                const next = { ...m, [s.id]: e.target.value };
                                                                if (!e.target.value) delete next[s.id];
                                                                return next;
                                                            })}>
                                                            <option value="">Not marked</option>
                                                            <option value="present">Present</option>
                                                            <option value="late">Late</option>
                                                            <option value="absent">Absent</option>
                                                        </select>
                                                    </td>
                                                    <td className="p-2">{attendanceRate(s.id)}</td>
                                                    <td className="p-2">{finalExams[s.id] ? `${Math.round(finalExams[s.id].total_score)}%` : "–"}</td>
                                                    {shown.map((a) => {
                                                        const v = a.scores[s.id];
                                                        return (
                                                            <td key={a.id} className={`p-2 ${v != null && v < target ? "text-red-600 font-semibold" : ""}`}>
                                                                {v == null ? "–" : `${v}%${a.onTime[s.id] ? "" : " (late)"}`}
                                                            </td>
                                                        );
                                                    })}
                                                    <td className="p-2">
                                                        <button className="text-red-600" disabled={busy} onClick={() => {
                                                            if (window.confirm(`Remove ${s.name} from this class?`))
                                                                mutate(() => api.delete("/teacher/remove-student", { params: { ...cid, student_id: s.id } }));
                                                        }}>Remove</button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                    {!students.length && <p className="text-sm text-gray-500 p-2">Search above to add your first student.</p>}
                                </div>
                            </section>

                            <section className={card}>
                                <h2 className="font-bold text-gray-800 mb-3">Latest final exam scores</h2>
                                <ScoreChart bars={examBars} target={target} />
                            </section>
                        </>
                    )}
                </>
            )}
        </div>
    );
};

export default TeacherViewDashboard;