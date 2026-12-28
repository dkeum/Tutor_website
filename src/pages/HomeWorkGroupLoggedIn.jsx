import React, { useState } from 'react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import './HomeworkGroupTutoring.css'
import { supabase } from '../db/supabaseclient' // <- adjust to wherever your browser Supabase client lives
import LoggedInLayout from '../components/LoggedInLayout' // <- adjust path
import axios from 'axios'
import { useSelector } from 'react-redux'

const API_BASE =
    import.meta.env.VITE_ENVIRONMENT === 'DEVELOPMENT'
        ? 'http://localhost:3000'
        : 'https://mathamagic-backend.vercel.app'


// QUESTION TYPES ADDED FOR FUNC11
//  choice : dropdown built from q.opts, graded by exact match with q.a
//  seg    : student clicks the endpoints of a segment. Click a spot = closed dot, click the dot again = open dot,
//           click once more = remove. q.ends = [{ p: [x, y], open: true|false }, ...]
//  multi  : a field may be a dropdown, { opts: ['<', '≤'], a: '≤' }. Use q.sep (e.g. ' ') to control how the student's answer is shown
//  factor : student types a factored expression, e.g. 2(x+3)(x-1). q.a is the completely factored answer as text, q.disp the LaTeX version.
//           Any order of factors is accepted, but it must be factored completely (see canonFactored)
//  static graphs (q.graph) also accept
//           paths: [{ pts: [[x, y], ...], a: 'open'|'closed', b: 'open'|'closed', labels: false, dashed: true }]
//           dots:  [{ p: [x, y], open: true|false, label: false }]
//  tables (q.table) : { orientation?: 'vertical'|'horizontal', cols?: ['x','y'], rows: [[x, y], ...] }

/* ---------- helpers ---------- */

// Renders text with inline LaTeX, e.g. "Round $\sqrt{40}$ to the nearest tenth."
// NOTE: a literal dollar sign in question text will be read as the start of LaTeX, so write "dollars" instead of "$".
const Tex = ({ text }) => (
    <>
        {String(text)
            .split(/(\$[^$]+\$)/g)
            .map((part, i) =>
                part.length > 1 && part.startsWith('$') && part.endsWith('$') ? (
                    <span
                        key={i}
                        dangerouslySetInnerHTML={{
                            __html: katex.renderToString(part.slice(1, -1), { throwOnError: false }),
                        }}
                    />
                ) : (
                    <React.Fragment key={i}>{part}</React.Fragment>
                )
            )}
    </>
)

// "3/4" -> "$\dfrac{3}{4}$" (anything else is returned unchanged)
const fracTex = (s) => {
    const m = String(s).trim().match(/^(-?\d+)\s*\/\s*(\d+)$/)
    return m ? `$\\dfrac{${m[1]}}{${m[2]}}$` : String(s)
}

// LaTeX -> plain text, used only for the downloadable HTML files
const plain = (t) =>
    String(t)
        .replace(/\\dfrac\{([^}]*)\}\{([^}]*)\}/g, '($1/$2)')
        .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1/$2)')
        .replace(/\\sqrt\{([^}]*)\}/g, '√($1)')
        .replace(/\\approx/g, '≈')
        .replace(/\\text\{([^}]*)\}/g, '$1')
        .replace(/\\pi/g, 'π')
        .replace(/\\times/g, '×')
        .replace(/\\cdot/g, '·')
        .replace(/\\dots/g, '…')
        .replace(/\\le(?:q)?(?![a-zA-Z])/g, '≤')
        .replace(/\\ge(?:q)?(?![a-zA-Z])/g, '≥')
        .replace(/\\,/g, ' ')
        .replace(/\^2/g, '²')
        .replace(/\$/g, '')
        .replace(/\\div/g, '÷')
        .replace(/\\square/g, '□')
        .replace(/(\d)\\dfrac\{([^}]*)\}\{([^}]*)\}/g, '$1 $2/$3')

const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Accepts "1.5", "3/4", "2 3/4", negatives such as "-3/4", and "2,750" / "$11.50"
const toNumber = (s) => {
    s = String(s)
        .trim()
        .replace('−', '-') // typographic minus
        .replace(/^\$/, '')
        .replace(/,(?=\d{3}(?!\d))/g, '') // any number of thousands separators
        .replace(',', '.')
    let m = s.match(/^(-?)(\d+)\s+(\d+)\s*\/\s*(\d+)$/)
    if (m) return (m[1] ? -1 : 1) * (Number(m[2]) + Number(m[3]) / Number(m[4]))
    m = s.match(/^(-?\d+)\s*\/\s*(\d+)$/)
    if (m) return Number(m[1]) / Number(m[2])
    return s === '' ? NaN : Number(s)
}

/* ---------- table-of-values helper & component ---------- */

function generateLinearTable({ m, b, xs, blanks = [], cols = ['x', 'y'], orientation = 'horizontal' }) {
    const blankSet = new Set(blanks)
    const rows = xs.map((x, idx) => {
        const y = m * x + b
        const hideY = blankSet.has(x) || blankSet.has(idx)
        return [x, hideY ? null : y]
    })
    return { orientation, cols, rows }
}

const isBlankCell = (val) => val === null || val === undefined || val === '' || val === '?'

