import React from 'react'
import { withStatus, niceDate } from './curriculumStatus'

const DAYS_AHEAD = 14

function Unit({ u, label }) {
    return (
        <li className="py-2 border-t border-gray-100">
            <div className="flex flex-wrap gap-x-3 text-sm">
                <b className="text-gray-800 mr-auto">{u.t}</b>
                <span className="text-gray-500">{label}</span>
            </div>
            <p className="text-sm text-gray-600">{u.c.join(', ')}</p>
        </li>
    )
}

export default function CurriculumSchedule({ curriculum, schedule, assignments }) {
    const card = 'bg-white border border-gray-200 rounded-xl p-4'
    if (!curriculum) {
        return <p className={`${card} text-sm text-gray-500`}>Your tutor hasn't set a schedule for this class yet.</p>
    }

    const now = new Date()
    const end = new Date(now)
    end.setDate(end.getDate() + DAYS_AHEAD)
    const horizon = end.toLocaleDateString('en-CA')

    const units = withStatus(curriculum.units, schedule).sort((a, b) => (a.start || '9').localeCompare(b.start || '9'))
    const current = units.filter((u) => u.status === 'Now')
    const coming = units.filter((u) => u.status === 'Coming up')
    const soon = coming.filter((u) => u.start <= horizon)
    const later = [...coming.filter((u) => u.start > horizon), ...units.filter((u) => u.status === 'Not scheduled')]
    const covered = units.filter((u) => u.status === 'Covered')
    const due = assignments.filter((a) => new Date(a.due_at) >= now && new Date(a.due_at) <= end)
    const starts = (u) => (u.start ? `Starts ${niceDate(u.start)}` : 'Date to be set')

    return (
        <section className={card}>
            <h2 className="font-bold text-gray-800">Next two weeks</h2>
            <p className="text-sm text-gray-500 mb-2">{curriculum.name}, through {niceDate(horizon)}</p>

            <ul>
                {current.map((u) => <Unit key={u.k} u={u} label="Learning now" />)}
                {soon.map((u) => <Unit key={u.k} u={u} label={starts(u)} />)}
            </ul>
            {!current.length && !soon.length && (
                <p className="text-sm text-gray-500 py-2">No topics are scheduled in the next two weeks.</p>
            )}

            {due.length > 0 && (
                <div className="border-t border-gray-100 py-2 text-sm text-gray-700">
                    <b>Worksheets due</b>
                    {due.map((a) => (
                        <p key={a.id}>
                            {niceDate(new Date(a.due_at).toLocaleDateString('en-CA'))}: {a.topic_name} ({a.access_code}){a.score !== null && `, done (${a.score}%)`}
                        </p>
                    ))}
                </div>
            )}

            {later.length > 0 && (
                <>
                    <h3 className="font-bold text-gray-800 mt-3">Upcoming topics</h3>
                    <ul>{later.map((u) => <Unit key={u.k} u={u} label={starts(u)} />)}</ul>
                </>
            )}

            {covered.length > 0 && (
                <details className="mt-3">
                    <summary className="cursor-pointer text-sm font-bold text-gray-700">Covered topics ({covered.length})</summary>
                    <ul>{covered.map((u) => <Unit key={u.k} u={u} label={`Started ${niceDate(u.start)}`} />)}</ul>
                </details>
            )}
        </section>
    )
}