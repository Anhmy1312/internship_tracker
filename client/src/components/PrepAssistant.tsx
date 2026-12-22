import { useState } from "react";
import type { FormEvent } from "react";
import { askAssistant } from "../api/ai";
import { ApiError } from "../api/client";
import type { AssistantResponse } from "../types";

const SUGGESTIONS = [
    "What do I need to submit this week?",
    "Which applications are still in wishlist?",
    "Do I have any interviews coming up?",
];

export function PrepAssistant() {
    const [question, setQuestion] = useState("");
    const [asking, setAsking] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<AssistantResponse | null>(null);
    const [askedQuestion, setAskedQuestion] = useState("");

    async function ask(text: string) {
        const message = text.trim();
        if (message.length < 2 || asking) return;

        setAsking(true);
        setError(null);
        setAskedQuestion(message);

        try {
            const data = await askAssistant(message);
            setResult(data);
        } catch (err) {
            setResult(null);
            setError(
                err instanceof ApiError ? err.message : "Could not ask the assistant.",
            );
        } finally {
            setAsking(false);
        }
    }

    function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        ask(question);
    }

    function handleSuggestion(text: string) {
        setQuestion(text);
        ask(text);
    }

    return (
        <section className="card">
            <h2>Prep Assistant</h2>
            <p className="assistant-hint">
                Ask about your own applications. It only reads your tracker data.
            </p>

            <form className="assistant-form" onSubmit={handleSubmit}>
                <input
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    placeholder="e.g What do I need to submit this week?"
                    aria-label="Question for Prep Assistant"
                    maxLength={1000}
                />
                <button type="submit" disabled={asking || question.trim().length < 2}>
                    {asking ? "Thinking..." : "Ask"}
                </button>
            </form>

            <div className="assistant-suggestions">
                {SUGGESTIONS.map((suggestion) => (
                    <button
                        key={suggestion}
                        type="button"
                        className="assistant-chip"
                        onClick={() => handleSuggestion(suggestion)}
                        disabled={asking}
                    >
                        {suggestion}
                    </button>
                ))}
            </div>

            {error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}

            {result && (
                <div className="assistant-answer" aria-live="polite">
                    <p className="assistant-question">{askedQuestion}</p>
                    <p className="assistant-text">{result.answer}</p>
                    {result.tools.length > 0 && (
                        <p className="assistant-meta">
                            Read from your tracker:{" "}
                            {Array.from(new Set(result.tools.map((tool) => tool.name))).join(", ")}
                        </p>
                    )}
                </div>
            )}
        </section>
    );
}