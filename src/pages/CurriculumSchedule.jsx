import React from 'react'
import { withStatus, niceDate } from './curriculumStatus'

export default function CurriculumSchedule({ curriculum, schedule, assignments }) {
    if (!curriculum) return null
    // dated units in date order, undated ones last
    const units = withStatus(curriculum.units, schedule).sort((a, b) => (a.start || '9').localeCompare(b.start || '9'))
    return (
        <section className="bg-white border border-gray-200 rounded-xl p-4">
            <h2 className="font-bold text-gray-800 mb-3">{curriculum.name} schedule</h2>
            <ol className="border-l-2 border-gray-200 ml-1">
                {units.map((u) => (
                    <li key={u.k} className={`pl-4 py-2 -ml-0.5 border-l-2 ${u.status === 'Now' ? 'border-[#5d3fd3] bg-indigo-50' : 'border-transparent'}`}>
                        <details open={u.status === 'Now'}>
                            <summary className="cursor-pointer text-sm text-gray-800">
                                <b>{u.t}</b>{' '}
                                <span className="text-gray-500">{u.status}{u.start && `, starts ${niceDate(u.start)}`}</span>
                            </summary>
                            <p className="text-sm text-gray-600 mt-1">{u.c.join(', ')}</p>
                            {assignments.filter((a) => u.w.includes(a.access_code)).map((a) => (
                                <p key={a.id} className="text-sm text-gray-700">
                                    {a.topic_name} ({a.access_code}): {a.score === null ? 'not done yet' : `${a.score}%`}
                                </p>
                            ))}
                        </details>
                    </li>
                ))}
            </ol>
        </section>
    )
}
