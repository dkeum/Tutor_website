import React, { useEffect, useState } from 'react'
import { withStatus } from './curriculumStatus'

const field = 'border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white text-gray-800'
const button = 'rounded-lg px-4 py-2 text-sm font-bold text-white bg-[#5d3fd3] disabled:opacity-40'

export default function CurriculumPlanner({ api, classroom, assignments, busy, save }) {
    const [list, setList] = useState([])
    const [id, setId] = useState(classroom.curriculum_id || '')
    const [schedule, setSchedule] = useState(classroom.schedule || {})
    const [first, setFirst] = useState('')
    const [weeks, setWeeks] = useState(2)
    const [message, setMessage] = useState('')

    useEffect(() => {
        api.get('/teacher/curricula')
            .then((r) => setList(Array.isArray(r.data) ? r.data : []))
            .catch(() => setMessage("Couldn't load the curricula. Refresh to try again."))
    }, [api])

    const chosen = list.find((c) => c.id === Number(id))
    const units = withStatus(chosen?.units, schedule)
    const change = (next) => { setSchedule(next); setMessage('') }

    const fill = () => change(Object.fromEntries(chosen.units.map((u, i) => {
        const d = new Date(`${first}T12:00:00`)
        d.setDate(d.getDate() + i * weeks * 7)
        return [u.k, d.toLocaleDateString('en-CA')]
    })))

    return (
        <section className="bg-white border border-gray-200 rounded-xl p-4 flex flex-col gap-3 text-sm text-gray-700">
            <div className="flex flex-wrap items-center gap-3">
                <select className={field} aria-label="Curriculum" value={id}
                    onChange={(e) => { setId(e.target.value); change({}) }}>
                    <option value="">Choose a curriculum</option>
                    {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {chosen && (
                    <>
                        <label>First class <input type="date" className={field} value={first} onChange={(e) => setFirst(e.target.value)} /></label>
                        <label>Weeks per unit <input type="number" min="1" className={`${field} w-20`} value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} /></label>
                        <button className={button} disabled={!first || weeks < 1} onClick={fill}>Fill dates</button>
                    </>
                )}
            </div>
            {units.map((u) => {
                const set = assignments.filter((a) => u.w.includes(a.access_code))
                const scores = set.flatMap((a) => Object.values(a.scores))
                return (
                    <div key={u.k} className="border-t border-gray-100 pt-2 flex flex-wrap items-center gap-3">
                        <div className="mr-auto">
                            <b>{u.t}</b> <span className="text-gray-500">{u.status}</span>
                            <div className="text-gray-500">
                                {u.w.length ? `${set.length} of ${u.w.length} worksheets assigned` : 'No worksheets linked'}
                                {scores.length > 0 && `, class average ${Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)}%`}
                            </div>
                        </div>
                        <input type="date" className={field} aria-label={`Start date for ${u.t}`} value={u.start}
                            onChange={(e) => {
                                const next = { ...schedule, [u.k]: e.target.value }
                                if (!e.target.value) delete next[u.k]
                                change(next)
                            }} />
                    </div>
                )
            })}
            <div>
                <button className={button} disabled={busy} onClick={async () => {
                    const ok = await save({ curriculum_id: id ? Number(id) : null, schedule })
                    if (ok) setMessage('Schedule saved')
                }}>Save schedule</button>{' '}
                <span aria-live="polite">{message}</span>
            </div>
        </section>
    )
}
