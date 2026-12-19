import { useState } from "react";
import type { FormEvent } from "react";
import { STATUS_LABELS } from "../constants";
import { STATUSES } from "../types";
import type { ApplicationStatus, NewApplication } from "../types";
import { extractFromJd } from "../api/ai";
import { ApiError } from "../api/client";


const EMPTY_FORM: NewApplication = {
    company: "",
    role: "",
    jdUrl: "",
    location: "",
    remote: false,
    deadline: "",
    status: "applied",
    notes: "",
};

interface ApplicationFormProps {
    onCreate: (application: NewApplication) => Promise<boolean>;
}

export function ApplicationForm({ onCreate }: ApplicationFormProps) {
    const [form, setForm] = useState<NewApplication>(EMPTY_FORM);
    const [submitting, setSubmitting] = useState(false);
    const [jdText, setJdText] = useState("");
    const [extracting, setExtracting] = useState(false);
    const [extractError, setExtractError] = useState<string | null>(null);

    function updateField<K extends keyof NewApplication>(
        key: K,
        value: NewApplication[K],
    ) {
        setForm((previous) => ({ ...previous, [key]: value }));
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (submitting) return;

        setSubmitting(true);
        try {
            const created = await onCreate({
                ...form,
                company: form.company.trim(),
                role: form.role.trim(),
                jdUrl: form.jdUrl.trim(),
                location: form.location.trim(),
                notes: form.notes.trim(),
            });

            if (created) setForm(EMPTY_FORM);
        } finally {
            setSubmitting(false);
        }
    }

    async function handleExtract() {
        const text = jdText.trim();
        if (text.length < 50 || extracting) {
            return;
        }

        setExtracting(true);
        setExtractError(null);

        try {
            const data = await extractFromJd(text);

            setForm((previous) => ({
                ...previous,
                company: data.company || previous.company,
                role: data.role || previous.role,
                location: data.location || previous.location,
                deadline: data.deadline || previous.deadline,
                notes: data.skills.length
                    ? `${previous.notes ? `${previous.notes}\n` : ""}Skills: ${data.skills.join(", ")}`
                    : previous.notes,
            }));
        } catch (error) {
            setExtractError(
                error instanceof ApiError ? error.message : "Could not extract from JD.",
            );
        } finally {
            setExtracting(false);
        }
    }

    return (
        <section className="card">
            <h2>Add Application</h2>

            <div className="ai-extract">
                <label className="notes-label">
                    Paste JD text
                    <textarea
                        rows={3}
                        placeholder="Paste the job description here, then extract."
                        value={jdText}
                        onChange={(event) => setJdText(event.target.value)}
                    />
                </label>

                <button
                    type="button"
                    onClick={handleExtract}
                    disabled={extracting || jdText.trim().length < 50}
                >
                    {extracting ? "Extracting..." : "Extract from JD"}
                </button>

                {extractError && (
                    <p className="error" role="alert">
                        {extractError}
                    </p>
                )}
            </div>

            <form id="application-form" onSubmit={handleSubmit}>
                <div className="grid">
                    <label>
                        Company
                        <input
                            value={form.company}
                            onChange={(event) => updateField("company", event.target.value)}
                            required
                        />
                    </label>

                    <label>
                        Role
                        <input
                            value={form.role}
                            onChange={(event) => updateField("role", event.target.value)}
                            required
                        />
                    </label>

                    <label>
                        JD link
                        <input
                            type="url"
                            placeholder="https://..."
                            value={form.jdUrl}
                            onChange={(event) => updateField("jdUrl", event.target.value)}
                        />
                    </label>

                    <label>
                        Location
                        <input
                            placeholder="Singapore / Remote"
                            value={form.location}
                            onChange={(event) => updateField("location", event.target.value)}
                        />
                    </label>

                    <label>
                        Deadline
                        <input
                            type="date"
                            value={form.deadline}
                            onChange={(event) => updateField("deadline", event.target.value)}
                            required
                        />
                    </label>

                    <label>
                        Status
                        <select
                            value={form.status}
                            onChange={(event) => updateField("status", event.target.value as ApplicationStatus)}
                        >
                            {STATUSES.map((status) => (
                                <option key={status} value={status}>
                                    {STATUS_LABELS[status]}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <label className="notes-label">
                    Notes
                    <textarea
                        rows={2}
                        placeholder="Referral, next step, contact..."
                        value={form.notes}
                        onChange={(event) => updateField("notes", event.target.value)}
                    />
                </label>

                <label className="checkbox">
                    <input
                        type="checkbox"
                        checked={form.remote}
                        onChange={(event) => updateField("remote", event.target.checked)}
                    />
                    Remote
                </label>

                <button type="submit" disabled={submitting}>
                    {submitting ? "Saving..." : "Add Application"}
                </button>
            </form>
        </section>
    );
}