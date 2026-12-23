import { useUserId } from "@/components/providers/SessionProvider";
import { logger } from "@/lib/logger";
import { useState, useEffect, useId } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, MapPin, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { toast } from "sonner";
import { Sheet } from "@/components/ui/Sheet";
import { moveItemToTrashPatch } from "@/lib/item-lifecycle";
import {
  commonPlaces,
  locationsQueryKey,
  type LocationItem,
} from "@/lib/locations";
import { Button } from "@/components/ui/button";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { locationSchema } from "@/lib/schemas";
import { z } from "zod";
import { useUnsavedGuard } from "@/hooks/useUnsavedGuard";
import { friendlyError } from "@/lib/friendly-error";

interface LocationAddPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onLocationAdded?: () => void;
  /** Set to change a thing instead of adding one. */
  itemToEdit?: LocationItem | null;
  initialName?: string;
}

type LocationFormValues = z.infer<typeof locationSchema>;

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p
      id={`${id}-error`}
      role="alert"
      className="mt-2 text-[length:var(--text-body)] text-[var(--status-danger)]"
    >
      {message}
    </p>
  );
}

export function LocationAddPanel({
  isOpen,
  onClose,
  onLocationAdded,
  itemToEdit,
  initialName,
}: LocationAddPanelProps) {
  const userId = useUserId();
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showUnsavedWarning, setShowUnsavedWarning] = useState(false);

  const nameId = useId();
  const placeId = useId();
  const queryClient = useQueryClient();

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting, isValid },
  } = useForm<LocationFormValues>({
    resolver: zodResolver(locationSchema),
    defaultValues: {
      itemName: "",
      locationText: "",
    },
    mode: "onChange",
  });

  // BUG-42: RHF's formState.isDirty is non-reactive for unwatched fields and
  // setValue() never marks dirty on its own — compare field values against a
  // baseline captured at open instead. State, not a ref: opening on the same
  // field values changed only the ref, nothing redrew, and Cancel compared
  // against the thing that was open before.
  const [baseline, setBaseline] = useState({ itemName: "", locationText: "" });
  const snapshot = () => ({
    itemName: watch("itemName") ?? "",
    locationText: watch("locationText") ?? "",
  });
  const place = watch("locationText") ?? "";
  // From the list the page already holds, so opening costs no request.
  const places = isOpen
    ? commonPlaces(
        queryClient.getQueryData<LocationItem[]>(locationsQueryKey("")) ?? [],
      )
    : [];
  // Closed, there is nothing to lose (this stays mounted between uses).
  const dirty =
    isOpen && JSON.stringify(snapshot()) !== JSON.stringify(baseline);
  useUnsavedGuard(dirty);

  const handleClose = () => {
    if (dirty) {
      setShowUnsavedWarning(true);
    } else {
      onClose();
    }
  };

  useEffect(() => {
    if (isOpen) {
      const start = itemToEdit
        ? {
            itemName: itemToEdit.item_name || "",
            locationText: itemToEdit.location_text || "",
          }
        : { itemName: initialName || "", locationText: "" };
      setValue("itemName", start.itemName);
      setValue("locationText", start.locationText);
      setBaseline(start);
      setErrorMsg(null);
    } else {
      reset();
    }
  }, [isOpen, itemToEdit, initialName, setValue, reset]);

  const onSubmit = async (data: LocationFormValues) => {
    setErrorMsg(null);

    try {
      const supabase = createClient();

      if (userId) {
        if (itemToEdit) {
          const { error } = await supabase
            .from("locations")
            .update({
              item_name: data.itemName.trim(),
              location_text: data.locationText.trim(),
              updated_at: new Date().toISOString(),
            })
            .eq("id", itemToEdit.id);

          if (error) throw error;
          toast.success("Saved");
        } else {
          const { error } = await supabase.from("locations").insert({
            user_id: userId,
            item_name: data.itemName.trim(),
            location_text: data.locationText.trim(),
          });

          if (error) throw error;
          toast.success("Got it. I’ll remember.");
        }

        if (onLocationAdded) onLocationAdded();
        onClose();
      }
    } catch (err: unknown) {
      logger.error("Save error:", err);
      setErrorMsg(friendlyError(err));
      toast.error(
        itemToEdit ? "Couldn't save the change" : "Couldn't save it",
        { description: friendlyError(err) },
      );
    }
  };

  const confirmDelete = async () => {
    if (!itemToEdit) return;
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("locations")
        .update(moveItemToTrashPatch())
        .eq("id", itemToEdit.id);
      if (error) throw error;
      toast.success("Moved to trash");
      if (onLocationAdded) onLocationAdded();
      onClose();
    } catch (err: unknown) {
      toast.error("Couldn't move it to the trash", {
        description: friendlyError(err),
      });
    } finally {
      setDeleteConfirm(false);
    }
  };

  const saveOnEnter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void handleSubmit(onSubmit)();
  };

  return (
    <>
      <Sheet
        isOpen={isOpen}
        onClose={handleClose}
        title={itemToEdit ? "Where is it now?" : "Where did you put it?"}
        footer={
          <>
            {itemToEdit && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Move to trash"
                onClick={() => setDeleteConfirm(true)}
                className="-ml-2.5 !size-11 !rounded-full text-[var(--text-2)] hover:bg-[var(--status-danger-dim)] hover:text-[var(--status-danger)] md:-ml-4"
              >
                <Trash2 aria-hidden="true" className="size-5" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="panel"
              onClick={handleClose}
              className={itemToEdit ? undefined : "-ml-2.5 md:-ml-4"}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="location-form"
              variant="primary"
              size="panel"
              disabled={isSubmitting || !isValid}
              className="min-w-24 !px-6"
            >
              {isSubmitting ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                "Save"
              )}
            </Button>
          </>
        }
      >
        <form
          id="location-form"
          onSubmit={handleSubmit(onSubmit)}
          className="panel-groups"
        >
          {errorMsg && (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-dim)] p-3 text-[length:var(--text-body)] text-[var(--status-danger)]"
            >
              {errorMsg}
            </div>
          )}

          <div>
            <label className="panel-label" htmlFor={nameId}>
              The thing
            </label>
            <div className="panel-field" data-invalid={!!errors.itemName}>
              <input
                id={nameId}
                type="text"
                autoFocus
                placeholder="Keys, passport, the good charger"
                {...register("itemName")}
                aria-invalid={!!errors.itemName}
                aria-describedby={errors.itemName && `${nameId}-error`}
                onKeyDown={saveOnEnter}
              />
            </div>
            <FieldError id={nameId} message={errors.itemName?.message} />
          </div>

          <div>
            <label className="panel-label" htmlFor={placeId}>
              Where it is
            </label>
            <div className="panel-field" data-invalid={!!errors.locationText}>
              <MapPin aria-hidden="true" />
              <input
                id={placeId}
                type="text"
                placeholder="Top drawer of the desk"
                {...register("locationText")}
                aria-invalid={!!errors.locationText}
                aria-describedby={errors.locationText && `${placeId}-error`}
                onKeyDown={saveOnEnter}
              />
            </div>
            <FieldError id={placeId} message={errors.locationText?.message} />
            {places.length > 0 && (
              <div
                role="group"
                aria-label="Places you use most"
                className="panel-chips mt-2.5"
              >
                {places.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="chip"
                    aria-pressed={
                      place.trim().toLowerCase() === p.toLowerCase()
                    }
                    onClick={() =>
                      setValue("locationText", p, { shouldValidate: true })
                    }
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>
        </form>
      </Sheet>
      <ConfirmModal
        isOpen={deleteConfirm}
        onClose={() => setDeleteConfirm(false)}
        onConfirm={confirmDelete}
        title="Move it to the trash?"
        description={`“${itemToEdit?.item_name}” and where you kept it stay in the trash for 30 days.`}
        confirmLabel="Move to trash"
        confirmDestructive={true}
      />
      <ConfirmModal
        isOpen={showUnsavedWarning}
        onClose={() => setShowUnsavedWarning(false)}
        onConfirm={() => {
          setShowUnsavedWarning(false);
          onClose();
        }}
        title="Discard changes?"
        description="What you typed hasn't been saved."
        confirmLabel="Discard"
        confirmDestructive={false}
      />
    </>
  );
}
