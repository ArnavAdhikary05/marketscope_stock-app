"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ALERT_TYPE_OPTIONS } from "@/lib/constants";
import { createAlert, updateAlert } from "@/lib/actions/alert.actions";
import { toast } from "sonner";

const AlertModal = ({
  alertId,
  alertData,
  action = "create",
  open,
  setOpen,
}: AlertModalProps) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [symbol, setSymbol] = useState(alertData?.symbol ?? "");
  const [company, setCompany] = useState(alertData?.company ?? "");
  const [alertName, setAlertName] = useState(alertData?.alertName ?? "");
  const [alertType, setAlertType] = useState<"upper" | "lower">(
    alertData?.alertType ?? "upper"
  );
  const [threshold, setThreshold] = useState(alertData?.threshold ?? "");

  useEffect(() => {
    if (open) {
      setSymbol(alertData?.symbol ?? "");
      setCompany(alertData?.company ?? "");
      setAlertName(
        alertData?.alertName ??
          (alertData?.symbol ? `${alertData.symbol} Price Alert` : "")
      );
      setAlertType(alertData?.alertType ?? "upper");
      setThreshold(alertData?.threshold ?? "");
    }
  }, [open, alertData]);

  const isEdit = action === "update" || Boolean(alertId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!symbol.trim() || !alertName.trim() || !threshold.trim()) {
      toast.error("Please fill in all required fields");
      return;
    }

    const payload: AlertData = {
      symbol: symbol.trim().toUpperCase(),
      company: (company || symbol).trim(),
      alertName: alertName.trim(),
      alertType,
      threshold: threshold.trim(),
    };

    startTransition(async () => {
      const res =
        isEdit && alertId
          ? await updateAlert(alertId, payload)
          : await createAlert(payload);

      if (!res?.success) {
        toast.error(res?.error || "Failed to save alert");
        return;
      }

      toast.success(isEdit ? "Price alert updated" : "Price alert created");
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="alert-dialog">
        <DialogHeader>
          <DialogTitle className="alert-title">
            {isEdit ? "Update Price Alert" : "Create Price Alert"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label htmlFor="alert-name" className="form-label">
              Alert Name
            </Label>
            <Input
              id="alert-name"
              value={alertName}
              onChange={(e) => setAlertName(e.target.value)}
              placeholder="e.g. AAPL Breakout"
              className="form-input"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="alert-symbol" className="form-label">
              Stock Symbol
            </Label>
            <Input
              id="alert-symbol"
              value={symbol}
              onChange={(e) => {
                const val = e.target.value.toUpperCase();
                setSymbol(val);
                if (!company) setCompany(val);
              }}
              placeholder="e.g. AAPL"
              className="form-input"
              disabled={isEdit || Boolean(alertData?.symbol)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label className="form-label">Condition</Label>
            <Select
              value={alertType}
              onValueChange={(v) => setAlertType(v as "upper" | "lower")}
            >
              <SelectTrigger className="select-trigger">
                <SelectValue placeholder="Select condition" />
              </SelectTrigger>
              <SelectContent className="bg-gray-800 border-gray-600 text-white">
                {ALERT_TYPE_OPTIONS.map((opt) => (
                  <SelectItem
                    key={opt.value}
                    value={opt.value}
                    className="focus:bg-gray-600 focus:text-white"
                  >
                    {opt.value === "upper"
                      ? "Price rises above (>)"
                      : "Price drops below (<)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="alert-threshold" className="form-label">
              Target Price (USD)
            </Label>
            <Input
              id="alert-threshold"
              type="number"
              step="0.01"
              min="0.01"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              placeholder="e.g. 225.00"
              className="form-input"
              required
            />
          </div>

          <Button
            type="submit"
            disabled={isPending}
            className="yellow-btn w-full mt-2"
          >
            {isPending
              ? isEdit
                ? "Updating..."
                : "Creating..."
              : isEdit
                ? "Update Alert"
                : "Create Alert"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default AlertModal;
