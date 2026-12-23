"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useUserId } from "@/components/providers/SessionProvider";
import type { SavedSettings } from "@/hooks/useSavedSettings";
import {
  categoryInk,
  DEFAULT_DO_CATEGORIES,
  DEFAULT_DO_COLORS,
} from "@/lib/constants";
import { friendlyError } from "@/lib/friendly-error";
import { createClient } from "@/lib/supabase";
import { Group } from "./parts";

const COLORS = [
  ["Red", "#F87171"],
  ["Amber", "#FBBF24"],
  ["Green", "#4ADE80"],
  ["Teal", "#2DD4BF"],
  ["Blue", "#7692FF"],
  ["Violet", "#8B7CF8"],
  ["Pink", "#F472B6"],
  ["Grey", "#9CA3AF"],
] as const;

/** The API's page size; past it a count would be wrong, so none is shown. */
const MOST_ROWS = 1000;

/** How many open tasks each category has. */
function useOpenTaskCounts() {
  const userId = useUserId();
  const supabase = useMemo(() => createClient(), []);
  const { data } = useQuery({
    // Under ["tasks"], so any change to a task refreshes it.
    queryKey: ["tasks", "category-counts"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("items")
        .select("category")
        .eq("user_id", userId)
        .eq("status", "active");
      if (error) throw error;
      return data;
    },
  });
  if (!Array.isArray(data) || data.length >= MOST_ROWS) return undefined;
  const counts = new Map<string, number>();
  for (const { category } of data) {
    const key = category?.toLowerCase();
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function CategoryEditor({
  name,
  color,
  colors,
  onRename,
  onColor,
  onRemove,
}: {
  name: string;
  /** The colour as picked, before it's tuned for the theme. */
  color: string;
  colors: Record<string, string> | undefined;
  /** Resolves to the name now in use. */
  onRename: (next: string) => Promise<string>;
  onColor: (color: string) => void;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState(name);
  const commit = async () => setDraft(await onRename(draft));
  return (
    <div className="settings-category-edit">
      <input
        type="text"
        value={draft}
        maxLength={40}
        autoFocus
        aria-label={`Rename ${name}`}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing)
            e.currentTarget.blur();
        }}
        className="panel-field"
      />
      <div
        role="group"
        aria-label={`Colour for ${name}`}
        className="settings-colors"
      >
        {COLORS.map(([label, preset]) => (
          <button
            key={preset}
            type="button"
            aria-label={label}
            aria-pressed={color.toLowerCase() === preset.toLowerCase()}
            onClick={() => onColor(preset)}
            className="swatch"
          >
            <span
              aria-hidden="true"
              // As it will look on a task in this theme.
              style={{ background: categoryInk("x", { x: preset }) }}
            />
          </button>
        ))}
        <label className="swatch cursor-pointer" title="Your own colour">
          <span
            aria-hidden="true"
            className="settings-any-color"
            style={{ "--k": categoryInk(name, colors) } as CSSProperties}
          />
          <input
            type="color"
            value={color}
            onChange={(e) => onColor(e.target.value)}
            aria-label="Your own colour"
            className="sr-only"
          />
        </label>
        <button
          type="button"
          // Keeps the name field's focus, so leaving it can't rename the
          // category this is about to remove.
          onMouseDown={(e) => e.preventDefault()}
          onClick={onRemove}
          className="chip chip-quiet settings-danger ml-auto"
        >
          <Trash2 aria-hidden="true" className="size-[18px]" />
          Remove
        </button>
      </div>
    </div>
  );
}

export function TasksSection({
  settings,
  update,
  flush,
  adopt,
}: SavedSettings) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const counts = useOpenTaskCounts();
  const categories = settings.do_categories ?? DEFAULT_DO_CATEGORIES;
  const colors = settings.do_category_colors;
  const [editing, setEditing] = useState<number | null>(null);
  const [adding, setAdding] = useState("");

  const add = () => {
    const name = adding.trim().toLowerCase();
    if (!name) return;
    if (categories.includes(name)) {
      toast.error("You already have a category with that name");
      return;
    }
    update({ do_categories: [...categories, name] });
    setAdding("");
  };

  const rename = async (from: string, typed: string): Promise<string> => {
    const to = typed.trim().toLowerCase();
    if (!to || to === from) return from;
    if (categories.includes(to)) {
      toast.error("You already have a category with that name");
      return from;
    }
    // The database renames what it has saved, so save first.
    await flush();
    const { error } = await supabase.rpc("rename_category", {
      p_categories_key: "do_categories",
      p_colors_key: "do_category_colors",
      p_old_category: from,
      p_new_category: to,
    });
    if (error) {
      toast.error("Couldn't rename it", { description: friendlyError(error) });
      return from;
    }
    const { [from]: color, ...others } = colors ?? {};
    adopt({
      do_categories: categories.map((c) => (c === from ? to : c)),
      do_category_colors: color ? { ...others, [to]: color } : others,
    });
    // Its tasks carry the new name now.
    for (const key of ["tasks", "inbox-tasks", "dashboard"])
      void queryClient.invalidateQueries({ queryKey: [key] });
    return to;
  };

  const remove = (name: string) => {
    setEditing(null);
    update({ do_categories: categories.filter((c) => c !== name) });
    toast.success("Category removed", {
      description: counts?.get(name)
        ? "Tasks that have it keep it until you change them."
        : undefined,
      action: {
        label: "Undo",
        onClick: () => update({ do_categories: categories }),
      },
    });
  };

  return (
    <>
      <Group title="Categories">
        {categories.map((name, i) => {
          const open = editing === i;
          const count = counts?.get(name) ?? 0;
          return (
            // By place, so a rename keeps the row (and what's focused).
            <div key={i}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setEditing(open ? null : i)}
                className="panel-row settings-row"
              >
                <span
                  aria-hidden="true"
                  className="icon-chip settings-category-dot"
                  style={{ "--k": categoryInk(name, colors) } as CSSProperties}
                />
                <span className="min-w-0 flex-1">
                  <span className="sr-only">Edit</span>{" "}
                  <b className="capitalize">{name}</b>
                  {counts && (
                    <small>
                      {count} open {count === 1 ? "task" : "tasks"}
                    </small>
                  )}
                </span>
                <span aria-hidden="true" className="settings-pencil">
                  <Pencil />
                </span>
              </button>
              {open && (
                <CategoryEditor
                  name={name}
                  color={colors?.[name] ?? DEFAULT_DO_COLORS[name] ?? "#9CA3AF"}
                  colors={colors}
                  onRename={(next) => rename(name, next)}
                  onColor={(color) =>
                    update({
                      do_category_colors: { ...colors, [name]: color },
                    })
                  }
                  onRemove={() => remove(name)}
                />
              )}
            </div>
          );
        })}
      </Group>
      <div className="panel-field">
        <Plus aria-hidden="true" />
        <input
          type="text"
          value={adding}
          maxLength={40}
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) add();
          }}
          placeholder="Add a category"
          aria-label="New category name"
        />
        {adding.trim() && (
          <button type="button" className="chip chip-sm" onClick={add}>
            Add
          </button>
        )}
      </div>
    </>
  );
}