const TableOfValues = ({ table }) => {
    if (!table || !Array.isArray(table.rows) || table.rows.length === 0) return null
    const cols = Array.isArray(table.cols) && table.cols.length > 0 ? table.cols : ['x', 'y']
    const orientation = table.orientation || 'vertical'

    if (orientation === 'horizontal') {
        return (
            <div className="hgt-table-wrap" style={{ overflowX: 'auto', margin: '8px 0' }}>
                <table className="hgt-table" style={{ borderCollapse: 'collapse', width: '100%' }}>
                    <tbody>
                        {cols.map((col, cIdx) => (
                            <tr key={col}>
                                <th
                                    scope="row"
                                    style={{ border: '1px solid currentColor', padding: '6px 10px', textAlign: 'left' }}
                                >
                                    <Tex text={col} />
                                </th>
                                {table.rows.map((row, rIdx) => {
                                    const val = Array.isArray(row) ? row[cIdx] : row?.[col]
                                    return (
                                        <td
                                            key={rIdx}
                                            style={{ border: '1px solid currentColor', padding: '6px 10px', textAlign: 'center' }}
                                        >
                                            {isBlankCell(val) ? '____' : <Tex text={String(val)} />}
                                        </td>
                                    )
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        )
    }

    return (
        <div className="hgt-table-wrap" style={{ overflowX: 'auto', margin: '8px 0' }}>
            <table className="hgt-table" style={{ borderCollapse: 'collapse', maxWidth: '320px', width: '100%' }}>
                <thead>
                    <tr>
                        {cols.map((col) => (
                            <th
                                key={col}
                                scope="col"
                                style={{ border: '1px solid currentColor', padding: '6px 10px', textAlign: 'center' }}
                            >
                                <Tex text={col} />
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {table.rows.map((row, rIdx) => (
                        <tr key={rIdx}>
                            {cols.map((col, cIdx) => {
                                const val = Array.isArray(row) ? row[cIdx] : row?.[col]
                                return (
                                    <td
                                        key={col}
                                        style={{ border: '1px solid currentColor', padding: '6px 10px', textAlign: 'center' }}
                                    >
                                        {isBlankCell(val) ? '____' : <Tex text={String(val)} />}
                                    </td>
                                )
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}

function tableHtml(t) {
    if (!t || !Array.isArray(t.rows) || t.rows.length === 0) return ''
    const cols = Array.isArray(t.cols) && t.cols.length > 0 ? t.cols : ['x', 'y']
    if (t.orientation === 'horizontal') {
        const body = cols
            .map((col, cIdx) => {
                const cells = t.rows
                    .map((row) => {
                        const val = Array.isArray(row) ? row[cIdx] : row?.[col]
                        return `<td style="text-align:center">${isBlankCell(val) ? '____' : esc(plain(String(val)))}</td>`
                    })
                    .join('')
                return `<tr><th style="text-align:left">${esc(plain(col))}</th>${cells}</tr>`
            })
            .join('')
        return `<table border="1" cellspacing="0" cellpadding="6" style="margin:6px 0;border-collapse:collapse">${body}</table>`
    }
    const head = `<tr>${cols.map((c) => `<th>${esc(plain(c))}</th>`).join('')}</tr>`
    const body = t.rows
        .map((row) => {
            const cells = cols
                .map((col, cIdx) => {
                    const val = Array.isArray(row) ? row[cIdx] : row?.[col]
                    return `<td style="text-align:center">${isBlankCell(val) ? '____' : esc(plain(String(val)))}</td>`
                })
                .join('')
            return `<tr>${cells}</tr>`
        })
        .join('')
    return `<table border="1" cellspacing="0" cellpadding="6" style="margin:6px 0;border-collapse:collapse"><thead>${head}</thead><tbody>${body}</tbody></table>`
}

/* ---------- factored-form grading ---------- */

const gcdInt = (a, b) => {
    a = Math.abs(a)
    b = Math.abs(b)
    while (b) [a, b] = [b, a % b]
    return a
}

const polyConst = (c) => new Map(c === 0 ? [] : [['', c]])
const polyAdd = (p, q) => {
    const r = new Map(p)
    q.forEach((c, k) => {
        const v = (r.get(k) || 0) + c
        if (v === 0) r.delete(k)
        else r.set(k, v)
    })
    return r
}
const monoMul = (a, b) => {
    const e = {}
    for (const m of [a, b]) for (const [, v, n] of m.matchAll(/([a-zA-Z])(\d+)/g)) e[v] = (e[v] || 0) + Number(n)
    return Object.keys(e).sort().map((v) => v + e[v]).join('')
}
const polyMul = (p, q) => {
    const r = new Map()
    p.forEach((c1, k1) =>
        q.forEach((c2, k2) => {
            const k = monoMul(k1, k2)
            const v = (r.get(k) || 0) + c1 * c2
            if (v === 0) r.delete(k)
            else r.set(k, v)
        })
    )
    return r
}
const monoDegree = (k) => [...k.matchAll(/(\d+)/g)].reduce((s, m) => s + Number(m[1]), 0)

function parseAlg(text) {
    const src = String(text)
        .replace(/[−–—]/g, '-')
        .replace(/[×·]/g, '*')
        .replace(/[[{]/g, '(')
        .replace(/[\]}]/g, ')')
        .replace(/²/g, '^2')
        .replace(/³/g, '^3')
        .replace(/⁴/g, '^4')
        .replace(/\s+/g, '')
    if (!src) return null
    let i = 0
    const peek = () => src[i]
    const isAtomStart = (c) => c !== undefined && (c === '(' || /[a-zA-Z0-9]/.test(c))

    const parseNumber = () => {
        let j = i
        while (/\d/.test(src[j] || '')) j++
        const v = Number(src.slice(i, j))
        i = j
        return { k: 'num', v }
    }
    const parseAtom = () => {
        const c = peek()
        if (c === '(') {
            i++
            const inner = parseExpr()
            if (!inner || peek() !== ')') return null
            i++
            return inner
        }
        if (/\d/.test(c || '')) return parseNumber()
        if (/[a-zA-Z]/.test(c || '')) {
            i++
            return { k: 'var', v: c }
        }
        return null
    }
    const parseFactor = () => {
        const base = parseAtom()
        if (!base) return null
        if (peek() === '^') {
            i++
            if (!/\d/.test(peek() || '')) return null
            const e = parseNumber().v
            if (e > 12) return null
            return { k: 'pow', base, e }
        }
        return base
    }
    const parseTerm = () => {
        let s = 1
        while (peek() === '+' || peek() === '-') {
            if (peek() === '-') s = -s
            i++
        }
        const f = []
        for (; ;) {
            const x = parseFactor()
            if (!x) return null
            f.push(x)
            if (peek() === '*') {
                i++
                continue
            }
            if (isAtomStart(peek())) continue
            break
        }
        return { s, f }
    }
    function parseExpr() {
        const terms = []
        const t0 = parseTerm()
        if (!t0) return null
        terms.push(t0)
        while (peek() === '+' || peek() === '-') {
            const sign = peek() === '-' ? -1 : 1
            i++
            const t = parseTerm()
            if (!t) return null
            terms.push({ s: t.s * sign, f: t.f })
        }
        return { k: 'sum', terms }
    }

    const tree = parseExpr()
    return tree && i === src.length ? tree : null
}

const astPoly = (n) => {
    if (n.k === 'num') return polyConst(n.v)
    if (n.k === 'var') return new Map([[n.v + '1', 1]])
    if (n.k === 'pow') {
        const b = astPoly(n.base)
        let r = polyConst(1)
        for (let j = 0; j < n.e; j++) r = polyMul(r, b)
        return r
    }
    let total = new Map()
    n.terms.forEach((t) => {
        let p = polyConst(t.s)
        t.f.forEach((x) => (p = polyMul(p, astPoly(x))))
        total = polyAdd(total, p)
    })
    return total
}

function polyFactor(P, acc) {
    if (P.size === 0) {
        acc.c = 0
        return
    }
    if (P.size === 1) {
        const [[k, c]] = [...P.entries()]
        acc.c *= c
        for (const [, v, n] of k.matchAll(/([a-zA-Z])(\d+)/g)) acc.f.set(v, (acc.f.get(v) || 0) + Number(n))
        return
    }
    const entries = [...P.entries()].sort(
        (a, b) => monoDegree(b[0]) - monoDegree(a[0]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)
    )
    const g = entries.reduce((m, [, c]) => gcdInt(m, c), 0)
    const sign = entries[0][1] < 0 ? -1 : 1
    if (g !== 1) acc.sloppy = true
    acc.c *= g * sign
    const key = '(' + entries.map(([k, c]) => `${k}:${c / (g * sign)}`).join(',') + ')'
    acc.f.set(key, (acc.f.get(key) || 0) + 1)
}

function collectFactors(n, acc) {
    if (n.k === 'num') acc.c *= n.v
    else if (n.k === 'var') acc.f.set(n.v, (acc.f.get(n.v) || 0) + 1)
    else if (n.k === 'pow') for (let j = 0; j < n.e; j++) collectFactors(n.base, acc)
    else if (n.terms.length === 1) {
        acc.c *= n.terms[0].s
        n.terms[0].f.forEach((x) => collectFactors(x, acc))
    } else polyFactor(astPoly(n), acc)
}

function canonFactored(text) {
    try {
        const tree = parseAlg(text)
        if (!tree) return null
        const acc = { c: 1, f: new Map(), sloppy: false }
        collectFactors(tree, acc)
        const parts = [...acc.f.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([k, n]) => `${k}^${n}`)
        return `${acc.sloppy ? '!' : ''}${acc.c || 0}|${parts.join(';')}`
    } catch {
        return null
    }
}

const letters = (v) => String(v || '').toUpperCase().replace(/[^A-D]/g, '')

const isWideQuestion = (q) =>
    Boolean(q.full || q.span === 2 || q.colSpan === 2 || q.simtri || q.shape?.kind === 'simtri')
const questionCardClass = (q, extra = '') =>
    `hgt-q${extra ? ` ${extra}` : ''}${isWideQuestion(q) ? ' hgt-full hgt-col-2' : ''}`

const same = (a, b) => a[0] === b[0] && a[1] === b[1]
const ptText = (p) => `(${p[0]}, ${p[1]})`

function trigAngle(spec, x) {
    const k = spec.k ?? 1
    const h = spec.h ?? 0
    const arg = k * (x - h)
    return spec.unit === 'rad' ? arg : (arg * Math.PI) / 180
}

function trigEval(spec, x) {
    const a = spec.a ?? 1
    const c = spec.c ?? 0
    const rad = trigAngle(spec, x)
    const fn = spec.fn || 'sin'
    if (fn === 'cos') return a * Math.cos(rad) + c
    if (fn === 'tan') {
        const cosVal = Math.cos(rad)
        if (Math.abs(cosVal) < 1e-6) return NaN
        return a * Math.tan(rad) + c
    }
    return a * Math.sin(rad) + c
}

const isGraph = (q) => q.type === 'plot' || q.type === 'parabola' || q.type === 'trig' || q.type === 'seg'
const plotNeed = (q) => {
    if (q.type === 'parabola') return 3
    if (q.type === 'seg') return (q.ends || []).length
    if (q.type === 'trig') return (q.need || 3) - (q.given || []).length
    return 2 - (q.given || []).length
}

const isMulti = (q) => q.type === 'multi' || Array.isArray(q.fields)
const getMultiFields = (q) => (Array.isArray(q.fields) ? q.fields : [])

const gradeSingleField = (field, rawVal) => {
    const valStr = String(rawVal ?? '').trim()
    if (!valStr) return false
    if (field.opts) return valStr === String(field.a ?? '').trim()
    if (field.match === 'text') {
        return valStr.toLowerCase() === String(field.a ?? '').trim().toLowerCase()
    }
    const tol = field.tol ?? 0.05
    return Math.abs(toNumber(valStr) - toNumber(field.a)) <= tol
}

const filled = (q, v) => {
    if (!v) return false
    if (isMulti(q)) {
        const fields = getMultiFields(q)
        if (fields.length === 0) return false
        if (q.requireAll === false) {
            return fields.some(
                (_, idx) => String((Array.isArray(v) ? v[idx] : v?.[fields[idx].key ?? idx]) ?? '').trim() !== ''
            )
        }
        return fields.every(
            (_, idx) => String((Array.isArray(v) ? v[idx] : v?.[fields[idx].key ?? idx]) ?? '').trim() !== ''
        )
    }
    if (isGraph(q)) return Array.isArray(v) && v.length === plotNeed(q)
    if (q.type === 'between') return !!(v[0] && v[1])
    if (q.type === 'two') return Array.isArray(v) && String(v[0] || '').trim() !== '' && String(v[1] || '').trim() !== ''
    if (q.type === 'check')
        return v[0] === 'Correct' || (v[0] === 'Incorrect' && String(v[1] || '').trim() !== '')
    return String(v).trim() !== ''
}

function grade(q, v) {
    if (isMulti(q)) {
        const fields = getMultiFields(q)
        if (fields.length === 0) return false
        const results = fields.map((f, idx) => {
            const raw = Array.isArray(v) ? v[idx] : v?.[f.key ?? idx]
            return gradeSingleField(f, raw)
        })
        return q.requireAll === false ? results.some(Boolean) : results.every(Boolean)
    }
    switch (q.type) {
        case 'num':
        case 'frac':
        case 'est':
            return Math.abs(toNumber(v) - toNumber(q.a)) <= (q.tol || 1e-6)
        case 'between':
            return !!v && Number(v[0]) === q.a[0] && Number(v[1]) === q.a[1]
        case 'two': {
            if (!filled(q, v)) return false
            const tol = q.tol || 0.15
            const u0 = toNumber(v[0])
            const u1 = toNumber(v[1])
            const [a0, a1] = q.a.map(toNumber)
            return (
                (Math.abs(u0 - a0) <= tol && Math.abs(u1 - a1) <= tol) ||
                (Math.abs(u0 - a1) <= tol && Math.abs(u1 - a0) <= tol)
            )
        }
        case 'order':
            return letters(v) === q.a
        case 'factor': {
            const mine = canonFactored(v)
            return mine !== null && mine === canonFactored(q.a)
        }
        case 'check':
            return !!v && v[0] === q.a && (q.a === 'Correct' || Math.abs(toNumber(v[1]) - q.fix) <= 0.001)
        case 'plot': {
            if (!filled(q, v)) return false
            const pts = [...(q.given || []), ...v]
            if (same(pts[0], pts[1])) return false
            if (q.exact) return q.line.every((t) => pts.some((p) => same(p, t)))
            const [a, b] = q.line
            return pts.every(
                (p) => Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) < 1e-6
            )
        }
        case 'seg': {
            if (!filled(q, v)) return false
            const used = new Set()
            return q.ends.every((e) => {
                const j = v.findIndex((p, idx) => !used.has(idx) && same(p, e.p) && Boolean(p[2]) === Boolean(e.open))
                if (j < 0) return false
                used.add(j)
                return true
            })
        }
        case 'parabola': {
            if (!filled(q, v)) return false
            const [h, k] = q.vertex
            const onCurve = (p) => Math.abs(p[1] - (q.coef * (p[0] - h) ** 2 + k)) < 1e-6
            const distinct = v.every((p, i) => v.findIndex((r) => same(r, p)) === i)
            return distinct && v.some((p) => same(p, q.vertex)) && v.every(onCurve)
        }
        case 'trig': {
            if (!filled(q, v)) return false
            const tol = q.tol ?? 0.05
            const distinct = v.every((p, i) => v.findIndex((r) => same(r, p)) === i)
            const onTrig = (p) => {
                const yTarget = trigEval(q.trig, p[0])
                return Number.isFinite(yTarget) && Math.abs(p[1] - yTarget) <= tol
            }
            return distinct && v.every(onTrig)
        }
        default:
            return v === q.a
    }
}

const showAnswer = (q, v) => {
    if (isMulti(q)) {
        const fields = getMultiFields(q)
        return fields
            .map((f, idx) => {
                const label = f.label ? `${f.label}: ` : ''
                const raw = Array.isArray(v) ? v[idx] : v?.[f.key ?? idx]
                const text = String(raw ?? '').trim() || '(blank)'
                return `${label}${fracTex(text)}${f.suffix ? ` ${f.suffix}` : ''}`
            })
            .join(q.sep ?? ' ; ')
    }
    if (q.type === 'seg') return v.map((p) => `${p[2] ? 'open' : 'closed'} dot at ${ptText(p)}`).join(', ')
    if (q.type === 'parabola' || q.type === 'trig') return v.map(ptText).join(', ')
    if (q.type === 'plot') return [...(q.given || []), ...v].map(ptText).join(' and ')
    if (q.type === 'between') return v.join(' and ')
    if (q.type === 'two') return `${v[0]} and ${v[1]}`
    if (q.type === 'order') return letters(v).split('').join(', ')
    if (q.type === 'check') return v[0] === 'Correct' ? 'Correct' : `Incorrect, should be ${v[1]}`
    return fracTex(String(v))
}

const showCorrect = (q) => {
    if (q.disp) return q.disp
    if (isMulti(q)) {
        const fields = getMultiFields(q)
        return fields
            .map((f) => {
                const label = f.label ? `${f.label}: ` : ''
                const ans = f.disp ?? fracTex(String(f.a ?? ''))
                return `${label}${ans}${f.suffix ? ` ${f.suffix}` : ''}`
            })
            .join(' ; ')
    }
    if (q.type === 'seg')
        return (q.ends || []).map((e) => `${e.open ? 'open' : 'closed'} dot at ${ptText(e.p)}`).join(' and ')
    if (q.type === 'parabola') return `Vertex ${ptText(q.vertex)} and two other points on the parabola`
    if (q.type === 'trig') return `Points on the ${q.trig?.fn || 'trig'} graph`
    if (q.type === 'plot')
        return q.exact
            ? q.line.map(ptText).join(' and ')
            : `Any two points on the line through ${q.line.map(ptText).join(' and ')}`
    if (q.type === 'between') return q.a.join(' and ')
    if (q.type === 'two') return `${q.a[0]} and ${q.a[1]}`
    if (q.type === 'order') return q.a.split('').join(', ')
    if (q.type === 'check') return q.a === 'Correct' ? 'Correct' : `Incorrect, should be ${q.fix}`
    if (q.type === 'frac') return fracTex(q.a)
    return String(q.a)
}

/* ---------- figures (SVG strings, also reused in downloads) ---------- */

function numberLine(min, max, pts) {
    const W = 560
    const L = 26
    const S = (W - 2 * L) / (max - min)
    const x = (v) => (L + (v - min) * S).toFixed(1)
    let s = `<svg viewBox="0 0 ${W} 84" role="img" aria-label="Number line from ${min} to ${max}"><line x1="${L - 10}" x2="${W - L + 10}" y1="50" y2="50" stroke="currentColor" stroke-width="2"/>`
    for (let i = min; i <= max; i++) {
        s += `<line x1="${x(i)}" x2="${x(i)}" y1="43" y2="57" stroke="currentColor" stroke-width="2"/><text x="${x(i)}" y="76" text-anchor="middle" font-size="13" fill="currentColor">${i}</text>`
    }
    pts.forEach((p, i) => {
        const y = i % 2 ? 16 : 32
        s += `<line x1="${x(p.v)}" x2="${x(p.v)}" y1="${y + 4}" y2="45" stroke="currentColor" stroke-dasharray="2 2"/><circle cx="${x(p.v)}" cy="50" r="5.5" style="fill:var(--hgt-ac,#0b7a8c)"/><text x="${x(p.v)}" y="${y}" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor">${p.l}</text>`
    })
    return s + '</svg>'
}

function polygeomFig(s) {
    if (s.mode === 'lshape') {
        const x0 = 55
        const y0 = 175
        const leftW = 105
        const rightW = 75
        const botH = 55
        const topH = 65
        const topY = y0 - botH - topH
        const midY = y0 - botH
        const pts = [
            [x0, midY],
            [x0 + leftW, midY],
            [x0 + leftW, topY],
            [x0 + leftW + rightW, topY],
            [x0 + leftW + rightW, y0],
            [x0, y0],
        ]
        return (
            fpoly(pts, 0.14) +
            fseg([x0 + leftW, midY], [x0 + leftW, y0], true) +
            ftext(s.leftH || '', x0 - 10, (midY + y0) / 2 + 4, 'end') +
            ftext(s.topLeftW || '', x0 + leftW / 2, midY - 8, 'middle') +
            ftext(s.topRightW || '', x0 + leftW + rightW / 2, topY - 8, 'middle') +
            ftext(s.rightH || '', x0 + leftW + rightW + 10, (topY + y0) / 2 + 4, 'start')
        )
    }

    if (s.mode === 'shaded') {
        const ox = 65
        const oy = 42
        const ow = 175
        const oh = 118
        const iw = 88
        const ih = 52
        const ix = ox + (ow - iw) / 2
        const iy = oy + (oh - ih) / 2
        return (
            `<rect x="${fx(ox)}" y="${fx(oy)}" width="${fx(ow)}" height="${fx(oh)}" fill-opacity="0.22" style="fill:var(--hgt-ac,#0b7a8c)" stroke="currentColor" stroke-width="2"/>` +
            `<rect x="${fx(ix)}" y="${fx(iy)}" width="${fx(iw)}" height="${fx(ih)}" fill="#ffffff" stroke="currentColor" stroke-width="1.8"/>` +
            ftext(s.outerW || '', ox + ow / 2, oy - 10, 'middle') +
            ftext(s.outerH || '', ox - 10, oy + oh / 2 + 4, 'end') +
            ftext(s.innerW || '', ix + iw / 2, iy - 7, 'middle') +
            ftext(s.innerH || '', ix - 8, iy + ih / 2 + 4, 'end')
        )
    }

    const rx = 70
    const ry = 55
    const rw = 160
    const rh = 85
    return (
        `<rect x="${fx(rx)}" y="${fx(ry)}" width="${fx(rw)}" height="${fx(rh)}" fill-opacity="0.14" style="fill:var(--hgt-ac,#0b7a8c)" stroke="currentColor" stroke-width="2"/>` +
        ftext(s.top || '', rx + rw / 2, ry - 10, 'middle') +
        ftext(s.left || '', rx - 10, ry + rh / 2 + 4, 'end')
    )
}

function triangle(t) {
    const W = 280
    const H = 170
    const PL = 64
    const PR = 20
    const PT = 24
    const PB = 36
    const k = Math.min((W - PL - PR) / t.h, (H - PT - PB) / t.v)
    const w = t.h * k
    const v = t.v * k
    const x = PL
    const y = H - PB
    const text = (s, tx, ty, anchor, bold) =>
        `<text x="${tx}" y="${ty}" text-anchor="${anchor}" font-size="14" ${bold ? 'font-style="italic" font-weight="700"' : ''} fill="currentColor">${s}</text>`
    return (
        `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Right triangle">` +
        `<polygon points="${x},${y} ${x + w},${y} ${x},${y - v}" fill-opacity=".15" style="fill:var(--hgt-ac,#0b7a8c)" stroke="currentColor" stroke-width="2"/>` +
        `<path d="M${x} ${y - 10}h10v10" fill="none" stroke="currentColor"/>` +
        text(t.vl, x - 8, y - v / 2 + 5, 'end') +
        text(t.hl, x + w / 2, y + 22, 'middle') +
        text(t.cl, x + w / 2 + 10, y - v / 2 - 6, 'start', true) +
        '</svg>'
    )
}

/* ---------- coordinate grid (graph questions) ---------- */

const GRID = { xmin: -6, xmax: 6, ymin: -6, ymax: 6, xstep: 1, ystep: 1 }

function graphGeom(spec) {
    const g = { ...GRID, ...(spec.grid || {}) }
    const W = 380
    const H = 368
    const PL = 56
    const PR = 16
    const PT = 16
    const PB = 44
    const PW = W - PL - PR
    const PH = H - PT - PB
    const xc = Math.round((g.xmax - g.xmin) / g.xstep)
    const yc = Math.round((g.ymax - g.ymin) / g.ystep)
    const X = (v) => PL + ((v - g.xmin) / (g.xmax - g.xmin)) * PW
    const Y = (v) => PT + PH - ((v - g.ymin) / (g.ymax - g.ymin)) * PH
    const snap = (px, py) => {
        if (px < PL - 12 || px > PL + PW + 12 || py < PT - 12 || py > PT + PH + 12) return null
        const cx = Math.min(xc, Math.max(0, Math.round(((px - PL) / PW) * xc)))
        const cy = Math.min(yc, Math.max(0, Math.round(((PT + PH - py) / PH) * yc)))
        return [Number((g.xmin + cx * g.xstep).toFixed(6)), Number((g.ymin + cy * g.ystep).toFixed(6))]
    }
    return { g, W, H, PL, PT, PW, PH, xc, yc, X, Y, snap }
}

function clipLine(p, d, b) {
    let t0 = -Infinity
    let t1 = Infinity
    const axis = (p0, dd, lo, hi) => {
        if (dd === 0) return p0 >= lo && p0 <= hi
        let a = (lo - p0) / dd
        let c = (hi - p0) / dd
        if (a > c) [a, c] = [c, a]
        t0 = Math.max(t0, a)
        t1 = Math.min(t1, c)
        return t0 <= t1
    }
    if (!axis(p[0], d[0], b.xmin, b.xmax) || !axis(p[1], d[1], b.ymin, b.ymax)) return null
    return [[p[0] + t0 * d[0], p[1] + t0 * d[1]], [p[0] + t1 * d[0], p[1] + t1 * d[1]]]
}

function graphSvg(spec, o = {}) {
    const { g, W, H, PL, PT, PW, PH, xc, yc, X, Y } = graphGeom(spec)
    const n = (v) => String(Number(v.toFixed(6)))
    const sx = Math.ceil((xc + 1) / 13)
    const sy = Math.ceil((yc + 1) / 13)
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="display:block;width:100%;max-width:${W}px;height:auto" role="img" aria-label="Coordinate grid">`

    for (let i = 0; i <= xc; i++) {
        const v = g.xmin + i * g.xstep
        const px = X(v).toFixed(1)
        s += `<line x1="${px}" x2="${px}" y1="${PT}" y2="${PT + PH}" stroke="currentColor" stroke-opacity=".18"/>`
        if (i % sx === 0) s += `<text x="${px}" y="${PT + PH + 16}" text-anchor="middle" font-size="12" fill="currentColor">${n(v)}</text>`
    }
    for (let i = 0; i <= yc; i++) {
        const v = g.ymin + i * g.ystep
        const py = Y(v).toFixed(1)
        s += `<line x1="${PL}" x2="${PL + PW}" y1="${py}" y2="${py}" stroke="currentColor" stroke-opacity=".18"/>`
        if (i % sy === 0) s += `<text x="${PL - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end" font-size="12" fill="currentColor">${n(v)}</text>`
    }
    if (g.xmin <= 0 && g.xmax >= 0) s += `<line x1="${X(0).toFixed(1)}" x2="${X(0).toFixed(1)}" y1="${PT}" y2="${PT + PH}" stroke="currentColor" stroke-width="2"/>`
    if (g.ymin <= 0 && g.ymax >= 0) s += `<line x1="${PL}" x2="${PL + PW}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" stroke="currentColor" stroke-width="2"/>`
    s += `<rect x="${PL}" y="${PT}" width="${PW}" height="${PH}" fill="none" stroke="currentColor" stroke-opacity=".5"/>`
    if (g.xlabel) s += `<text x="${PL + PW / 2}" y="${H - 6}" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor">${esc(g.xlabel)}</text>`
    if (g.ylabel) s += `<text x="12" y="${PT + PH / 2}" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor" transform="rotate(-90 12 ${PT + PH / 2})">${esc(g.ylabel)}</text>`

    const line = (pair, dashed) => {
        if (!pair || pair.length < 2 || same(pair[0], pair[1])) return ''
        const c = clipLine(pair[0], [pair[1][0] - pair[0][0], pair[1][1] - pair[0][1]], g)
        if (!c) return ''
        return `<line x1="${X(c[0][0]).toFixed(1)}" y1="${Y(c[0][1]).toFixed(1)}" x2="${X(c[1][0]).toFixed(1)}" y2="${Y(c[1][1]).toFixed(1)}" stroke-linecap="round" ${dashed
            ? 'stroke="currentColor" stroke-width="2" stroke-dasharray="7 5"'
            : 'stroke-width="3" style="stroke:var(--hgt-ac,#0b7a8c)"'}/>`
    }
    const curve = (c) => {
        if (!c) return ''
        let d = ''
        let pen = false
        for (let i = 0; i <= 160; i++) {
            const x = g.xmin + ((g.xmax - g.xmin) * i) / 160
            const y = c.a * (x - c.h) ** 2 + c.k
            if (y < g.ymin || y > g.ymax) {
                pen = false
                continue
            }
            d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`
            pen = true
        }
        return d ? `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="7 5"/>` : ''
    }
    const trigCurve = (t) => {
        if (!t) return ''
        let d = ''
        let pen = false
        let prevY = null
        const ySpan = g.ymax - g.ymin
        const steps = 320
        for (let i = 0; i <= steps; i++) {
            const x = g.xmin + ((g.xmax - g.xmin) * i) / steps
            const y = trigEval(t, x)
            if (!Number.isFinite(y) || y < g.ymin || y > g.ymax) {
                pen = false
                prevY = null
                continue
            }
            if (prevY !== null && Math.abs(y - prevY) > ySpan * 0.45) {
                pen = false
            }
            d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(y).toFixed(1)}`
            pen = true
            prevY = y
        }
        return d ? `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="7 5"/>` : ''
    }
    const dot = (p, hollow, open = false, label = true) => {
        const px = X(p[0])
        const py = Y(p[1])
        const right = px > W - 90
        const look = open
            ? 'fill="#ffffff" stroke-width="2.5" style="stroke:var(--hgt-ac,#0b7a8c)"'
            : hollow
                ? 'fill="none" stroke-width="2.5" style="stroke:var(--hgt-ac,#0b7a8c)"'
                : 'style="fill:var(--hgt-ac,#0b7a8c)"'
        return (
            `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${hollow || open ? 5 : 6}" ${look}/>` +
            (label
                ? `<text x="${(right ? px - 9 : px + 9).toFixed(1)}" y="${Math.max(PT + 12, py - 9).toFixed(1)}" text-anchor="${right ? 'end' : 'start'}" font-size="12" font-weight="700" fill="currentColor">${ptText(p.slice(0, 2).map((v) => Number(v.toFixed(6))))}</text>`
                : '')
        )
    }
    const path = (pt) => {
        const P = pt.pts || []
        if (P.length < 2) return ''
        const d = P.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('')
        return `<path d="${d}" fill="none" stroke-linecap="round" stroke-linejoin="round" ${pt.dashed
            ? 'stroke="currentColor" stroke-width="2" stroke-dasharray="7 5"'
            : 'stroke-width="3" style="stroke:var(--hgt-ac,#0b7a8c)"'}/>`
    }
    const pathEnds = (pt) => {
        const P = pt.pts || []
        if (P.length < 2) return ''
        const lab = pt.labels !== false
        return (
            (pt.a ? dot(P[0], false, pt.a === 'open', lab) : '') +
            (pt.b ? dot(P[P.length - 1], false, pt.b === 'open', lab) : '')
        )
    }

    s += trigCurve(o.trigKey) + curve(o.curveKey) + line(o.key, true) + line(o.line, false)
        ; (o.paths || []).forEach((pt) => (s += path(pt)))
        ; (o.given || []).forEach((p) => (s += dot(p, true)))
        ; (o.paths || []).forEach((pt) => (s += pathEnds(pt)))
        ; (o.dots || []).forEach((d) => (s += dot(d.p, false, !!d.open, d.label !== false)))
        ; (o.pts || []).forEach((p) => (s += dot(p, false, p[2] === true)))
    return s + '</svg>'
}

const plotSvg = (q, v, reveal) => {
    const given = q.given || []
    const pts = Array.isArray(v) ? v : []
    if (q.type === 'seg') {
        const paths = []
        if (reveal) paths.push({ pts: (q.ends || []).map((e) => e.p), dashed: true })
        if (pts.length === 2) paths.push({ pts: pts.map((p) => [p[0], p[1]]) })
        return graphSvg(q, { pts, paths })
    }
    if (q.type === 'parabola')
        return graphSvg(q, {
            pts,
            curveKey: reveal ? { h: q.vertex[0], k: q.vertex[1], a: q.coef } : null,
        })
    if (q.type === 'trig')
        return graphSvg(q, {
            given,
            pts,
            trigKey: reveal ? q.trig : null,
        })
    const both = [...given, ...pts]
    return graphSvg(q, { given, pts, line: both.length === 2 ? both : null, key: reveal ? q.line : null })
}

const staticSvg = (q) =>
    graphSvg(q.graph, {
        given: q.graph.pts,
        line: q.graph.line,
        paths: q.graph.paths,
        dots: q.graph.dots,
    })

/* ---------- geometry & similar triangles diagrams ---------- */

const FIG_W = 300
const FIG_H = 200
const SIM_W = 560
const SIM_H = 230

const fx = (n) => Number(n).toFixed(1)
const ftext = (t, x, y, anchor = 'middle', bold = false) =>
    t !== undefined && t !== null && String(t) !== ''
        ? `<text x="${fx(x)}" y="${fx(y)}" text-anchor="${anchor}" font-size="14" ${bold ? 'font-weight="700"' : ''} fill="currentColor">${esc(String(t))}</text>`
        : ''
const fseg = (a, b, dashed) =>
    `<line x1="${fx(a[0])}" y1="${fx(a[1])}" x2="${fx(b[0])}" y2="${fx(b[1])}" stroke="currentColor" stroke-width="2"${dashed ? ' stroke-dasharray="5 4" stroke-opacity=".7"' : ''}/>`
const fpoly = (pts, op) =>
    `<polygon points="${pts.map((p) => fx(p[0]) + ',' + fx(p[1])).join(' ')}" fill-opacity="${op}" style="fill:var(--hgt-ac,#0b7a8c)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`
const fsquare = (p, sx, sy) =>
    `<path d="M${fx(p[0] + sx * 9)} ${fx(p[1])}L${fx(p[0] + sx * 9)} ${fx(p[1] + sy * 9)}L${fx(p[0])} ${fx(p[1] + sy * 9)}" fill="none" stroke="currentColor" stroke-width="1.5"/>`

function rPrismFig(s) {
    const L = s.labels || {}
    const m = Math.max(s.l, s.w, s.h)
    const fw = 50 + 100 * (s.l / m)
    const fh = 30 + 70 * (s.h / m)
    const dx = 18 + 30 * (s.w / m)
    const dy = dx * 0.6
    const x0 = 46
    const y0 = FIG_H - 30
    const A = [x0, y0]
    const B = [x0 + fw, y0]
    const C = [x0 + fw, y0 - fh]
    const D = [x0, y0 - fh]
    const o = (p) => [p[0] + dx, p[1] - dy]
    const A2 = o(A)
    const B2 = o(B)
    const C2 = o(C)
    const D2 = o(D)
    return (
        fpoly([D, C, C2, D2], 0.08) + fpoly([B, B2, C2, C], 0.22) + fpoly([A, B, C, D], 0.12) +
        fseg(A, A2, true) + fseg(A2, B2, true) + fseg(A2, D2, true) +
        ftext(L.l, x0 + fw / 2, y0 + 18) +
        ftext(L.h, x0 - 8, y0 - fh / 2 + 5, 'end') +
        ftext(L.w, B[0] + dx / 2 + 8, B[1] - dy / 2 + 16, 'start')
    )
}

function tPrismFig(s) {
    const L = s.labels || {}
    const m = Math.max(s.b, s.h)
    const bw = 70 + 70 * (s.b / m)
    const th = 45 + 40 * (s.h / m)
    const dx = 24 + 24 * (s.len / Math.max(s.len, s.b, s.h))
    const dy = dx * 0.5
    const x0 = 46
    const y0 = FIG_H - 34
    const P = [x0, y0]
    const Q = [x0 + bw, y0]
    const T = [x0 + (s.right ? 0 : bw / 2), y0 - th]
    const o = (p) => [p[0] + dx, p[1] - dy]
    const P2 = o(P)
    const Q2 = o(Q)
    const T2 = o(T)
    const faceMid = [(T[0] + Q[0]) / 2 + dx / 2, (T[1] + Q[1]) / 2 - dy / 2]
    let g =
        fpoly([T, Q, Q2, T2], 0.22) + fpoly([P, Q, T], 0.12) +
        fseg(P, P2, true) + fseg(P2, Q2, true) + fseg(P2, T2, true)
    if (s.right) {
        g += fsquare(P, 1, -1) + ftext(L.h, x0 - 8, y0 - th / 2 + 5, 'end')
    } else {
        g += fseg(T, [T[0], y0], true) + fsquare([T[0], y0], 1, -1) + ftext(L.h, T[0] + 6, y0 - th / 2 + 5, 'start')
    }
    return (
        g +
        ftext(L.b, x0 + bw / 2, y0 + 18) +
        ftext(L.s, faceMid[0], faceMid[1] + 5) +
        ftext(L.l, (Q[0] + Q2[0]) / 2 + 8, (Q[1] + Q2[1]) / 2 + 16, 'start')
    )
}

function parallelogramFig(s) {
    const L = s.labels || {}
    const bw = 140
    const ph = Math.max(55, Math.min(95, bw * (s.h / s.b)))
    const skew = 40
    const x0 = 40
    const y0 = FIG_H - 40
    const P1 = [x0, y0]
    const P2 = [x0 + bw, y0]
    const P3 = [x0 + bw + skew, y0 - ph]
    const P4 = [x0 + skew, y0 - ph]
    return (
        fpoly([P1, P2, P3, P4], 0.15) +
        fseg(P4, [P4[0], y0], true) + fsquare([P4[0], y0], 1, -1) +
        ftext(L.b, x0 + bw / 2, y0 + 20) +
        ftext(L.h, P4[0] + 6, y0 - ph / 2 + 5, 'start') +
        ftext(L.s, (P2[0] + P3[0]) / 2 + 10, (P2[1] + P3[1]) / 2 + 5, 'start')
    )
}

function areaTriangleFig(s) {
    const L = s.labels || {}
    const apex = s.apex === undefined ? 0.4 : s.apex
    const bw = 150
    const th = Math.max(60, Math.min(100, bw * (s.h / s.b)))
    const x0 = 50
    const y0 = FIG_H - 40
    const P = [x0, y0]
    const Q = [x0 + bw, y0]
    const T = [x0 + bw * apex, y0 - th]
    let g = fpoly([P, Q, T], 0.15)
    if (apex > 0 && apex < 1) {
        const left = apex > 0.5
        g += fseg(T, [T[0], y0], true) + fsquare([T[0], y0], left ? -1 : 1, -1) +
            ftext(L.h, T[0] + (left ? -6 : 6), y0 - th / 2 + 5, left ? 'end' : 'start')
    } else {
        const atLeft = apex === 0
        g += fsquare(atLeft ? P : Q, atLeft ? 1 : -1, -1) +
            ftext(L.h, atLeft ? x0 - 8 : x0 + bw + 8, y0 - th / 2 + 5, atLeft ? 'end' : 'start')
    }
    return g + ftext(L.b, x0 + bw / 2, y0 + 20)
}

function circleFig(s) {
    const L = s.labels || {}
    const cx = FIG_W / 2
    const cy = FIG_H / 2
    const r = 72
    const showD = s.show === 'd'
    const a = showD ? [cx - r, cy] : [cx, cy]
    const b = [cx + r, cy]
    return (
        `<circle cx="${cx}" cy="${cy}" r="${r}" fill-opacity="0.15" style="fill:var(--hgt-ac,#0b7a8c)" stroke="currentColor" stroke-width="2"/>` +
        fseg(a, b) +
        `<circle cx="${cx}" cy="${cy}" r="3.5" fill="currentColor"/>` +
        ftext(showD ? L.d : L.r, (a[0] + b[0]) / 2, cy - 8)
    )
}

function cylinderFig(s) {
    const L = s.labels || {}
    const rx = 55
    const ry = 16
    const cx = 110
    const bodyH = Math.max(55, Math.min(105, 2 * rx * (s.h / (2 * s.r))))
    const topY = 52
    const botY = topY + bodyH
    const showD = s.show === 'd'
    const a = showD ? [cx - rx, topY] : [cx, topY]
    const b = [cx + rx, topY]
    return (
        `<path d="M${cx - rx} ${topY}V${botY}A${rx} ${ry} 0 0 0 ${cx + rx} ${botY}V${topY}" fill-opacity=".15" style="fill:var(--hgt-ac,#0b7a8c)" stroke="currentColor" stroke-width="2"/>` +
        `<ellipse cx="${cx}" cy="${topY}" rx="${rx}" ry="${ry}" fill-opacity=".08" style="fill:var(--hgt-ac,#0b7a8c)" stroke="currentColor" stroke-width="2"/>` +
        `<path d="M${cx - rx} ${botY}A${rx} ${ry} 0 0 1 ${cx + rx} ${botY}" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5 4" stroke-opacity=".7"/>` +
        fseg(a, b) +
        `<circle cx="${cx}" cy="${topY}" r="3" fill="currentColor"/>` +
        ftext(showD ? L.d : L.r, (a[0] + b[0]) / 2, topY - ry - 6) +
        ftext(L.h, cx + rx + 10, topY + bodyH / 2 + 5, 'start')
    )
}

function angleArc(A, B, C, mark, r = 20) {
    if (!mark) return ''
    const len1 = Math.hypot(A[0] - B[0], A[1] - B[1]) || 1
    const len2 = Math.hypot(C[0] - B[0], C[1] - B[1]) || 1
    const ux1 = (A[0] - B[0]) / len1
    const uy1 = (A[1] - B[1]) / len1
    const ux2 = (C[0] - B[0]) / len2
    const uy2 = (C[1] - B[1]) / len2

    if (mark === 'right' || mark === '90') {
        const sz = 11
        const p1 = [B[0] + ux1 * sz, B[1] + uy1 * sz]
        const pc = [B[0] + ux1 * sz + ux2 * sz, B[1] + uy1 * sz + uy2 * sz]
        const p2 = [B[0] + ux2 * sz, B[1] + uy2 * sz]
        return `<path d="M${fx(p1[0])} ${fx(p1[1])} L${fx(pc[0])} ${fx(pc[1])} L${fx(p2[0])} ${fx(p2[1])}" fill="none" stroke="currentColor" stroke-width="1.5"/>`
    }

    const a1 = Math.atan2(uy1, ux1)
    const a2 = Math.atan2(uy2, ux2)
    let diff = a2 - a1
    while (diff <= -Math.PI) diff += 2 * Math.PI
    while (diff > Math.PI) diff -= 2 * Math.PI
    const p1 = [B[0] + r * Math.cos(a1), B[1] + r * Math.sin(a1)]
    const p2 = [B[0] + r * Math.cos(a2), B[1] + r * Math.sin(a2)]
    const sweep = diff > 0 ? 1 : 0
    const mid = a1 + diff / 2
    const lr = r + 15
    const lx = B[0] + lr * Math.cos(mid)
    const ly = B[1] + lr * Math.sin(mid) + 4

    let extra = ''
    if (mark === 'dot') {
        const dr = r * 0.58
        extra = `<circle cx="${fx(B[0] + dr * Math.cos(mid))}" cy="${fx(B[1] + dr * Math.sin(mid))}" r="2.8" fill="currentColor"/>`
    } else if (mark === 'tick' || mark === 'arc') {
        const tx = B[0] + r * Math.cos(mid)
        const ty = B[1] + r * Math.sin(mid)
        extra = `<line x1="${fx(tx - 3)}" y1="${fx(ty - 3)}" x2="${fx(tx + 3)}" y2="${fx(ty + 3)}" stroke="currentColor" stroke-width="1.6"/>`
    } else if (mark === 'double' || mark === 'tick2') {
        const d1 = a1 + diff * 0.35
        const d2 = a1 + diff * 0.65
        extra =
            `<circle cx="${fx(B[0] + r * 0.6 * Math.cos(d1))}" cy="${fx(B[1] + r * 0.6 * Math.sin(d1))}" r="2" fill="currentColor"/>` +
            `<circle cx="${fx(B[0] + r * 0.6 * Math.cos(d2))}" cy="${fx(B[1] + r * 0.6 * Math.sin(d2))}" r="2" fill="currentColor"/>`
    }

    const labelText = ['dot', 'tick', 'arc', 'double', 'tick2'].includes(mark) ? '' : mark
    return (
        `<path d="M${fx(p1[0])} ${fx(p1[1])} A${r} ${r} 0 0 ${sweep} ${fx(p2[0])} ${fx(p2[1])}" fill="none" stroke="currentColor" stroke-width="1.5"/>` +
        extra +
        (labelText ? `<text x="${fx(lx)}" y="${fx(ly)}" text-anchor="middle" font-size="12" fill="currentColor">${esc(labelText)}</text>` : '')
    )
}

function sideLabel(P1, P2, P3, text, dist = 18) {
    if (!text) return ''
    const mx = (P1[0] + P2[0]) / 2
    const my = (P1[1] + P2[1]) / 2
    const dx = P2[0] - P1[0]
    const dy = P2[1] - P1[1]
    const len = Math.hypot(dx, dy) || 1
    let nx = -dy / len
    let ny = dx / len
    if (nx * (P3[0] - mx) + ny * (P3[1] - my) > 0) {
        nx = -nx
        ny = -ny
    }
    const isUnknown = String(text).trim().toLowerCase() === 'x' || /^[a-z]$/.test(String(text).trim())
    return `<text x="${fx(mx + nx * dist)}" y="${fx(my + ny * dist + 4)}" text-anchor="middle" font-size="13" ${isUnknown ? 'font-style="italic" font-weight="700"' : ''} fill="currentColor">${esc(String(text))}</text>`
}

function vertexLabel(V, opp1, opp2, text, dist = 16, fixedOffset = null) {
    if (!text) return ''
    if (Array.isArray(fixedOffset) && fixedOffset.length === 2) {
        return `<text x="${fx(V[0] + fixedOffset[0])}" y="${fx(V[1] + fixedOffset[1])}" text-anchor="middle" font-size="14" font-weight="700" fill="currentColor">${esc(String(text))}</text>`
    }
    const cx = (opp1[0] + opp2[0]) / 2
    const cy = (opp1[1] + opp2[1]) / 2
    const dx = V[0] - cx
    const dy = V[1] - cy
    const len = Math.hypot(dx, dy) || 1
    return `<text x="${fx(V[0] + (dx / len) * dist)}" y="${fx(V[1] + (dy / len) * dist + 4)}" text-anchor="middle" font-size="14" font-weight="700" fill="currentColor">${esc(String(text))}</text>`
}

function resolveTriangleSides(verts, sides) {
    const v0 = verts[0] || ''
    const v1 = verts[1] || ''
    const v2 = verts[2] || ''
    const oppLower = (V) => (V && /^[A-Z]$/.test(V) ? V.toLowerCase() : '')

    if (Array.isArray(sides)) {
        return [sides[0] ?? '', sides[1] ?? '', sides[2] ?? '']
    }
    const map = sides || {}
    return [
        map.s01 ?? map[v2.toLowerCase()] ?? (map.autoOpposite ? oppLower(v2) : ''),
        map.s12 ?? map[v0.toLowerCase()] ?? (map.autoOpposite ? oppLower(v0) : ''),
        map.s20 ?? map[v1.toLowerCase()] ?? (map.autoOpposite ? oppLower(v1) : ''),
    ]
}

function simTriFig(s) {
    if (s.mode === 'bowtie' || s.bowtie) {
        const b = s.bowtie || s
        const [T, R, P, Q, S] = b.pts
        const v = b.v || ['T', 'R', 'P', 'Q', 'S']
        const sd = b.sides || {}
        const ang = b.angles || {}
        const rOff = b.rOffset || [0, -16]
        let g = fpoly([T, R, S], 0.14) + fpoly([Q, R, P], 0.08)
        g +=
            angleArc(R, T, S, ang.t) +
            angleArc(T, R, S, ang.trs, 16) +
            angleArc(T, S, R, ang.s) +
            angleArc(R, Q, P, ang.q) +
            angleArc(Q, R, P, ang.qrp, 16) +
            angleArc(Q, P, R, ang.p) +
            sideLabel(T, R, S, sd.tr) +
            sideLabel(R, P, Q, sd.rp) +
            sideLabel(Q, R, P, sd.qr) +
            sideLabel(R, S, T, sd.rs) +
            sideLabel(S, T, R, sd.st) +
            sideLabel(P, Q, R, sd.pq) +
            vertexLabel(T, R, S, v[0]) +
            vertexLabel(R, T, S, v[1], 16, rOff) +
            vertexLabel(P, Q, R, v[2]) +
            vertexLabel(Q, R, P, v[3]) +
            vertexLabel(S, T, R, v[4])
        return g
    }

    const t1 = s.t1 || {}
    const t2 = s.t2 || {}
    const pts1 = t1.pts || [[45, 185], [225, 185], [105, 50]]
    const pts2 = t2.pts || [[325, 185], [495, 185], [385, 70]]
    const v1 = t1.v || ['A', 'B', 'C']
    const v2 = t2.v || ['D', 'E', 'F']
    const sd1 = resolveTriangleSides(v1, t1.sides)
    const sd2 = resolveTriangleSides(v2, t2.sides)
    const ang1 = t1.angles || []
    const ang2 = t2.angles || []

    const drawOne = (pts, v, sd, ang, op) =>
        fpoly(pts, op) +
        angleArc(pts[2], pts[0], pts[1], ang[0]) +
        angleArc(pts[0], pts[1], pts[2], ang[1]) +
        angleArc(pts[1], pts[2], pts[0], ang[2]) +
        sideLabel(pts[0], pts[1], pts[2], sd[0]) +
        sideLabel(pts[1], pts[2], pts[0], sd[1]) +
        sideLabel(pts[2], pts[0], pts[1], sd[2]) +
        vertexLabel(pts[0], pts[1], pts[2], v[0]) +
        vertexLabel(pts[1], pts[0], pts[2], v[1]) +
        vertexLabel(pts[2], pts[0], pts[1], v[2])

    return drawOne(pts1, v1, sd1, ang1, 0.14) + drawOne(pts2, v2, sd2, ang2, 0.09)
}

function obliqueFig(s) {
    const [A, B, C] = s.pts
    const v = s.v || []
    const sd = resolveTriangleSides(v, s.sides)
    const ang = s.angles || []
    let g = fpoly([A, B, C], 0.14)
    if (s.alt) {
        g += fseg(C, s.alt, true)
    }
    g +=
        angleArc(B, A, C, ang[0]) +
        angleArc(C, B, A, ang[1]) +
        angleArc(A, C, B, ang[2]) +
        sideLabel(A, B, C, sd[0]) +
        sideLabel(B, C, A, sd[1]) +
        sideLabel(C, A, B, sd[2]) +
        vertexLabel(A, B, C, v[0]) +
        vertexLabel(B, A, C, v[1]) +
        vertexLabel(C, A, B, v[2])
    return g
}

function twotriFig(s) {
    const [A, B, C, D] = s.pts
    const v = s.v || []
    const sd = s.sides || {}
    const ang = s.angles || {}
    let g = fpoly([A, B, C], 0.14) + fpoly([B, D, C], 0.08)
    g +=
        angleArc(B, A, C, ang.bac) +
        angleArc(C, B, A, ang.abc) +
        angleArc(A, C, B, ang.acb) +
        angleArc(D, B, C, ang.dbc) +
        angleArc(B, C, D, ang.dcb) +
        angleArc(B, D, C, ang.bdc) +
        sideLabel(A, B, C, sd.ab) +
        sideLabel(C, A, B, sd.ca) +
        sideLabel(B, D, C, sd.bd) +
        sideLabel(D, C, B, sd.cd) +
        (sd.bc ? `<text x="${fx((B[0] + C[0]) / 2 + 8)}" y="${fx((B[1] + C[1]) / 2)}" font-size="12" fill="currentColor">${esc(sd.bc)}</text>` : '') +
        vertexLabel(A, B, C, v[0]) +
        vertexLabel(B, A, D, v[1]) +
        vertexLabel(C, A, D, v[2]) +
        vertexLabel(D, B, C, v[3])
    return g
}

function jumpsFig({ min, max, size, count, den = 1 }) {
    const L = 26
    const x = (v) => L + ((v - min) * (SIM_W - 2 * L)) / (max - min)
    const label = (i) => (den === 1 ? (i > 0 ? `+${i}` : i) : i % den === 0 ? i / den : '')
    let s = fseg([L - 16, 140], [SIM_W - L + 16, 140])
    for (let i = min; i <= max; i++)
        s += fseg([x(i), 133], [x(i), 147]) + ftext(label(i), x(i), 168)
    for (let j = 0; j < count; j++) {
        const a = x(j * size)
        const b = x((j + 1) * size)
        const d = Math.sign(size)
        s += fseg([a, 105], [b, 105]) + fseg([a, 97], [a, 113]) +
            `<path d="M${fx(b)} 105l${-10 * d} -6v12z" fill="currentColor"/>`
    }
    return s
}
function compositeFig(s) {
    return (
        `<path d="${esc(s.d)}" fill-rule="evenodd" fill-opacity=".15" style="fill:var(--hgt-ac,#0b7a8c)" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>` +
        (s.dash || []).map(([x1, y1, x2, y2]) => fseg([x1, y1], [x2, y2], true)).join('') +
        (s.labels || []).map(([t, x, y, anchor]) => ftext(t, x, y, anchor)).join('')
    )
}

const FIGS = {
    rprism: rPrismFig,
    tprism: tPrismFig,
    parallelogram: parallelogramFig,
    triangle: areaTriangleFig,
    circle: circleFig,
    cylinder: cylinderFig,
    oblique: obliqueFig,
    twotri: twotriFig,
    simtri: simTriFig,
    polygeom: polygeomFig,
    jumps: jumpsFig,
    composite: compositeFig,
}

const shapeSvg = (s) => {
    if (!s || !FIGS[s.kind]) return ''
    const isWide = s.kind === 'simtri' || s.kind === 'jumps'
    const w = isWide ? SIM_W : FIG_W
    const h = isWide ? SIM_H : FIG_H
    const maxW = isWide ? '100%' : `${FIG_W}px`
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="display:block;width:100%;max-width:${maxW};height:auto" role="img" aria-label="${esc(s.kind)} diagram">${FIGS[s.kind](s)}</svg>`
}

const simTriSvg = (q) => {
    const spec = q.simtri || (q.shape?.kind === 'simtri' ? q.shape : null)
    return spec ? shapeSvg({ ...spec, kind: 'simtri' }) : ''
}

/* ---------- downloads ---------- */

function buildDownload(Q, hw, res) {
    const rows = Q.map((q, i) => {
        const r = res && res[i]
        const fields = getMultiFields(q)
        const blank = isMulti(q)
            ? fields.map((f) => `${f.label ? `${f.label}: ` : ''}______${f.suffix ? ` ${plain(f.suffix)}` : ''}`).join(' , ')
            : {
                num: '______', frac: '______', est: '______', between: '____ and ____', two: '____ and ____', cmp: '____',
                pick: '____', order: '__________', tf: 'Yes / No', check: 'Correct / Incorrect: ______',
                choice: (q.opts || []).join(' / '),
                plot: 'Plot on the grid below',
                seg: 'Plot the endpoints on the grid below, using open or closed dots',
                parabola: 'Plot the vertex and two other points on the grid below',
                trig: 'Plot points on the trig graph below',
            }[q.type] || '______'
        const answerLine = r
            ? `Your answer: ${esc(filled(q, r.v) ? plain(showAnswer(q, r.v)) : '(blank)')} &nbsp; <b>${r.ok ? '✓ Correct' : '✗ Correct answer: ' + esc(plain(showCorrect(q)))
            }</b>`
            : 'Answer: ' + esc(blank)
        const items = q.items
            ? '<p>' + q.items.map((t, j) => 'ABCD'[j] + '. ' + esc(plain(t))).join(' &nbsp; ') + '</p>'
            : ''
        const tbl = q.table ? tableHtml(q.table) : ''
        const note = q.note ? `<p>${esc(q.note)}: ${r ? esc(r.note || '(blank)') : '______________________'}</p>` : ''
        const why = r && q.why ? `<p><i>${esc(plain(q.why))}</i></p>` : ''
        const fig = q.tri ? `<div class="fig">${triangle(q.tri)}</div>` : ''
        const sim = q.simtri ? `<div class="fig fig-wide">${simTriSvg(q)}</div>` : ''
        const nl = q.nl && (q.type === 'pick' || res) ? `<div class="fig">${numberLine(q.nl.min, q.nl.max, q.nl.pts)}</div>` : ''
        const graph = isGraph(q)
            ? `<div class="fig">${plotSvg(q, r ? r.v : null, !!r)}</div>`
            : q.graph ? `<div class="fig">${staticSvg(q)}</div>` : ''
        const shape = q.shape ? `<div class="fig${q.shape.kind === 'simtri' ? ' fig-wide' : ''}">${shapeSvg(q.shape)}</div>` : ''
        return `<div class="q"><b>${i + 1}.</b> ${esc(plain(q.q))}${items}${tbl}${fig}${sim}${nl}${graph}${shape}<p>${answerLine}</p>${note}${why}</div>`
    }).join('')
    const top = res
        ? `<p><b>Score: ${res.filter((r) => r.ok).length} / ${Q.length}</b></p>`
        : '<p>Name: ______________________ &nbsp; Date: ____________</p>'
    const title = `${hw.topic_name} ${res ? 'results' : 'worksheet'}`
    return `<!doctype html><meta charset="utf-8"><title>${esc(title)}</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#111}.q{border:1px solid #bbb;border-radius:6px;padding:8px 12px;margin:8px 0;break-inside:avoid}.q p{margin:4px 0}.fig{max-width:420px;color:#111}.fig-wide{max-width:680px}.fig svg{width:100%;height:auto}</style><h1>Grade ${hw.grade}: ${esc(title)}</h1>${top}${rows}`
}

function downloadFile(filename, html) {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
}

/* ---------- small components ---------- */

const Figure = ({ svg, className }) => (
    <div className={className} dangerouslySetInnerHTML={{ __html: svg }} />
)

const Items = ({ q }) =>
    q.items ? (
        <div className="hgt-items">
            {q.items.map((t, j) => (
                <span key={j}>
                    {'ABCD'[j]}. <Tex text={t} />
                </span>
            ))}
        </div>
    ) : null

const OPTIONS = {
    cmp: ['<', '=', '>'],
    pick: ['A', 'B', 'C', 'D'],
    tf: ['Yes', 'No'],
    check: ['Correct', 'Incorrect'],
}

function GraphField({ q, value, onChange }) {
    const need = plotNeed(q)
    const pts = Array.isArray(value) ? value : []
    const geom = graphGeom(q)
    const isSegQ = q.type === 'seg'

    const place = (e) => {
        const box = e.currentTarget.querySelector('svg').getBoundingClientRect()
        const p = geom.snap(
            ((e.clientX - box.left) / box.width) * geom.W,
            ((e.clientY - box.top) / box.height) * geom.H
        )
        if (!p || (q.given || []).some((g) => same(g, p))) return
        const hit = pts.findIndex((x) => same(x, p))

        if (isSegQ) {
            if (hit < 0) return onChange([...pts, [p[0], p[1], false]].slice(-need))
            if (!pts[hit][2]) return onChange(pts.map((x, j) => (j === hit ? [x[0], x[1], true] : x)))
            return onChange(pts.filter((_, j) => j !== hit))
        }

        onChange(hit >= 0 ? pts.filter((_, j) => j !== hit) : [...pts, p].slice(-need))
    }

    const left = need - pts.length
    const doneLabel =
        q.type === 'parabola' || q.type === 'trig' ? 'Points placed.' : 'Line drawn.'

    return (
        <div>
            <div
                className="hgt-graph hgt-click"
                role="group"
                aria-label="Coordinate grid. Click to place points."
                onClick={place}
                dangerouslySetInnerHTML={{ __html: plotSvg(q, pts, false) }}
            />
            <p className="hgt-sub">
                {isSegQ
                    ? `${left > 0 ? `Place ${left} more endpoint${left > 1 ? 's' : ''}. ` : ''}Click the grid to place a closed dot. Click a dot again to make it open, and once more to remove it.`
                    : left > 0
                        ? `Click the grid to place ${left} more point${left > 1 ? 's' : ''}.`
                        : `${doneLabel} Click a point to remove it, or click another spot to replace the oldest point.`}
                {pts.length > 0 && (
                    <> Your points: {pts.map((p) => (isSegQ ? `${ptText(p)} ${p[2] ? 'open' : 'closed'}` : ptText(p))).join(', ')}</>
                )}
            </p>
            {pts.length > 0 && (
                <button type="button" className="hgt-alt" onClick={() => onChange([])}>
                    Clear points
                </button>
            )}
        </div>
    )
}

function MultiField({ q, value, onChange }) {
    const fields = getMultiFields(q)
    const current = value || {}

    // console.log('render', q.q.slice(0, 20), JSON.stringify(value))   // add

    const updateField = (idx, key, nextVal) => {
        // console.log('update', idx, key, nextVal)
        if (Array.isArray(value)) {
            const copy = [...value]
            copy[idx] = nextVal
            onChange(copy)
        } else {
            onChange({ ...current, [key]: nextVal })
        }
    }

    return (
        <div className={`hgt-multi${q.inline ? ' hgt-multi-inline' : ''}`} style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 18px', alignItems: 'center', marginTop: '8px' }}>
            {fields.map((f, idx) => {
                const key = f.key ?? idx
                const val = Array.isArray(value) ? (value[idx] ?? '') : (current[key] ?? '')
                return (
                    <label key={key} className="hgt-multi-row" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                        {f.label && (
                            <span className="hgt-multi-label">
                                <Tex text={f.label} />
                            </span>
                        )}
                        {f.opts ? (
                            <select
                                value={val}
                                aria-label={f.label ? plain(f.label) : `Answer ${idx + 1}`}
                                onChange={(e) => updateField(idx, key, e.target.value)}
                            >
                                <option value="">Choose</option>
                                {f.opts.map((o) => (
                                    <option key={o} value={o}>{o}</option>
                                ))}
                            </select>
                        ) : (
                            <input
                                value={val}
                                inputMode={f.match === 'text' || f.neg ? 'text' : 'decimal'}
                                placeholder={f.placeholder || ''}
                                autoComplete="off"
                                aria-label={f.label ? plain(f.label) : `Answer ${idx + 1}`}
                                onChange={(e) => updateField(idx, key, e.target.value)}
                            />
                        )}
                        {f.suffix && (
                            <span className="hgt-multi-suffix">
                                <Tex text={f.suffix} />
                            </span>
                        )}
                    </label>
                )
            })}
        </div>
    )
}

function Field({ q, value, onChange }) {
    const { type } = q
    const singleLetter = type === 'order' && String(q.a).length === 1

    if (isMulti(q)) return <MultiField q={q} value={value} onChange={onChange} />
    if (isGraph(q)) return <GraphField q={q} value={value} onChange={onChange} />

    if (type === 'between') {
        const v = value || ['', '']
        return (
            <span>
                <input value={v[0]} inputMode="numeric" aria-label="Lower whole number" onChange={(e) => onChange([e.target.value, v[1]])} />{' '}
                and{' '}
                <input value={v[1]} inputMode="numeric" aria-label="Upper whole number" onChange={(e) => onChange([v[0], e.target.value])} />
            </span>
        )
    }
    if (type === 'two') {
        const v = value || ['', '']
        return (
            <span>
                <input value={v[0]} inputMode="decimal" placeholder="1st value" aria-label="First value" onChange={(e) => onChange([e.target.value, v[1]])} />{' '}
                and{' '}
                <input value={v[1]} inputMode="decimal" placeholder="2nd value" aria-label="Second value" onChange={(e) => onChange([v[0], e.target.value])} />
            </span>
        )
    }
    if (type === 'factor') {
        return (
            <span>
                <input
                    value={value || ''}
                    className="hgt-wide"
                    inputMode="text"
                    placeholder="e.g. 2(x+3)(x-1)"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-label="Your factored answer"
                    onChange={(e) => onChange(e.target.value)}
                />
                <span className="hgt-sub" style={{ display: 'block' }}>
                    Factor completely. Use ^ for exponents, like x^2.
                </span>
            </span>
        )
    }
    if (type === 'choice' || OPTIONS[type]) {
        const opts = type === 'choice' ? q.opts || [] : OPTIONS[type]
        const v = type === 'check' ? value || ['', ''] : value || ''
        const sel = type === 'check' ? v[0] : v
        return (
            <span>
                <select
                    value={sel}
                    aria-label="Your answer"
                    onChange={(e) => onChange(type === 'check' ? [e.target.value, v[1]] : e.target.value)}
                >
                    <option value="">Choose</option>
                    {opts.map((o) => (
                        <option key={o} value={o}>{o}</option>
                    ))}
                </select>
                {type === 'check' && sel === 'Incorrect' && (
                    <>
                        {' '}
                        <input
                            value={v[1]}
                            className="hgt-wide"
                            placeholder="correct value"
                            inputMode={q.neg ? 'text' : 'decimal'}
                            aria-label="Corrected value"
                            onChange={(e) => onChange([v[0], e.target.value])}
                        />
                    </>
                )}
            </span>
        )
    }
    return (
        <input
            value={value || ''}
            className={(type === 'order' && !singleLetter) || type === 'est' ? 'hgt-wide' : ''}
            inputMode={type === 'order' || q.neg ? 'text' : 'decimal'}
            placeholder={
                type === 'order'
                    ? singleLetter ? 'Type a letter' : 'e.g. BCDA'
                    : type === 'frac' ? 'e.g. 3/4' : ''
            }
            maxLength={type === 'order' ? (singleLetter ? 1 : 12) : undefined}
            autoComplete="off"
            aria-label="Your answer"
            onChange={(e) => onChange(e.target.value)}
        />
    )
}

/* ---------- main component ---------- */

const Worksheet = ({ homework, onExit }) => {
    const Q = homework.questions
    const [answers, setAnswers] = useState({})
    const [notes, setNotes] = useState({})
    const [results, setResults] = useState(null)
    const [saveStatus, setSaveStatus] = useState('idle')
    const [saveError, setSaveError] = useState('')

    const setAnswer = (i, v) => setAnswers((a) => ({ ...a, [i]: v }))
    const setNote = (i, v) => setNotes((n) => ({ ...n, [i]: v }))
    const answered = Q.filter((q, i) => filled(q, answers[i])).length

    const reduxEmail = useSelector(s => s.personDetail?.email) || ""

    console.log(reduxEmail, 'reduxEmail')
    const [typedEmail, setTypedEmail] = useState('')
    const email = (reduxEmail || typedEmail).trim()

    const emailInput = !reduxEmail && (
        <input
            type="email"
            className="hgt-wide"
            placeholder="Your account email"
            aria-label="Your account email"
            value={typedEmail}
            onChange={(e) => setTypedEmail(e.target.value)}
        />
    )


    const saveScore = (numCorrect) => {
        setSaveStatus('saving')
        setSaveError('')
        axios
            .post(`${API_BASE}/worksheet/submit-marks`,
                { accessCode: homework.access_code, numCorrect, email },
                { withCredentials: true })
            .then(() => setSaveStatus('saved'))
            .catch((err) => {
                console.error('Error saving worksheet score:', err)
                setSaveError(err.response?.data?.error || err.message || '')
                setSaveStatus('error')
            })
    }

    const submit = () => {
        const graded = Q.map((q, i) => ({ q, v: answers[i], note: notes[i], ok: grade(q, answers[i]) }))
        setResults(graded)
        window.scrollTo(0, 0)
        saveScore(graded.filter((r) => r.ok).length)
    }
    const retry = () => {
        setAnswers({})
        setNotes({})
        setResults(null)
        setSaveStatus('idle')
        setSaveError('')
        window.scrollTo(0, 0)
    }

    if (results) {
        const score = results.filter((r) => r.ok).length
        const pct = Math.round((100 * score) / Q.length)
        return (
            <div className="hgt">
                <h1>Your results</h1>
                <div className="hgt-q">
                    <div className="hgt-score">{score} / {Q.length}</div>
                    <p className="hgt-sub">
                        {saveStatus === 'saving' && 'Saving your score…'}
                        {saveStatus === 'saved' && 'Score saved'}
                    </p>

                    {saveStatus === 'error' && (
                        <div role="alert">
                            <p><b>Your score didn't save.</b> Press Retry. If it still fails, send this message to your tutor before leaving this page:</p>
                            <p style={{ userSelect: 'all', border: '1px dashed currentColor', borderRadius: 6, padding: 10 }}>
                                My score didn't save. Worksheet: {homework.access_code}. Score: {score}/{Q.length}. Error: {saveError || 'unknown'}
                            </p>
                            {emailInput}{' '}
                            <button onClick={() => saveScore(score)}>Retry saving</button>{' '}
                            <button className="hgt-alt" onClick={() => navigator.clipboard.writeText(
                                `My score didn't save. Worksheet: ${homework.access_code}. Score: ${score}/${Q.length}. Error: ${saveError || 'unknown'}`
                            )}>Copy message</button>
                        </div>
                    )}
                </div>
                <div className="hgt-bar">
                    <button onClick={() => downloadFile(`${homework.access_code}-results.html`, buildDownload(Q, homework, results))}>Download results</button>
                    <button className="hgt-alt" onClick={retry}>Try again</button>
                    <button className="hgt-alt" onClick={onExit}>Enter a different code</button>
                </div>
                <div className="hgt-grid">
                    {results.map(({ q, v, note, ok }, i) => (
                        <div key={i} className={questionCardClass(q, ok ? 'hgt-ok' : 'hgt-no')}>
                            <p className="hgt-text"><span className="hgt-n">{i + 1}.</span><Tex text={q.q} /></p>
                            <Items q={q} />
                            <TableOfValues table={q.table} />
                            <p className="hgt-res">
                                <span className={`hgt-tag ${ok ? 'hgt-ok' : 'hgt-no'}`}>{ok ? '✓' : '✗'}</span>{' '}
                                {filled(q, v) ? <Tex text={showAnswer(q, v)} /> : '(blank)'}
                                {!ok && (<> · Answer: <b><Tex text={showCorrect(q)} /></b></>)}
                            </p>
                            {q.note && <p className="hgt-res hgt-mut">{q.note}: {note || '(blank)'}</p>}
                            {q.why && <p className="hgt-res hgt-mut"><Tex text={q.why} /></p>}
                            {q.tri && <Figure className="hgt-fig" svg={triangle(q.tri)} />}
                            {q.simtri && <Figure className="hgt-fig hgt-simtri" svg={simTriSvg(q)} />}
                            {q.nl && (q.rev || q.type === 'pick') && <Figure className="hgt-nl" svg={numberLine(q.nl.min, q.nl.max, q.nl.pts)} />}
                            {q.graph && <Figure className="hgt-graph" svg={staticSvg(q)} />}
                            {q.shape && <Figure className={`hgt-fig${q.shape.kind === 'simtri' ? ' hgt-simtri' : ''}`} svg={shapeSvg(q.shape)} />}
                            {isGraph(q) && <Figure className="hgt-graph" svg={plotSvg(q, v, true)} />}
                        </div>
                    ))}
                </div>
            </div>
        )
    }

    return (
        <div className="hgt">
            <h1>Grade {homework.grade}: {homework.topic_name}</h1>
            {homework.description && <p className="hgt-sub">{homework.description}</p>}
            <p className="hgt-sub">Answer every question, then press Submit. It is marked for you straight away.</p>
            <button className="hgt-alt" onClick={() => downloadFile(`${homework.access_code}-worksheet.html`, buildDownload(Q, homework, null))}>
                Download worksheet
            </button>{' '}
            <button className="hgt-alt" onClick={onExit}>Enter a different code</button>
            <div className="hgt-grid">
                {Q.map((q, i) => (
                    <div key={i} className={questionCardClass(q)}>
                        <p className="hgt-text"><span className="hgt-n">{i + 1}.</span><Tex text={q.q} /></p>
                        <Items q={q} />
                        <TableOfValues table={q.table} />
                        {q.simtri && <Figure className="hgt-fig hgt-simtri" svg={simTriSvg(q)} />}
                        {q.graph && <Figure className="hgt-graph" svg={staticSvg(q)} />}
                        {q.shape && <Figure className={`hgt-fig${q.shape.kind === 'simtri' ? ' hgt-simtri' : ''}`} svg={shapeSvg(q.shape)} />}
                        <Field q={q} value={answers[i]} onChange={(v) => setAnswer(i, v)} />
                        {q.note && (
                            <input
                                className="hgt-note"
                                placeholder={q.note}
                                aria-label={q.note}
                                value={notes[i] || ''}
                                onChange={(e) => setNote(i, e.target.value)}
                            />
                        )}
                        {q.tri && <Figure className="hgt-fig" svg={triangle(q.tri)} />}
                        {q.type === 'pick' && q.nl && <Figure className="hgt-nl" svg={numberLine(q.nl.min, q.nl.max, q.nl.pts)} />}
                    </div>
                ))}
            </div>
            <div className="hgt-bar">
                {emailInput}
                <button onClick={submit}>Submit</button>
                <span className="hgt-msg">
                    {answered} of {Q.length} answered{answered < Q.length ? '. Blank answers count as incorrect.' : ''}
                </span>
            </div>
        </div>
    )
}

/* ---------- code entry, then loads the homework ---------- */

const HomeworkGroupLoggedIn = () => {
    const [codeInput, setCodeInput] = useState('')
    const [homework, setHomework] = useState(null)
    const [status, setStatus] = useState('idle')
    const [triedCode, setTriedCode] = useState('')

    const loadHomework = async (e) => {
        e.preventDefault()
        const code = codeInput.trim().toUpperCase()
        if (!code) return

        setStatus('loading')
        setTriedCode(code)

        const { data, error } = await supabase
            .from('homework')
            .select('id, grade, access_code, topic_name, description, questions, total_points')
            .eq('access_code', code)
            .eq('is_published', true)
            .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
            .maybeSingle()

        if (error) return setStatus('error')
        if (!data || !Array.isArray(data.questions) || data.questions.length === 0) return setStatus('missing')

        setHomework(data)
        setStatus('ready')
    }

    const exitHomework = () => {
        setHomework(null)
        setCodeInput('')
        setStatus('idle')
        window.scrollTo(0, 0)
    }

    if (status === 'ready' && homework) {
        return (
            <LoggedInLayout>
                <Worksheet key={homework.id} homework={homework} onExit={exitHomework} />
            </LoggedInLayout>
        )
    }

    return (
        <LoggedInLayout>
            <div className="hgt">
                <h1>Enter your homework code</h1>
                <p className="hgt-sub">Your tutor gave you a code. Type it in below to open your homework.</p>

                <form onSubmit={loadHomework}>
                    <input
                        value={codeInput}
                        className="hgt-wide"
                        placeholder="e.g. SQRT9"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        aria-label="Homework code"
                        onChange={(e) => {
                            setCodeInput(e.target.value)
                            if (status === 'missing' || status === 'error') setStatus('idle')
                        }}
                    />{' '}
                    <button type="submit" disabled={status === 'loading' || !codeInput.trim()}>
                        {status === 'loading' ? 'Checking…' : 'Open homework'}
                    </button>
                </form>

                {status === 'missing' && (
                    <p className="hgt-sub" role="alert">
                        We couldn't find homework for the code "{triedCode}". Check the code you were given and try again.
                    </p>
                )}
                {status === 'error' && (
                    <p className="hgt-sub" role="alert">
                        Something went wrong loading the homework. Please try again.
                    </p>
                )}
            </div>
        </LoggedInLayout>
    )
}

export default HomeworkGroupLoggedIn