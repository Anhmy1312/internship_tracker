import { STATUS_LABELS } from "../constants";
import { STATUSES } from "../types";
import type { SortOption, StatusFilter } from "../types";

interface FiltersProps {
    status: StatusFilter;
    sortBy: SortOption;
    search: string;
    onStatusChange: (status: StatusFilter) => void;
    onSortChange: (sort: SortOption) => void;
    onSearchChange: (search: string) => void;
    onClear: () => void;
}

export function Filters({
    status,
    sortBy,
    search,
    onStatusChange,
    onSortChange,
    onSearchChange,
    onClear,
}: FiltersProps) {
    const hasFilters =
        search.trim() !== "" || status !== "all" || sortBy !== "deadline";

    return (
        <div className="toolbar">
            <h2>Applications</h2>

            <div className="filters">
                <div className="field search-field">
                    <label htmlFor="application-search">Search</label>

                    <div className="search-input">
                        <input
                            id="application-search"
                            type="search"
                            value={search}
                            onChange={(event) => onSearchChange(event.target.value)}
                            placeholder="Company, role, location..."
                        />

                        {search && (
                            <button
                                type="button"
                                className="clear-search"
                                onClick={() => onSearchChange("")}
                                aria-label="Clear search"
                            >
                                ×
                            </button>
                        )}
                    </div>
                </div>

                <label>
                    Filter
                    <select
                        value={status}
                        onChange={(event) =>
                            onStatusChange(event.target.value as StatusFilter)
                        }
                    >
                        <option value="all">All</option>
                        {STATUSES.map((item) => (
                            <option key={item} value={item}>
                                {STATUS_LABELS[item]}
                            </option>
                        ))}
                    </select>
                </label>

                <label>
                    Sort by
                    <select
                        value={sortBy}
                        onChange={(event) =>
                            onSortChange(event.target.value as SortOption)
                        }
                    >
                        <option value="deadline">Deadline</option>
                        <option value="company">Company</option>
                    </select>
                </label>

                {hasFilters && (
                    <button
                        type="button"
                        className="clear-all"
                        onClick={onClear}
                    >
                        Clear all
                    </button>
                )}
            </div>
        </div>
    );
}
