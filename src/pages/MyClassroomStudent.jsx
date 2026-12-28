/**
 * MyClassroomStudent.jsx
 * 
 * This page displays the student's classroom information, including upcoming and past homework assignments,
 * as well as a chart of class marks. It fetches data from the backend API and handles user interactions.
 * 
 * 
 * For each grade, it would be nice to show the schedule. What comin up next and what's been covered. 
 * 
 */








import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import axios from 'axios'
import LoggedInLayout from '../components/LoggedInLayout' // <- adjust path
import { supabase } from '../db/supabaseclient'


import CurriculumSchedule from './CurriculumSchedule'


const API_BASE =
    import.meta.env.VITE_ENVIRONMENT === 'DEVELOPMENT'
        ? 'http://localhost:3000'
        : 'https://mathamagic-backend.vercel.app'

const RED = '#dc2626'
const PURPLE = '#5d3fd3'
const card = 'bg-white border border-gray-200 rounded-xl p-4'
const formatDate = (d) => new Date(d).toLocaleDateString([], { dateStyle: 'medium' })


// One bar per submitted mark. No names: red is you, purple is everyone else.
function MarksChart({ scores }) {
    const width = Math.max(320, scores.length * 44 + 40)
    const y = (v) => 180 - v * 1.6
    return (
        <div className="overflow-x-auto">
            <svg width={width} height="195" role="img"
                aria-label={`Class marks: ${scores.map((s) => `${s.score}%${s.mine ? ' (you)' : ''}`).join(', ')}`}>
                {[0, 50, 100].map((v) => (
                    <g key={v}>
                        <line x1="30" x2={width} y1={y(v)} y2={y(v)} stroke="#eee" />
                        <text x="0" y={y(v) + 4} fontSize="11" fill="#9ca3af">{v}</text>
                    </g>
                ))}
                {scores.map((s, i) => {
                    const x = 40 + i * 44
                    return (
                        <g key={i}>
                            <rect x={x} y={y(s.score)} width="30" height={s.score * 1.6} rx="3" fill={s.mine ? RED : PURPLE} />
                            <text x={x + 15} y={y(s.score) - 4} fontSize="11" textAnchor="middle" fill="#374151">{s.score}%</text>
                            {s.mine && <text x={x + 15} y="193" fontSize="11" textAnchor="middle" fill={RED} fontWeight="700">You</text>}
                        </g>
                    )
                })}
            </svg>
        </div>
    )
}

function HomeworkTable({ title, rows, empty, past }) {
    return (
        <section className={`${card} overflow-x-auto`}>
            <h2 className="font-bold text-gray-800 mb-3">{title}</h2>
            {!rows.length ? (
                <p className="text-sm text-gray-500">{empty}</p>
            ) : (
                <table className="w-full text-sm text-gray-700 whitespace-nowrap">
                    <thead>
                        <tr className="text-left text-gray-500">
                            <th className="p-2">Worksheet</th>
                            <th className="p-2">Code</th>
                            <th className="p-2">Due</th>
                            <th className="p-2">Your mark</th>
                            <th className="p-2">Submitted</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((a) => (
                            <tr key={a.id} className="border-t border-gray-100">
                                <td className="p-2 font-semibold">{a.topic_name}</td>
                                <td className="p-2">{a.access_code}</td>
                                <td className="p-2">{formatDate(a.due_at)}</td>
                                <td className="p-2">
                                    {a.score !== null ? `${a.score}%` : past ? <span className="text-red-600">Missing</span> : 'Not done yet'}
                                </td>
                                <td className="p-2">
                                    {a.submitted_at ? `${formatDate(a.submitted_at)}${a.onTime ? '' : ' (late)'}` : '–'}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </section>
    )
}

const MyClassroomStudent = () => {
    const [classrooms, setClassrooms] = useState(null) // null = loading
    const [classroomId, setClassroomId] = useState('')
    const [error, setError] = useState('')

    useEffect(() => {
        let stale = false

        const load = async () => {
            try {
                const { data: { session } } = await supabase.auth.getSession()
                if (!session) {
                    if (!stale) setError('Please log in again.')
                    return
                }

                const { data } = await axios.get(`${API_BASE}/student/my-classroom`, {
                    headers: { Authorization: `Bearer ${session.access_token}` },
                    withCredentials: true,
                })
                if (stale) return
                if (!Array.isArray(data?.classrooms)) return setError('Unexpected response from the server.')
                setClassrooms(data.classrooms)
                setClassroomId(data.classrooms[0]?.id || '')
            } catch (err) {
                if (!stale) setError(err.response?.data?.error || "Couldn't load your classroom. Please refresh.")
            }
        }

        load()
        return () => { stale = true }
    }, [])

    const room = classrooms?.find((c) => c.id === classroomId)
    const now = new Date()
    const assignments = room?.assignments || []
    const upcoming = assignments.filter((a) => new Date(a.due_at) >= now)
    const past = assignments.filter((a) => new Date(a.due_at) < now).reverse() // newest first
    const charted = assignments.filter((a) => a.classScores.length)

    return (
        <LoggedInLayout>
            <div className="p-4 md:p-6 flex flex-col gap-4 text-left" style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}>
                <header className="flex flex-wrap items-center gap-3">
                    <h1 className="text-2xl font-extrabold text-gray-900 mr-auto">
                        {room ? room.name : 'My Classroom'}
                    </h1>
                    {classrooms?.length > 1 && (
                        <select aria-label="Class" className="border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white text-gray-800"
                            value={classroomId} onChange={(e) => setClassroomId(e.target.value)}>
                            {classrooms.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                    )}
                </header>

                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
                {!error && !classrooms && <p className="text-gray-600">Loading your classroom…</p>}

                {classrooms?.length === 0 && (
                    <p className={`${card} text-gray-700`}>
                        You are not enrolled in any class. Please contact your tutor to join a class.
                    </p>
                )}

                {room && (
                    <>
                        <p className="text-sm text-gray-500">
                            Do your worksheets on the <Link className="text-indigo-600 underline" to="/homework/logged-in">Worksheets page</Link> using the code shown.
                        </p>
                        <CurriculumSchedule curriculum={room.curriculum} schedule={room.schedule} assignments={assignments} />
                        <HomeworkTable title="Upcoming homework" rows={upcoming} empty="No upcoming homework." />
                        <HomeworkTable title="Past homework" rows={past} empty="No past homework yet." past />

                        <section className={card}>
                            <h2 className="font-bold text-gray-800 mb-1">Class marks</h2>
                            <p className="text-sm text-gray-500 mb-3">Red is your mark. Purple marks are your classmates.</p>
                            {!charted.length && <p className="text-sm text-gray-500">No marks to show yet.</p>}
                            <div className="grid gap-4 lg:grid-cols-2">
                                {charted.map((a) => (
                                    <div key={a.id} className="min-w-0">
                                        <h3 className="text-sm font-semibold text-gray-700 mb-1">{a.topic_name}</h3>
                                        <MarksChart scores={a.classScores} />
                                    </div>
                                ))}
                            </div>
                        </section>
                    </>
                )}
            </div>
        </LoggedInLayout>
    )
}

export default MyClassroomStudent