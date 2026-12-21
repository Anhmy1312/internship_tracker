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

async function callProvider(payload, timeoutMs = DEFAULT_TIMEOUT_MS) {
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
                ...payload,
            }),
            signal: controller.signal,
        });

        if (!response.ok) {
            const details = await response.text().catch(() => "");
            throw new AiError("AI_PROVIDER_ERROR",
                `Provider returned ${response.status}: ${details.slice(0, 200)}`,
            );
        }

        const data = await response.json();
        const message = data?.choices?.[0]?.message;

        if (!message || typeof message !== "object") {
            throw new AiError("AI_PROVIDER_ERROR", "Provider returned no message");
        }

        return { message, usage: data?.usage ?? null };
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

async function chatJSON({ system, user, timeoutMs = DEFAULT_TIMEOUT_MS }) {
    const config = getConfig();

    const { message } = await callProvider(
        {
            ...(config.jsonMode === "none"
                ? {}
                : { response_format: { type: config.jsonMode } }),
            messages: [
                { role: "system", content: system },
                { role: "user", content: user },
            ],
        },
        timeoutMs,
    );


    const content = message.content;

    if (typeof content !== "string" || content.trim() === "") {
        throw new AiError("AI_PROVIDER_ERROR", "Provider returned empty content");
    }

    return content;
}

async function chatWithTools({
    messages,
    tools,
    toolChoice = "auto",
    timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
    return callProvider(
        {
            messages,
            ...(Array.isArray(tools) && tools.length > 0
                ? { tools, tool_choice: toolChoice }
                : {}
            ),
        },
        timeoutMs,
    );
}

module.exports = { AiError, chatJSON, chatWithTools, getConfig };