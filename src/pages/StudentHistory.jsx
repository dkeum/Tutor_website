import React, { useEffect, useState } from "react";

const card = "bg-white border border-gray-200 rounded-xl p-4";

export default function StudentHistory({ api, classroomId, students, target }) {
    const [studentId, setStudentId] = useState("");
    const [rows, setRows] = useState(null); // null = loading
    const [error, setError] = useState("");

    useEffect(() => {
        if (!studentId) return;
        let stale = false; // ignore replies for a student no longer selected
        setRows(null);
        setError("");
        api.get("/teacher/student-history", { params: { classroom_id: classroomId, student_id: studentId } })
            .then(({ data }) => {
                if (stale) return;
                if (Array.isArray(data)) setRows(data);
                else setError("Unexpected response from the server.");
            })
            .catch((e) => !stale && setError(e.response?.data?.error || "Couldn't load the history. Click the student again."));
        return () => { stale = true; };
    }, [api, classroomId, studentId]);

    const selected = students.find((s) => s.id === studentId);

    if (!students.length) {
        return <p className={`${card} text-sm text-gray-500`}>Add students on the Overview tab to see their history.</p>;
    }

    return (
        <div className="flex flex-col md:flex-row gap-4 items-start">
            <ul className={`${card} w-full md:w-56 shrink-0 flex flex-col gap-1`}>
                {students.map((s) => (
                    <li key={s.id}>
                        <button
                            aria-pressed={s.id === studentId}
                            onClick={() => setStudentId(s.id)}
                            className={`w-full text-left rounded-lg px-3 py-2 text-sm font-semibold ${s.id === studentId ? "bg-[#5d3fd3] text-white" : "text-gray-700 hover:bg-indigo-50"}`}
                        >
                            {s.name}
                        </button>
                    </li>
                ))}
            </ul>

            <section className={`${card} flex-1 w-full overflow-x-auto`}>
                {!selected ? (
                    <p className="text-sm text-gray-500">Click a student to see their homework history.</p>
                ) : error ? (
                    <p role="alert" className="text-sm text-red-600">{error}</p>
                ) : !rows ? (
                    <p className="text-sm text-gray-500">Loading…</p>
                ) : (
                    <>
                        <h2 className="font-bold text-gray-800 mb-3">{selected.name}'s homework history</h2>
                        {!rows.length ? (
                            <p className="text-sm text-gray-500">No submissions yet.</p>
                        ) : (
                            <table className="w-full text-sm text-gray-700 whitespace-nowrap">
                                <thead>
                                    <tr className="text-left text-gray-500">
                                        <th className="p-2">Submitted</th>
                                        <th className="p-2">Worksheet</th>
                                        <th className="p-2">Score</th>
                                        <th className="p-2">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((r) => {
                                        const pct = Math.round((r.num_correct / r.total_questions) * 100);
                                        const status = !r.due_at ? "Not assigned"
                                            : new Date(r.submitted_at) <= new Date(r.due_at) ? "On time" : "Late";
                                        return (
                                            <tr key={r.id} className="border-t border-gray-100">
                                                <td className="p-2">{new Date(r.submitted_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</td>
                                                <td className="p-2">{r.topic_name} ({r.access_code})</td>
                                                <td className={`p-2 ${pct < target ? "text-red-600 font-semibold" : ""}`}>
                                                    {r.num_correct}/{r.total_questions} ({pct}%)
                                                </td>
                                                <td className="p-2">{status}</td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        )}
                    </>
                )}
            </section>
        </div>
    );
}
