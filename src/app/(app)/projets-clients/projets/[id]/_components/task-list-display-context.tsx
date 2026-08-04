"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type TaskListDensity = "comfortable" | "compact";

export type TaskListColumns = {
  priority: boolean;
  section: boolean;
  progress: boolean;
  participants: boolean;
  dueDate: boolean;
};

export const DEFAULT_TASK_LIST_COLUMNS: TaskListColumns = {
  priority: true,
  section: true,
  progress: true,
  participants: true,
  dueDate: true,
};

type TaskListDisplayValue = {
  density: TaskListDensity;
  setDensity: (d: TaskListDensity) => void;
  columns: TaskListColumns;
  toggleColumn: (key: keyof TaskListColumns) => void;
  resetColumns: () => void;
};

const STORAGE_KEY = "client-projects-task-list-display";

const TaskListDisplayContext = createContext<TaskListDisplayValue | null>(null);

// Préférence purement locale au navigateur (pas de synchronisation
// multi-appareil) : simplification assumée pour cette première version.
export function TaskListDisplayProvider({ children }: { children: React.ReactNode }) {
  const [density, setDensityState] = useState<TaskListDensity>("comfortable");
  const [columns, setColumns] = useState<TaskListColumns>(DEFAULT_TASK_LIST_COLUMNS);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.density) setDensityState(parsed.density);
        if (parsed.columns) setColumns({ ...DEFAULT_TASK_LIST_COLUMNS, ...parsed.columns });
      }
    } catch {
      // Préférences corrompues ou absentes : on garde les valeurs par défaut.
    }
  }, []);

  const persist = useCallback((next: { density: TaskListDensity; columns: TaskListColumns }) => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);

  function setDensity(d: TaskListDensity) {
    setDensityState(d);
    persist({ density: d, columns });
  }

  function toggleColumn(key: keyof TaskListColumns) {
    setColumns((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      persist({ density, columns: next });
      return next;
    });
  }

  function resetColumns() {
    setColumns(DEFAULT_TASK_LIST_COLUMNS);
    persist({ density, columns: DEFAULT_TASK_LIST_COLUMNS });
  }

  return (
    <TaskListDisplayContext.Provider value={{ density, setDensity, columns, toggleColumn, resetColumns }}>
      {children}
    </TaskListDisplayContext.Provider>
  );
}

export function useTaskListDisplay() {
  const ctx = useContext(TaskListDisplayContext);
  if (!ctx) throw new Error("useTaskListDisplay must be used within TaskListDisplayProvider");
  return ctx;
}
