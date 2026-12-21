const { z } = require("zod");

const APPLICATION_STATUSES = ["wishlist", "applied", "interview", "offer", "rejected"];

const applicationSchema = z.object({
    company: z.string().min(1).max(200),
    role: z.string().min(1).max(200),
    jdUrl: z.url().or(z.literal("")).default(""),
    location: z.string().max(200).default(""),
    remote: z.boolean().default(false),
    deadline: z.iso.date().or(z.literal("")).default(""),
    status: z.enum(APPLICATION_STATUSES).default("wishlist"),
    notes: z.string().max(2000).default(""),
});

const applicationPatchSchema = z.object({
    company: z.string().min(1).max(200).optional(),
    role: z.string().min(1).max(200).optional(),
    jdUrl: z.url().or(z.literal("")).optional(),
    location: z.string().max(200).optional(),
    remote: z.boolean().optional(),
    deadline: z.iso.date().or(z.literal("")).optional(),
    status: z.enum(APPLICATION_STATUSES).optional(),
    notes: z.string().max(2000).optional(),
});

const applicationQuerySchema = z.object({
    search: z.string().trim().max(100).default(""),
    status: z.enum(["all", ...APPLICATION_STATUSES]).default("all"),
    sort: z.enum(["deadline", "company", "created"]).default("deadline"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

const extractRequestSchema = z.object({
    text: z.string().trim().min(50).max(8000),
});

const assistantRequestSchema = z.object({
    message: z.string().trim().min(2).max(1000),
});

const registerSchema = z.object({
    email: z.email(),
    password: z.string().min(8).max(72),
    name: z.string().trim().min(1).max(100),
});

const loginSchema = z.object({
    email: z.email(),
    password: z.string().min(1).max(72),
});

function parseId(value) {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
    const n = Number(value);
    return Number.isSafeInteger(n) ? n : null;
}

module.exports = {
    APPLICATION_STATUSES,
    applicationSchema,
    applicationPatchSchema,
    applicationQuerySchema,
    extractRequestSchema,
    assistantRequestSchema,
    registerSchema,
    loginSchema,
    parseId
};