// Latest start date on or before today = current. Earlier starts = covered.
export function withStatus(units = [], schedule = {}) {
    const today = new Date().toLocaleDateString('en-CA')
    const current = Object.values(schedule).filter((d) => d <= today).sort().pop()
    return units.map((u) => {
        const start = schedule[u.k] || ''
        const status = !start ? 'Not scheduled' : start > today ? 'Coming up' : start === current ? 'Now' : 'Covered'
        return { ...u, start, status }
    })
}
export const niceDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' })
