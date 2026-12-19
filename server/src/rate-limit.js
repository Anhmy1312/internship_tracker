const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = require("express-rate-limit");

const DEFAULT_AUTH_LIMITS = {
    login: {
        windowMs: 15 * 60 * 1000,
        limit: 10,
    },

    register: {
        windowMs: 60 * 60 * 1000,
        limit: 5,
    },
};

const DEFAULT_AI_LIMITS = {
    windowMs: 15 * 60 * 1000,
    limit: 20,
};

function createLimiter({
    windowMs,
    limit,
    message,
    skipSuccessfulRequests = false,
}) {
    return rateLimit({
        windowMs,
        limit,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        skipSuccessfulRequests,
        message: { error: message },
    });
}

function createAuthLimiters(overrides = {}) {
    const login = { ...DEFAULT_AUTH_LIMITS.login, ...overrides.login };
    const register = { ...DEFAULT_AUTH_LIMITS.register, ...overrides.register };

    return {
        login: createLimiter({
            ...login,
            message: "Too many login attempts. Try again later.",
            skipSuccessfulRequests: true,
        }),
        register: createLimiter({
            ...register,
            message: "Too many registration attempts. Try again later.",
        }),
    };
}

function createAiLimiter(overrides = {}) {
    const config = { ...DEFAULT_AI_LIMITS, ...overrides };

    return createLimiter({
        ...config,
        message: "Too many AI requests. Try again later.",
        keyGenerator: (req) =>
            req.user ? `user:${req.user.id}` : ipKeyGenerator(req.ip),
    });
}

module.exports = { createAuthLimiters, createAiLimiter };