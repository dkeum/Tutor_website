import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";


const API_BASE = import.meta.env.VITE_ENVIRONMENT == "DEVELOPMENT" ? "http://localhost:3000" : import.meta.env.VITE_API_BASE_URL;


const PRIMARY = "#4441c4";
const BORDER = "#c7c4d6";

const STAGE_LABELS = {
    new_lead: "New lead",
    in_conversation: "In conversation",
    follow_up: "Follow-up",
    cold_lead: "Gone cold",
    booked_call: "Call booked",
    cancelled: "Call cancelled",
};

const ENROLLMENT_LABELS = {
    one_on_one: "one-on-one",
    group: "group",
    both: "one-on-one and group",
};

const MESSAGE_STAGES = ["new_lead", "in_conversation"];

function fmtDateTime(iso) {
    if (!iso) return "—";
    return new Date(iso).toLocaleString("en-CA", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });
}

// ---------- lead rules (the stat boxes and the table filters share these) ----------
const isEnrolled = (l) => !!l.enrollment_type;
const isLost = (l) => l.opportunity_active === false;
const needsReply = (l) =>
    !isLost(l) &&
    !isEnrolled(l) &&
    !!l.last_inbound_at &&
    (!l.last_outbound_at || new Date(l.last_inbound_at) > new Date(l.last_outbound_at));
const repliedToEmail = (l) =>
    l.messages_sent > 0 &&
    !!l.last_response_at &&
    (!l.last_message_at || new Date(l.last_response_at) > new Date(l.last_message_at));

// Where is this lead in the automated email sequence?
//   none = never started, running = steps still waiting, stopped = cancelled before finishing,
//   done = every email sent, unsub = they unsubscribed
function emailInfo(l) {
    const total = l.email_steps_total || 0;
    const sent = l.emails_sent || 0;
    if (l.unsubscribed_at) return { key: "unsub", label: "Unsubscribed", tone: "bad", sent, total };
    if (!total) return { key: "none", label: "Not started", tone: "muted", sent, total };
    if (l.next_run_at) return { key: "running", label: "Running", tone: "good", sent, total };
    if (sent >= total) return { key: "done", label: "Finished", tone: "neutral", sent, total };
    return {
        key: "stopped",
        label: l.stage === "booked_call" ? "Stopped (call booked)" : "Stopped",
        tone: "warn",
        sent,
        total,
    };
}

const FILTERS = [
    { key: "all", label: "Total leads", test: () => true },
    { key: "needs_reply", label: "Waiting on your reply", test: needsReply },
    { key: "messages", label: "In message stage", test: (l) => MESSAGE_STAGES.includes(l.stage) && !isLost(l) },
    { key: "qualified", label: "Need grade 9–10", test: (l) => !!l.is_qualified },
    { key: "email", label: "Gave an email", test: (l) => !!l.email },
    { key: "phone", label: "Gave a phone number", test: (l) => !!l.phone },
    { key: "clicked", label: "Clicked the calendar link", test: (l) => !!l.calendar_link_clicked_at },
    { key: "booked", label: "Booked a call", test: (l) => l.stage === "booked_call" },
    { key: "one_on_one", label: "Enrolled one-on-one", test: (l) => ["one_on_one", "both"].includes(l.enrollment_type) },
    { key: "group", label: "Enrolled in a group", test: (l) => ["group", "both"].includes(l.enrollment_type) },
    { key: "open", label: "Open opportunities", test: (l) => !isLost(l) && !isEnrolled(l) },
    { key: "lost", label: "Opportunities lost", test: isLost },
    { key: "seq_none", label: "Emails not started", test: (l) => emailInfo(l).key === "none" },
    { key: "seq_running", label: "Emails running", test: (l) => emailInfo(l).key === "running" },
    { key: "seq_stopped", label: "Emails stopped", test: (l) => emailInfo(l).key === "stopped" },
    { key: "seq_done", label: "Emails finished", test: (l) => emailInfo(l).key === "done" },
    { key: "seq_unsub", label: "Unsubscribed", test: (l) => emailInfo(l).key === "unsub" },
];

