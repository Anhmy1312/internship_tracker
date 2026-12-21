const { z } = require("zod");
const { APPLICATION_STATUSES } = require("../validation");

const DEFAULT_MAX_ROWS = 20;
const LIST_COLUMNS = `id, company, role, location, remote, deadline::text AS deadline, status`;
const DETAIL_COLUMNS = `id, company, role, jd_url, location, remote, deadline::text AS deadline, status, notes`;

const positiveIntId = z.preprocess(
    (value) =>
        typeof value === "string" && /^[1-9]\d{0,15}$/.test(value)
            ? Number(value)
            : value,
    z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
);

const listArgsSchema = z.strictObject({
    status: z.enum(APPLICATION_STATUSES).optional(),
    deadline_before: z.iso.date().optional(),
});

const getArgsSchema = z.strictObject({
    id: positiveIntId,
});

const TOOL_DEFINITIONS = [
    {
        type: "function",
        function: {
            name: "list_applications",
            description:
                "List the current user's internship applications, sorted by nearest deadline first. " +
                "Returns at most 20 applications. Use deadline_before for questions like 'due this week'.",
            parameters: {
                type: "object",
                properties: {
                    status: {
                        type: "string",
                        enum: APPLICATION_STATUSES,
                        description: "Optional status filter.",
                    },
                    deadline_before: {
                        type: "string",
                        description: "Optional YYYY-MM-DD. Only include applications with a deadline on or before this date.",
                    },
                },
                additionalProperties: false,
            },
        },
    },
    {
        type: "function",
        function: {
            name: "get_application",
            description:
                "Get one of the current user's internship applications by id, including notes and JD link.",
            parameters: {
                type: "object",
                properties: {
                    id: {
                        type: "integer",
                        minimum: 1,
                        description: "Application id returned by list_applications.",
                    },
                },
                required: ["id"],
                additionalProperties: false,
            },
        },
    },
];

function toListItem(row) {
    return {
        id: row.id,
        company: row.company,
        role: row.role,
        location: row.location,
        remote: row.remote,
        deadline: row.deadline ?? "",
        status: row.status,
    };
}

function toDetail(row) {
    return {
        ...toListItem(row),
        jdUrl: row.jd_url,
        notes: row.notes,
    };
}

function invalidArgs(error) {
    return {
        error: "invalid_arguments",
        details: error.issues.map((issues) => ({
            path: issues.path.join("."),
            message: issues.message,
        })),
    };
}

function createToolRunner({ query, userId, maxRows = DEFAULT_MAX_ROWS }) {
    if (!Number.isSafeInteger(userId) || userId < 1) {
        throw new Error("createToolRunner requires a valid userId");
    }

    async function listApplications(args) {
        const parsed = listArgsSchema.safeParse(args ?? {});

        if (!parsed.success) {
            return invalidArgs(parsed.error);
        }

        const { status, deadline_before } = parsed.data;
        const conditions = ["user_id = $1"];
        const values = [userId];

        if (status) {
            values.push(status);
            conditions.push(`status = $${values.length}`);
        }

        if (deadline_before) {
            values.push(deadline_before);
            conditions.push(`deadline IS NOT NULL AND deadline <=$${values.length}`);
        }

        values.push(maxRows);

        const { rows } = await query(
            `SELECT ${LIST_COLUMNS}
            FROM applications
            WHERE ${conditions.join(" AND ")}
            ORDER BY deadline ASC NULLS LAST, id DESC
            LIMIT $${values.length}`,
            values,
        );

        return {
            count: rows.length,
            truncated: rows.length === maxRows,
            items: rows.map(toListItem),
        };
    }

    async function getApplication(args) {
        const parsed = getArgsSchema.safeParse(args ?? {});

        if (!parsed.success) {
            return invalidArgs(parsed.error);
        }

        const { rows } = await query(
            `SELECT ${DETAIL_COLUMNS}
            FROM applications
            WHERE id = $1 AND user_id = $2`,
            [parsed.data.id, userId],
        );

        if (rows.length === 0) {
            return { found: false };
        }

        return { found: true, application: toDetail(rows[0]) };
    }

    async function execute(name, args) {
        try {
            if (name === "list_applications") {
                return await listApplications(args);
            }

            if (name === "get_application") {
                return await getApplication(args);
            }

            return { error: "unknown_tool" };
        } catch (error) {
            console.error(
                JSON.stringify({
                    event: "ai.tool.error",
                    tool: String(name).slice(0, 50),
                    message: String(error?.message || error).slice(0, 200),
                }),
            );
            return { error: "tool_failed" };
        }
    }
    return { execute };
}

module.exports = {
    TOOL_DEFINITIONS,
    createToolRunner,
    listArgsSchema,
    getArgsSchema,
    DEFAULT_MAX_ROWS,
};