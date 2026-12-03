import { ApplicationForm } from "./components/ApplicationForm";
import { ApplicationList } from "./components/ApplicationList";
import { Filters } from "./components/Filters";
import { Pagination } from "./components/Pagination";
import { useEffect, useState } from "react";
import {
    createApplication,
    deleteApplication,
    getApplications,
    updateApplication,
} from "./api/applications";
import type {
    Application,
    ApplicationStatus,
    NewApplication,
    SortOption,
    StatusFilter,
} from "./types";

import { LoginPage } from "./components/LoginPage";
import { getMe } from "./api/auth";
import { ApiError } from "./api/client";
import { clearToken, getToken } from "./auth/token";
import type { User } from "./types";

const PAGE_SIZE = 5;

function App() {
    const [user, setUser] = useState<User | null>(null);
    const [checkingAuth, setCheckingAuth] = useState<boolean>(() => Boolean(getToken()));
    const [applications, setApplications] = useState<Application[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
    const [sortBy, setSortBy] = useState<SortOption>("deadline");
    const [page, setPage] = useState(1);
    const [search, setSearch] = useState("");


    useEffect(() => {
        if (!getToken()) {
            return;
        }

        getMe()
            .then(setUser)
            .catch(() => clearToken())
            .finally(() => setCheckingAuth(false));
    }, []);

    useEffect(() => {
        if (!user) return;

        let cancelled = false;

        async function load() {
            try {
                const data = await getApplications();
                if (!cancelled) {
                    setApplications(data);
                    setError(null);
                }
            } catch (err) {
                if (cancelled) return;

                if (err instanceof ApiError && err.status === 401) {
                    clearToken();
                    setUser(null);
                    setApplications([]);
                    return;
                }

                setError("Could not load applications.");
            } finally {
                if (!cancelled) setLoading(false);
            }
        }

        load();

        return () => {
            cancelled = true;
        };
    }, [user]);

    function handleLogout() {
        clearToken();
        setUser(null);
        setApplications([]);
    }

    function handleStatusFilter(next: StatusFilter) {
        setStatusFilter(next);
        setPage(1);
    }

    function handleSortChange(next: SortOption) {
        setSortBy(next);
        setPage(1);
    }

    function handleSearchChange(next: string) {
        setSearch(next);
        setPage(1);
    }

    function handleClearFilter() {
        setSearch("");
        setStatusFilter("all");
        setSortBy("deadline");
        setPage(1);
    }

    const query = search.trim().toLowerCase();

    const visible = applications
        .filter(
            (application) =>
                statusFilter === "all" || application.status === statusFilter,
        )
        .filter(
            (application) => {
                if (!query) return true;

                return [
                    application.company,
                    application.role,
                    application.location,
                    application.notes,
                ].some((value) => value.toLowerCase().includes(query));
            }
        )
        .sort((a, b) => {
            if (sortBy === "company") return a.company.localeCompare(b.company);
            return a.deadline.localeCompare(b.deadline);
        });

    const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const start = (page - 1) * PAGE_SIZE; // The next page location displays the pages.
    const pageItems = visible.slice(start, start + PAGE_SIZE); // Retrieve data for the current page

    useEffect(() => {
        if (page > totalPages) {
            setPage(totalPages);
        }
    }, [page, totalPages]);

    if (checkingAuth) {
        return <p className="loading">Checking session...</p>;
    }

    if (!user) {
        return <LoginPage onAuthenticated={setUser} />;
    }

    async function handleCreate(application: NewApplication): Promise<boolean> {
        setError(null);

        try {
            const created = await createApplication(application);
            setApplications((previous) => [...previous, created]);
            return true;
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                handleLogout();
                return false;
            }
            setError("Could not create application.");
            return false;
        }
    }
    async function handleStatusChange(id: string, status: ApplicationStatus): Promise<boolean> {
        setError(null);

        try {
            const updated = await updateApplication(id, { status });
            setApplications((previous) =>
                previous.map((application) =>
                    application.id === id ? updated : application,
                ),
            );
            return true;
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                handleLogout();
                return false;
            }
            setError("Could not update status.");
            return false;
        }
    }


    async function handleDelete(application: Application): Promise<boolean> {
        setError(null);

        try {
            await deleteApplication(application.id);
            setApplications((previous) =>
                previous.filter((item) => item.id !== application.id),
            );
            setPage((current) => {
                const nextTotalPages = Math.max(1, Math.ceil((visible.length - 1) / PAGE_SIZE),);
                return Math.min(current, nextTotalPages);
            });
            return true;
        } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
                handleLogout();
                return false;
            }
            setError("Could not delete application.");
            return false;
        }
    }


    return (
        <>
            <header className="header">
                <h1>Internship Tracker</h1>
                <p>Keep every application, deadline, and next step in one place.</p>
                <div className="user-bar">
                    <span>Signed in as <strong>{user.name}</strong></span>
                    <button type="button" onClick={handleLogout}>Sign out</button>
                </div>
            </header>

            <main className="container">
                <ApplicationForm onCreate={handleCreate} />

                <section className="card">
                    <Filters
                        status={statusFilter}
                        sortBy={sortBy}
                        search={search}
                        onStatusChange={handleStatusFilter}
                        onSortChange={handleSortChange}
                        onSearchChange={handleSearchChange}
                        onClear={handleClearFilter}
                    />


                    {error && <p className="error" role="alert">{error}</p>}
                    {loading && (
                        <p className="loading" role="status">
                            Loading applications...
                        </p>
                    )}

                    {!loading && !error && visible.length === 0 && (
                        <div className="empty">

                            <p>
                                {applications.length === 0
                                    ? "No applications yet. Add your first one."
                                    : "No applications match your search or filters."}
                            </p>

                            {applications.length > 0 && (
                                <button
                                    type="button"
                                    className="clear-all"
                                    onClick={handleClearFilter}
                                >
                                    Clear search and filters
                                </button>
                            )}
                        </div>

                    )}

                    {!loading && (
                        <ApplicationList
                            applications={pageItems}
                            onStatusChange={handleStatusChange}
                            onDelete={handleDelete}
                        />
                    )}

                    {!loading && !error && visible.length > 0 && (
                        <Pagination
                            page={currentPage}
                            totalPages={totalPages}
                            totalItems={visible.length}
                            pageSize={PAGE_SIZE}
                            onPageChange={setPage}
                        />
                    )}
                </section>
            </main>
        </>
    );
}

export default App;