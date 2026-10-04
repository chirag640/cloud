import { useState, useEffect, useRef } from "react";
import type { ReactElement } from "react";
import {
  Folder,
  HardDrive,
  Image,
  LayoutDashboard,
  Moon,
  Plus,
  Recycle,
  Search,
  Settings,
  Smartphone,
  Sun,
  Upload,
  X,
  Zap,
} from "lucide-react";
import type { Theme } from "../appTypes";
import type { FileItem, FolderItem } from "../api";

export interface CommandItem {
  id: string;
  title: string;
  subtitle?: string;
  category: "Navigation" | "Actions" | "Files" | "Folders";
  icon: ReactElement;
  onSelect: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  onNavigateTab,
  onTriggerUpload,
  onCreateFolder,
  theme,
  setTheme,
  files = [],
  folders = [],
  onSelectFile,
  onSelectFolder,
}: {
  isOpen: boolean;
  onClose: () => void;
  onNavigateTab: (tab: "dashboard" | "files" | "gallery" | "mobile" | "insights" | "recycle" | "settings") => void;
  onTriggerUpload?: () => void;
  onCreateFolder?: () => void;
  theme: Theme;
  setTheme: (theme: Theme) => void;
  files?: FileItem[];
  folders?: FolderItem[];
  onSelectFile?: (file: FileItem) => void;
  onSelectFolder?: (folder: FolderItem) => void;
}): ReactElement | null {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isOpen) onClose();
        else onClose(); // parent handles toggle
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Build items
  const baseItems: CommandItem[] = [
    {
      id: "nav-files",
      title: "Go to Files Browser",
      subtitle: "Browse folders, search, and manage files",
      category: "Navigation",
      icon: <Folder size={18} />,
      onSelect: () => {
        onNavigateTab("files");
        onClose();
      },
    },
    {
      id: "nav-gallery",
      title: "Go to Media Gallery",
      subtitle: "View photos, videos, and visual media",
      category: "Navigation",
      icon: <Image size={18} />,
      onSelect: () => {
        onNavigateTab("gallery");
        onClose();
      },
    },
    {
      id: "nav-mobile",
      title: "Go to iPhone & Mobile Sync",
      subtitle: "1-Tap Camera Roll backup & PWA pairing",
      category: "Navigation",
      icon: <Smartphone size={18} />,
      onSelect: () => {
        onNavigateTab("mobile");
        onClose();
      },
    },
    {
      id: "nav-iphone-backups",
      title: "Go to iPhone Backups",
      subtitle: "Browse only backed up iPhone photos and 4K videos",
      category: "Navigation",
      icon: <Smartphone size={18} />,
      onSelect: () => {
        onNavigateTab("mobile");
        onClose();
      },
    },
    {
      id: "nav-insights",
      title: "Go to Storage Insights & Cleaner",
      subtitle: "Space breakdown, duplicate cleaner & largest files",
      category: "Navigation",
      icon: <Zap size={18} />,
      onSelect: () => {
        onNavigateTab("insights");
        onClose();
      },
    },
    {
      id: "nav-dashboard",
      title: "Go to System Dashboard",
      subtitle: "Storage health, network stats, and activity",
      category: "Navigation",
      icon: <LayoutDashboard size={18} />,
      onSelect: () => {
        onNavigateTab("dashboard");
        onClose();
      },
    },
    {
      id: "nav-recycle",
      title: "Go to Recycle Bin",
      subtitle: "Restore or permanently delete files",
      category: "Navigation",
      icon: <Recycle size={18} />,
      onSelect: () => {
        onNavigateTab("recycle");
        onClose();
      },
    },
    {
      id: "nav-settings",
      title: "Go to Settings",
      subtitle: "Security, sessions, and recovery codes",
      category: "Navigation",
      icon: <Settings size={18} />,
      onSelect: () => {
        onNavigateTab("settings");
        onClose();
      },
    },
    {
      id: "act-upload",
      title: "Upload Files",
      subtitle: "Select files to upload into current folder",
      category: "Actions",
      icon: <Upload size={18} />,
      onSelect: () => {
        onClose();
        if (onTriggerUpload) onTriggerUpload();
      },
    },
    {
      id: "act-new-folder",
      title: "Create New Folder",
      subtitle: "Add a new directory in current location",
      category: "Actions",
      icon: <Plus size={18} />,
      onSelect: () => {
        onClose();
        if (onCreateFolder) onCreateFolder();
      },
    },
    {
      id: "act-theme",
      title: `Toggle Theme (Currently ${theme})`,
      subtitle: "Switch between Dark and Light mode",
      category: "Actions",
      icon: theme === "dark" ? <Sun size={18} /> : <Moon size={18} />,
      onSelect: () => {
        setTheme(theme === "dark" ? "light" : "dark");
        onClose();
      },
    },
  ];

  // Dynamic file/folder results matching query
  const matchingFolders: CommandItem[] = folders
    .filter((f) => f.name.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 5)
    .map((folder) => ({
      id: `folder-${folder.id}`,
      title: folder.name,
      subtitle: `Folder in ${folder.logicalPath}`,
      category: "Folders" as const,
      icon: <Folder size={18} color="var(--accent)" />,
      onSelect: () => {
        if (onSelectFolder) onSelectFolder(folder);
        onClose();
      },
    }));

  const matchingFiles: CommandItem[] = files
    .filter((f) => f.originalName.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 8)
    .map((file) => ({
      id: `file-${file.id}`,
      title: file.originalName,
      subtitle: `${file.logicalPath}`,
      category: "Files" as const,
      icon: <HardDrive size={18} />,
      onSelect: () => {
        if (onSelectFile) onSelectFile(file);
        onClose();
      },
    }));

  const allItems = [
    ...baseItems.filter(
      (item) =>
        item.title.toLowerCase().includes(query.toLowerCase()) ||
        (item.subtitle && item.subtitle.toLowerCase().includes(query.toLowerCase())),
    ),
    ...matchingFolders,
    ...matchingFiles,
  ];

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % (allItems.length || 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + allItems.length) % (allItems.length || 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const current = allItems[selectedIndex];
      if (current) current.onSelect();
    }
  };

  return (
    <div
      className="modal-backdrop command-palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="command-palette-card">
        <div className="command-search-bar">
          <Search size={20} className="command-search-icon" />
          <input
            ref={inputRef}
            type="text"
            placeholder="Type a command, folder, or file name…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            spellCheck={false}
          />
          <button className="icon-button" onClick={onClose} title="Close (Esc)" aria-label="Close command palette">
            <X size={18} />
          </button>
        </div>

        <div className="command-items-list">
          {allItems.length > 0 ? (
            allItems.map((item, index) => (
              <div
                key={item.id}
                className={`command-item ${index === selectedIndex ? "selected" : ""}`}
                onClick={item.onSelect}
                onMouseEnter={() => setSelectedIndex(index)}
              >
                <div className="command-item-icon">{item.icon}</div>
                <div className="command-item-text">
                  <span className="command-item-title">{item.title}</span>
                  {item.subtitle ? (
                    <small className="command-item-subtitle">{item.subtitle}</small>
                  ) : null}
                </div>
                <span className="command-item-badge">{item.category}</span>
              </div>
            ))
          ) : (
            <div className="command-empty">No results found for “{query}”</div>
          )}
        </div>

        <footer className="command-palette-footer">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> Navigate
          </span>
          <span>
            <kbd>↵</kbd> Select
          </span>
          <span>
            <kbd>ESC</kbd> Close
          </span>
        </footer>
      </div>
    </div>
  );
}
