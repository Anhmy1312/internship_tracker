const rateLimit = require("express-rate-limit");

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

module.exports = { createAuthLimiters };