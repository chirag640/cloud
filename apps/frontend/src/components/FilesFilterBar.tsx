import type { ReactElement } from "react";
import { Grid3X3, List, Search } from "lucide-react";

export type LayoutMode = "list" | "grid";
export type SearchScope = "current" | "all";
export type FileCategory =
  "all" | "images" | "videos" | "documents" | "audio" | "archives";

export function FilesFilterBar({
  query,
  searchScope,
  sortBy,
  layout,
  category = "all",
  galleryOnly = false,
  onQueryChange,
  onSearchScopeChange,
  onSortByChange,
  onLayoutChange,
  onCategoryChange,
}: {
  query: string;
  searchScope: SearchScope;
  sortBy: string;
  layout: LayoutMode;
  category?: FileCategory;
  galleryOnly?: boolean;
  onQueryChange: (query: string) => void;
  onSearchScopeChange: (scope: SearchScope) => void;
  onSortByChange: (sortBy: string) => void;
  onLayoutChange: (layout: LayoutMode) => void;
  onCategoryChange?: (category: FileCategory) => void;
}): ReactElement {
  const categories: Array<{ id: FileCategory; label: string }> = [
    { id: "all", label: "All" },
    { id: "images", label: "Images" },
    { id: "videos", label: "Videos" },
    { id: "documents", label: "Documents" },
    { id: "audio", label: "Audio" },
    { id: "archives", label: "Archives" },
  ];

  if (galleryOnly) {
    const galleryCategories: Array<{ id: FileCategory; label: string }> = [
      { id: "all", label: "All Media" },
      { id: "images", label: "Photos" },
      { id: "videos", label: "Videos" },
    ];

    return (
      <div className="filter-row gallery-filter-row">
        {onCategoryChange ? (
          <div className="category-pills" role="group">
            {galleryCategories.map((cat) => (
              <button
                key={cat.id}
                className={`pill-button ${category === cat.id ? "active" : ""}`}
                onClick={() => onCategoryChange(cat.id)}
                type="button"
              >
                {cat.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="filter-row">
      <label className="search-box">
        <Search size={18} />
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search files..."
        />
      </label>

      {onCategoryChange ? (
        <div className="category-pills" role="group">
          {categories.map((cat) => (
            <button
              key={cat.id}
              className={`pill-button ${category === cat.id ? "active" : ""}`}
              onClick={() => onCategoryChange(cat.id)}
              type="button"
            >
              {cat.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="segmented search-scope" role="group">
        <button
          className={searchScope === "current" ? "active" : ""}
          onClick={() => onSearchScopeChange("current")}
          type="button"
        >
          Here
        </button>
        <button
          className={searchScope === "all" ? "active" : ""}
          onClick={() => onSearchScopeChange("all")}
          type="button"
        >
          All
        </button>
      </div>
      <select
        value={sortBy}
        onChange={(event) => onSortByChange(event.target.value)}
      >
        <option value="name">Sort by Name</option>
        <option value="size">Sort by Size</option>
        <option value="type">Sort by Type</option>
        <option value="date">Sort by Date</option>
      </select>
      <button
        className="icon-button"
        onClick={() => onLayoutChange(layout === "list" ? "grid" : "list")}
        title={
          layout === "list" ? "Switch to Grid View" : "Switch to List View"
        }
      >
        {layout === "list" ? <Grid3X3 size={18} /> : <List size={18} />}
      </button>
    </div>
  );
}
