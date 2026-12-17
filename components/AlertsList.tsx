"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import {
  formatChangePercent,
  formatPrice,
  getAlertText,
  getChangeColorClass,
} from "@/lib/utils";
import { deleteAlert } from "@/lib/actions/alert.actions";
import AlertModal from "@/components/AlertModal";
import { toast } from "sonner";

const AlertsList = ({ alertData }: AlertsListProps) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editingAlert, setEditingAlert] = useState<Alert | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const handleEdit = (alert: Alert) => {
    setEditingAlert(alert);
    setModalOpen(true);
  };

  const handleDelete = (id: string) => {
    if (isPending) return;
    startTransition(async () => {
      const res = await deleteAlert(id);
      if (!res?.success) {
        toast.error(res?.error || "Failed to delete alert");
        return;
      }
      toast.success("Price alert deleted");
      router.refresh();
    });
  };

  if (!alertData || alertData.length === 0) {
    return (
      <div className="alert-list">
        <div className="alert-empty">
          No price alerts yet. Click &ldquo;Add Alert&rdquo; on any stock in your
          watchlist to get started.
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="alert-list">
        {alertData.map((alert) => (
          <div key={alert.id} className="alert-item">
            <div className="flex items-start justify-between gap-2">
              <h3 className="alert-name">{alert.alertName}</h3>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-gray-600 text-gray-200">
                {alert.symbol}
              </span>
            </div>

            <div className="alert-details border-gray-600">
              <div className="flex flex-col">
                <span className="alert-company">{alert.company}</span>
                <span className="text-sm text-gray-300 font-medium">
                  {getAlertText(alert)}
                </span>
              </div>
              <div className="text-right">
                <div className="alert-price">
                  {alert.currentPrice > 0
                    ? formatPrice(alert.currentPrice)
                    : "N/A"}
                </div>
                {alert.changePercent !== undefined && (
                  <div
                    className={`text-xs font-medium ${getChangeColorClass(
                      alert.changePercent
                    )}`}
                  >
                    {formatChangePercent(alert.changePercent)}
                  </div>
                )}
              </div>
            </div>

            <div className="alert-actions">
              <span className="text-xs text-gray-400">
                {alert.alertType === "upper"
                  ? "Triggers above target"
                  : "Triggers below target"}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleEdit(alert)}
                  title="Edit alert"
                  aria-label="Edit alert"
                  className="p-2 alert-update-btn"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleDelete(alert.id)}
                  title="Delete alert"
                  aria-label="Delete alert"
                  className="p-2 alert-delete-btn"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <AlertModal
        open={modalOpen}
        setOpen={setModalOpen}
        action="update"
        alertId={editingAlert?.id}
        alertData={
          editingAlert
            ? {
                symbol: editingAlert.symbol,
                company: editingAlert.company,
                alertName: editingAlert.alertName,
                alertType: editingAlert.alertType,
                threshold: String(editingAlert.threshold),
              }
            : undefined
        }
      />
    </>
  );
};

export default AlertsList;
