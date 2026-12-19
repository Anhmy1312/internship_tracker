const DEFAULT_TIMEOUT_MS = 15_000;

class AiError extends Error {
    constructor(code, message, options = {}) {
        super(message, options);
        this.name = "AiError";
        this.code = code;
    }
}

function getConfig() {
    return {
        enabled: process.env.AI_ENABLED === "true",
        apiKey: process.env.AI_API_KEY || "",
        baseUrl: (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
        model: process.env.AI_MODEL || "gpt-4o-mini",
        jsonMode: process.env.AI_JSON_MODE || "json_object",
    };
}

async function chatJSON({ system, user, timeoutMs = DEFAULT_TIMEOUT_MS }) {
    const config = getConfig();

    if (!config.enabled) {
        throw new AiError("AI_DISABLED", "AI is not enabled");
    }

    if (!config.apiKey) {
        throw new AiError("AI_NOT_CONFIGURED", "AI API key is missing");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const response = await fetch(`${config.baseUrl}/chat/completions`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${config.apiKey}`,

            },
            body: JSON.stringify({
                model: config.model,
                temperature: 0,
                ...(config.jsonMode === "none"
                    ? {}
                    : { response_format: { type: config.jsonMode } }),
                messages: [
                    { role: "system", content: system },
                    { role: "user", content: user },
                ],
            }),
            signal: controller.signal,
        });

        if (!response.ok) {
            const details = await response.text().catch(() => "");
            throw new AiError(
                "AI_PROVIDER_ERROR",
                `Provider returned ${response.status}: ${details.slice(0, 200)}`,
            );
        }

        const data = await response.json();
        const content = data?.choices?.[0]?.message?.content;

        if (typeof content !== "string" || content.trim() === "") {
            throw new AiError("AI_PROVIDER_ERROR", "Provider returned empty content");
        }

        return content;
    } catch (error) {
        if (error.name === "AbortError") {
            throw new AiError("AI_TIMEOUT", "AI provider timed out");
        }
        if (error instanceof AiError) throw error;
        throw new AiError("AI_PROVIDER_ERROR", "Could not reach AI provider", {
            cause: error,
        });
    } finally {
        clearTimeout(timer);
    }
}

module.exports = { AiError, chatJSON, getConfig };