// ---------- formatting ----------
function timeAgo(iso) {
    if (!iso) return "—";
    const secs = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (secs < 3600) return `${Math.max(1, Math.round(secs / 60))}m ago`;
    if (secs < 86400) return `${Math.round(secs / 3600)}h ago`;
    return `${Math.round(secs / 86400)}d ago`;
}

function timeUntil(iso) {
    if (!iso) return "";
    const secs = (new Date(iso).getTime() - Date.now()) / 1000;
    if (secs <= 60) return "due now";
    if (secs < 3600) return `in ${Math.round(secs / 60)}m`;
    if (secs < 86400) return `in ${Math.round(secs / 3600)}h`;
    return `in ${Math.round(secs / 86400)}d`;
}

function fmtDate(iso) {
    if (!iso) return "—";
    return new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
}

function statusOf(l) {
    if (l.enrollment_type) {
        return { text: `Enrolled (${ENROLLMENT_LABELS[l.enrollment_type] || l.enrollment_type})`, tone: "good" };
    }
    if (isLost(l)) {
        return { text: l.lost_reason ? `Lost: ${l.lost_reason}` : "Lost", tone: "bad" };
    }
    return {
        text: STAGE_LABELS[l.stage] || l.stage || "Unknown",
        tone: l.stage === "booked_call" ? "good" : "neutral",
    };
}

const TONE_CLASSES = {
    good: "bg-emerald-50 text-emerald-800",
    bad: "bg-red-50 text-red-800",
    warn: "bg-amber-50 text-amber-800",
    muted: "bg-slate-100 text-slate-600",
    neutral: "bg-[#eeedf8] text-[#3a37a8]",
};

// "a@x.com, b@y.com\nc@z.com" -> ["a@x.com", "b@y.com", "c@z.com"]
const parseEmails = (text) =>
    [...new Set(text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter((s) => s.includes("@")))];

const RESULT_TONE = { created: "text-emerald-700", existing: "text-slate-700", invalid: "text-red-700", error: "text-red-700" };

const matchesQuery = (l, q) =>
    !q || [l.first_name, l.email, l.phone].some((v) => v && String(v).toLowerCase().includes(q));

const leadName = (l) => l.first_name || l.email || "this lead";

// ---------- page ----------
const TrackLeads = () => {
    const [leads, setLeads] = useState([]);
    const [loadState, setLoadState] = useState("loading"); // loading | ready | forbidden | error
    const [view, setView] = useState("active"); // active | unqualified
    const [filterKey, setFilterKey] = useState("all");
    const [query, setQuery] = useState("");

    // add-by-email form
    const [addText, setAddText] = useState("");
    const [addName, setAddName] = useState("");
    const [adding, setAdding] = useState(false);
    const [addResults, setAddResults] = useState(null);
    const [addError, setAddError] = useState("");

    // per-lead actions
    const [busy, setBusy] = useState(null); // `${leadId}:${action}`
    const [actionError, setActionError] = useState("");
    const [actionNotice, setActionNotice] = useState("");
    const [unqualifyTarget, setUnqualifyTarget] = useState(null); // lead being marked unqualified

    const load = useCallback(async () => {
        setLoadState("loading");
        try {
            const { data } = await axios.get(`${API_BASE}/leads/dashboard`, { withCredentials: true });

            // An HTML page or other wrong response must not look like "no leads"
            if (!Array.isArray(data?.leads)) throw new Error("Unexpected response from /leads/dashboard");
            setLeads(data.leads);
            setLoadState("ready");
        } catch (err) {
            const code = err.response?.status;
            setLoadState(code === 401 || code === 403 ? "forbidden" : "error");
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    // Unqualified leads live in their own section and are left out of every active count.
    const activeLeads = useMemo(() => leads.filter((l) => !l.is_unqualified), [leads]);
    const unqualifiedLeads = useMemo(() => leads.filter((l) => l.is_unqualified), [leads]);

    const counts = useMemo(
        () => Object.fromEntries(FILTERS.map((f) => [f.key, activeLeads.filter(f.test).length])),
        [activeLeads]
    );

    const q = query.trim().toLowerCase();

    const visibleActive = useMemo(() => {
        const active = FILTERS.find((f) => f.key === filterKey) || FILTERS[0];
        return activeLeads.filter((l) => active.test(l) && matchesQuery(l, q));
    }, [activeLeads, filterKey, q]);

    const visibleUnqualified = useMemo(
        () => unqualifiedLeads.filter((l) => matchesQuery(l, q)),
        [unqualifiedLeads, q]
    );

    const handleAdd = async () => {
        const emails = parseEmails(addText);
        if (!emails.length) {
            setAddError("Enter at least one email address.");
            return;
        }
        setAdding(true);
        setAddError("");
        setAddResults(null);
        try {
            const { data } = await axios.post(
                `${API_BASE}/leads/manual`,
                { emails, first_name: emails.length === 1 ? addName.trim() : "" },
                { withCredentials: true }
            );
            setAddResults(data.results || []);
            setAddText("");
            setAddName("");
            await load();
        } catch (err) {
            const code = err.response?.status;
            setAddError(
                code === 401 || code === 403
                    ? "Your session is not the owner account. Sign in again."
                    : err.response?.data?.error || "Could not add those emails. Check the backend logs."
            );
        } finally {
            setAdding(false);
        }
    };

    // One helper for every per-lead button: posts, shows a notice or error, then reloads.
    const runAction = async ({ lead, action, path, body = {}, failText, successText }) => {
        setBusy(`${lead.id}:${action}`);
        setActionError("");
        setActionNotice("");
        try {
            const { data } = await axios.post(`${API_BASE}/leads/${lead.id}/${path}`, body, { withCredentials: true });
            console.log(data)
            setActionNotice(successText?.(data) || "Done.");
            await load();
            return true;
        } catch (err) {
            setActionError(err.response?.data?.error || failText);
            return false;
        } finally {
            setBusy(null);
        }
    };

    const handleStartEmails = (lead, resume) =>
        runAction({
            lead,
            action: "start",
            path: "start-emails",
            failText: `Could not ${resume ? "resume" : "start"} emails for ${leadName(lead)}. Check the backend logs.`,
            successText: (d) => `${leadName(lead)}: ${d?.message || "emails started"}.`,
        });

    const handleStopEmails = (lead) => {
        const ok = window.confirm(
            `Stop all remaining automated emails for ${leadName(lead)}? This cancels every step still waiting to run.`
        );
        if (!ok) return;
        return runAction({
            lead,
            action: "stop",
            path: "stop-emails",
            failText: `Could not stop emails for ${leadName(lead)}. Check the backend logs.`,
            successText: (d) => `Stopped ${d?.cancelled ?? 0} waiting steps for ${leadName(lead)}.`,
        });
    };

    const handleSendNext = (lead) => {
        const ok = window.confirm(`Send the next email to ${leadName(lead)} right now?`);
        if (!ok) return;
        return runAction({
            lead,
            action: "sendnext",
            path: "send-next-email",
            failText: `Could not send the next email to ${leadName(lead)}. Check the backend logs.`,
            successText: (d) => `${leadName(lead)}: ${d?.message || "email sent"}.`,
        });
    };

    const handleUnqualify = async (reason) => {
        const lead = unqualifyTarget;
        if (!lead) return;
        const ok = await runAction({
            lead,
            action: "unqualify",
            path: "unqualify",
            body: { reason },
            failText: `Could not mark ${leadName(lead)} unqualified. Check the backend logs.`,
            successText: (d) =>
                `${leadName(lead)} moved to Unqualified${d?.cancelled ? ` and ${d.cancelled} waiting email steps were cancelled` : ""}.`,
        });
        if (ok) setUnqualifyTarget(null);
    };

    const handleRequalify = (lead) =>
        runAction({
            lead,
            action: "requalify",
            path: "requalify",
            failText: `Could not move ${leadName(lead)} back. Check the backend logs.`,
            successText: () => `${leadName(lead)} is back in the active list. Emails were not restarted.`,
        });

    if (loadState === "forbidden") {
        return (
            <Shell>
                <Notice
                    title="This page is only for the account owner"
                    body="Sign in with the owner account, then reload the page."
                />
            </Shell>
        );
    }

    if (loadState === "error") {
        return (
            <Shell>
                <Notice
                    title="Couldn't load your leads"
                    body="Check that the backend is running and the /leads/dashboard route is registered, then try again."
                    action={<button onClick={load} className={primaryButton}>Try again</button>}
                />
            </Shell>
        );
    }

    const loadingFirst = loadState === "loading" && leads.length === 0;

    return (
        <Shell>
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-semibold text-slate-900">Leads</h1>
                    <p className="mt-1 text-sm text-slate-600">
                        Everyone who has messaged you or booked a call. Click a box to filter the list.
                    </p>
                </div>
                <button onClick={load} disabled={loadState === "loading"} className={outlineButton}>
                    {loadState === "loading" ? "Refreshing…" : "Refresh"}
                </button>
            </div>

            {/* Add leads by email */}
            <div className="mt-6 rounded-lg border bg-white p-4" style={{ borderColor: BORDER }}>
                <h2 className="text-sm font-semibold text-slate-900">Add leads by email</h2>
                <p className="mt-1 text-xs text-slate-600">
                    Paste one or more emails (separated by commas, spaces or new lines). Each new lead is saved and the email
                    sequence starts for them. Only add people who have agreed to hear from you.
                </p>
                <div className="mt-3 flex flex-wrap items-start gap-3">
                    <textarea
                        value={addText}
                        onChange={(e) => setAddText(e.target.value)}
                        rows={2}
                        placeholder="parent@example.com, another@example.com"
                        aria-label="Emails to add"
                        className="min-w-[260px] flex-1 rounded-md border bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#4441c4]"
                        style={{ borderColor: BORDER }}
                    />
                    <input
                        value={addName}
                        onChange={(e) => setAddName(e.target.value)}
                        placeholder="First name (single email only)"
                        aria-label="First name"
                        disabled={parseEmails(addText).length > 1}
                        className="w-56 rounded-md border bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#4441c4] disabled:opacity-50"
                        style={{ borderColor: BORDER }}
                    />
                    <button onClick={handleAdd} disabled={adding} className={`${primaryButton} disabled:opacity-60`}>
                        {adding ? "Adding…" : "Add and start emails"}
                    </button>
                </div>
                {addError && <p className="mt-2 text-sm text-red-700">{addError}</p>}
                {addResults && (
                    <ul className="mt-3 space-y-1 text-sm">
                        {addResults.map((r) => (
                            <li key={r.email} className={RESULT_TONE[r.status] || "text-slate-700"}>
                                <span className="font-medium">{r.email}</span>: {r.message}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            {actionError && <p role="alert" className="mt-4 text-sm text-red-700">{actionError}</p>}
            {actionNotice && <p role="status" className="mt-4 text-sm text-emerald-700">{actionNotice}</p>}

            {/* Active / Unqualified switch */}
            <div className="mt-6 flex gap-1 border-b" style={{ borderColor: BORDER }} role="tablist">
                <ViewTab selected={view === "active"} onClick={() => setView("active")}>
                    Active leads ({loadingFirst ? "…" : activeLeads.length})
                </ViewTab>
                <ViewTab selected={view === "unqualified"} onClick={() => setView("unqualified")}>
                    Unqualified ({loadingFirst ? "…" : unqualifiedLeads.length})
                </ViewTab>
            </div>

            {view === "active" && (
                <>
                    {/* Stat boxes double as filters */}
                    <div
                        className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border md:grid-cols-4"
                        style={{ backgroundColor: BORDER, borderColor: BORDER }}
                    >
                        {FILTERS.map((f) => {
                            const selected = f.key === filterKey;
                            return (
                                <button
                                    key={f.key}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => setFilterKey(f.key)}
                                    className={`px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4441c4] ${selected ? "bg-[#eeedf8]" : "bg-white hover:bg-slate-50"
                                        }`}
                                >
                                    <div
                                        className="text-2xl font-semibold tabular-nums"
                                        style={{ color: selected ? PRIMARY : "#0f172a" }}
                                    >
                                        {loadingFirst ? "…" : counts[f.key]}
                                    </div>
                                    <div className="text-sm text-slate-600">{f.label}</div>
                                </button>
                            );
                        })}
                    </div>

                    <SearchBar
                        query={query}
                        setQuery={setQuery}
                        showing={visibleActive.length}
                        total={activeLeads.length}
                    />

                    <div className="mt-3 overflow-x-auto rounded-lg border bg-white" style={{ borderColor: BORDER }}>
                        <table className="w-full min-w-[1040px] text-left text-sm">
                            <thead className="bg-slate-50 text-slate-600">
                                <tr>
                                    <Th>Lead</Th>
                                    <Th>Status</Th>
                                    <Th>Grade</Th>
                                    <Th>Contact</Th>
                                    <Th>First message</Th>
                                    <Th>Last reply</Th>
                                    <Th>Email sequence</Th>
                                    <Th>Calendar link</Th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleActive.map((l) => {
                                    const status = statusOf(l);
                                    const waiting = needsReply(l);
                                    const seq = emailInfo(l);
                                    const pct = seq.total ? Math.round((seq.sent / seq.total) * 100) : 0;
                                    const isBusy = (a) => busy === `${l.id}:${a}`;
                                    return (
                                        <tr key={l.id} className="border-t align-top" style={{ borderColor: BORDER }}>
                                            <td className="px-4 py-3">
                                                <div className="font-medium text-slate-900">{l.first_name || "Unnamed"}</div>
                                                <div className="text-xs text-slate-500">{l.source || "No source"}</div>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[status.tone]}`}>
                                                    {status.text}
                                                </span>
                                                {waiting && (
                                                    <div className="mt-1 text-xs font-medium text-amber-700">
                                                        Waiting on you since {timeAgo(l.last_inbound_at)}
                                                    </div>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => setUnqualifyTarget(l)}
                                                    disabled={busy !== null}
                                                    className={`mt-2 block ${smallButton}`}
                                                >
                                                    Mark unqualified
                                                </button>
                                            </td>
                                            <td className="px-4 py-3">{l.grade_level ? `Grade ${l.grade_level}` : "—"}</td>
                                            <td className="px-4 py-3">
                                                <div className={l.email ? "text-slate-900" : "text-slate-400"}>{l.email || "No email"}</div>
                                                <div className={l.phone ? "text-slate-900" : "text-slate-400"}>{l.phone || "No phone"}</div>
                                            </td>
                                            <td className="px-4 py-3">{fmtDate(l.first_message_at || l.created_at)}</td>
                                            <td className="px-4 py-3">{timeAgo(l.last_response_at)}</td>
                                            <td className="px-4 py-3">
                                                <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[seq.tone]}`}>
                                                    {seq.label}
                                                </span>
                                                {seq.total > 0 && (
                                                    <>
                                                        <div className="mt-2 h-1.5 w-32 overflow-hidden rounded bg-slate-200" aria-hidden="true">
                                                            <div className="h-full rounded" style={{ width: `${pct}%`, backgroundColor: PRIMARY }} />
                                                        </div>
                                                        <div className="mt-1 text-xs text-slate-600">
                                                            {seq.sent} of {seq.total} emails sent
                                                            {l.last_sent_at ? ` · Last: ${timeAgo(l.last_sent_at)} (${fmtDateTime(l.last_sent_at)})` : ""}
                                                        </div>
                                                        {(l.last_email_name || l.last_email_template) && (
                                                            <div className="mt-0.5 text-xs text-slate-500">
                                                                Last email: {l.last_email_name || l.last_email_template}
                                                            </div>
                                                        )}
                                                    </>
                                                )}
                                                {seq.key === "running" && l.next_step && (
                                                    <div className="mt-1 text-xs text-slate-600">
                                                        Next: {l.next_step} {timeUntil(l.next_run_at)}
                                                    </div>
                                                )}
                                                {l.emails_failed > 0 && (
                                                    <div className="mt-1 text-xs font-medium text-red-700">{l.emails_failed} failed to send</div>
                                                )}
                                                {l.messages_sent > 0 && (
                                                    <div className={`mt-1 text-xs ${repliedToEmail(l) ? "text-emerald-700" : "text-slate-500"}`}>
                                                        {repliedToEmail(l) ? "They replied" : "No reply yet"}
                                                    </div>
                                                )}

                                                {seq.key === "none" && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleStartEmails(l, false)}
                                                        disabled={busy !== null || !l.email}
                                                        title={l.email ? undefined : "This lead has no email address"}
                                                        className={`mt-2 block ${solidSmallButton}`}
                                                    >
                                                        {isBusy("start") ? "Starting…" : "Start emails"}
                                                    </button>
                                                )}
                                                {seq.key === "stopped" && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleStartEmails(l, true)}
                                                        disabled={busy !== null || !l.email}
                                                        className={`mt-2 block ${solidSmallButton}`}
                                                    >
                                                        {isBusy("start") ? "Resuming…" : "Resume emails"}
                                                    </button>
                                                )}
                                                {seq.key === "running" && (
                                                    <div className="mt-2 flex gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleSendNext(l)}
                                                            disabled={busy !== null || !l.email}
                                                            className={solidSmallButton}
                                                        >
                                                            {isBusy("sendnext") ? "Sending…" : "Send next email"}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleStopEmails(l)}
                                                            disabled={busy !== null}
                                                            className="rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                                                        >
                                                            {isBusy("stop") ? "Stopping…" : "Stop emails"}
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-4 py-3">
                                                {l.calendar_link_clicked_at
                                                    ? `Clicked ${l.calendar_link_click_count || 1}×, ${timeAgo(l.calendar_link_clicked_at)}`
                                                    : <span className="text-slate-400">Not clicked</span>}
                                            </td>
                                        </tr>
                                    );
                                })}
                                {loadState === "ready" && visibleActive.length === 0 && (
                                    <EmptyRow colSpan={8}>No leads match. Pick another box above or clear the search.</EmptyRow>
                                )}
                                {loadingFirst && <EmptyRow colSpan={8}>Loading leads…</EmptyRow>}
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            {view === "unqualified" && (
                <>
                    <p className="mt-6 text-sm text-slate-600">
                        Leads you marked unqualified. They are left out of the active counts and their waiting emails were
                        cancelled. Moving one back does not restart emails.
                    </p>

                    <SearchBar
                        query={query}
                        setQuery={setQuery}
                        showing={visibleUnqualified.length}
                        total={unqualifiedLeads.length}
                    />

                    <div className="mt-3 overflow-x-auto rounded-lg border bg-white" style={{ borderColor: BORDER }}>
                        <table className="w-full min-w-[760px] text-left text-sm">
                            <thead className="bg-slate-50 text-slate-600">
                                <tr>
                                    <Th>Lead</Th>
                                    <Th>Contact</Th>
                                    <Th>Grade</Th>
                                    <Th>Reason</Th>
                                    <Th>Marked</Th>
                                    <Th>Action</Th>
                                </tr>
                            </thead>
                            <tbody>
                                {visibleUnqualified.map((l) => (
                                    <tr key={l.id} className="border-t align-top" style={{ borderColor: BORDER }}>
                                        <td className="px-4 py-3">
                                            <div className="font-medium text-slate-900">{l.first_name || "Unnamed"}</div>
                                            <div className="text-xs text-slate-500">{l.source || "No source"}</div>
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className={l.email ? "text-slate-900" : "text-slate-400"}>{l.email || "No email"}</div>
                                            <div className={l.phone ? "text-slate-900" : "text-slate-400"}>{l.phone || "No phone"}</div>
                                        </td>
                                        <td className="px-4 py-3">{l.grade_level ? `Grade ${l.grade_level}` : "—"}</td>
                                        <td className="max-w-xs px-4 py-3">
                                            {l.unqualified_reason
                                                ? <span className="text-slate-900">{l.unqualified_reason}</span>
                                                : <span className="text-slate-400">No reason given</span>}
                                        </td>
                                        <td className="px-4 py-3">{fmtDate(l.unqualified_at)}</td>
                                        <td className="px-4 py-3">
                                            <button
                                                type="button"
                                                onClick={() => handleRequalify(l)}
                                                disabled={busy !== null}
                                                className={smallButton}
                                            >
                                                {busy === `${l.id}:requalify` ? "Moving…" : "Move back to active"}
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                                {loadState === "ready" && visibleUnqualified.length === 0 && (
                                    <EmptyRow colSpan={6}>
                                        {unqualifiedLeads.length === 0
                                            ? "No unqualified leads. Use “Mark unqualified” on a lead in the active list."
                                            : "No unqualified leads match the search."}
                                    </EmptyRow>
                                )}
                                {loadingFirst && <EmptyRow colSpan={6}>Loading leads…</EmptyRow>}
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            {unqualifyTarget && (
                <UnqualifyDialog
                    lead={unqualifyTarget}
                    saving={busy === `${unqualifyTarget.id}:unqualify`}
                    onCancel={() => setUnqualifyTarget(null)}
                    onConfirm={handleUnqualify}
                />
            )}
        </Shell>
    );
};

// ---------- small pieces ----------
const primaryButton =
    "rounded-md px-4 py-2 text-sm font-medium text-white bg-[#4441c4] hover:bg-[#3a37a8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4441c4]";
const outlineButton =
    "rounded-md border border-[#c7c4d6] bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4441c4]";
const smallButton =
    "rounded-md border border-[#c7c4d6] bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4441c4]";
const solidSmallButton =
    "rounded-md bg-[#4441c4] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#3a37a8] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4441c4]";

const Shell = ({ children }) => (
    <div className="mx-auto max-w-7xl px-4 py-8" style={{ fontFamily: "'Hanken Grotesk', system-ui, sans-serif" }}>
        {children}
    </div>
);

const Th = ({ children }) => <th className="px-4 py-2 font-medium">{children}</th>;

const EmptyRow = ({ colSpan, children }) => (
    <tr>
        <td colSpan={colSpan} className="px-4 py-10 text-center text-slate-600">
            {children}
        </td>
    </tr>
);

const ViewTab = ({ selected, onClick, children }) => (
    <button
        type="button"
        role="tab"
        aria-selected={selected}
        onClick={onClick}
        className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#4441c4] ${selected ? "border-[#4441c4] text-[#4441c4]" : "border-transparent text-slate-600 hover:text-slate-900"
            }`}
    >
        {children}
    </button>
);

const SearchBar = ({ query, setQuery, showing, total }) => (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, email or phone"
            aria-label="Search leads"
            className="w-full max-w-sm rounded-md border bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#4441c4]"
            style={{ borderColor: BORDER }}
        />
        <p className="text-sm text-slate-600">
            Showing {showing} of {total}
        </p>
    </div>
);

const Notice = ({ title, body, action }) => (
    <div className="mx-auto mt-16 max-w-md rounded-lg border bg-white p-6" style={{ borderColor: BORDER }}>
        <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
        <p className="mt-2 text-sm text-slate-600">{body}</p>
        {action && <div className="mt-4">{action}</div>}
    </div>
);

// Optional reason; leaving it empty is fine.
const UnqualifyDialog = ({ lead, saving, onCancel, onConfirm }) => {
    const [reason, setReason] = useState("");

    useEffect(() => {
        const onKey = (e) => e.key === "Escape" && !saving && onCancel();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onCancel, saving]);

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="unqualify-title"
        >
            <div className="w-full max-w-md rounded-lg border bg-white p-5" style={{ borderColor: BORDER }}>
                <h2 id="unqualify-title" className="text-lg font-semibold text-slate-900">
                    Mark {lead.first_name || lead.email || "this lead"} unqualified?
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                    The lead moves to the Unqualified tab and any emails still waiting to run are cancelled.
                </p>
                <label htmlFor="unqualify-reason" className="mt-4 block text-sm font-medium text-slate-900">
                    Reason (optional)
                </label>
                <textarea
                    id="unqualify-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={3}
                    maxLength={500}
                    autoFocus
                    placeholder="For example: grade 12, outside our area, not a parent"
                    className="mt-1 w-full rounded-md border bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[#4441c4]"
                    style={{ borderColor: BORDER }}
                />
                <div className="mt-4 flex justify-end gap-2">
                    <button type="button" onClick={onCancel} disabled={saving} className={outlineButton}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={() => onConfirm(reason.trim())}
                        disabled={saving}
                        className={`${primaryButton} disabled:opacity-60`}
                    >
                        {saving ? "Saving…" : "Mark unqualified"}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default TrackLeads;