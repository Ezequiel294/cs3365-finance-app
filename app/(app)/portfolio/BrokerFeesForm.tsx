"use client";

import { NewBroker } from "@shared/schemas/investment";
import type { Broker } from "@shared/types";
import { useState, useTransition } from "react";
import { createBroker } from "@/app/actions/investments";
import { Button } from "@/app/ui/Button";
import { Dialog } from "@/app/ui/Dialog";
import { fieldAria, FormField, inputClass } from "@/app/ui/FormField";
import { useToast } from "@/app/ui/Toast";

/** Adds a broker by name; its fees start at zero (FR-001). */
export function BrokerFeesForm({ broker, onClose }: { broker?: Broker; onClose: () => void }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [name, setName] = useState(broker?.name ?? "");

  function submit() {
    const parsed = NewBroker.safeParse({ name });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setErrors(next);
      return;
    }
    start(async () => {
      const result = await createBroker(parsed.data);
      if (result.ok) {
        toast("Broker added", "positive");
        onClose();
      } else {
        setErrors(result.fields ?? {});
        if (!result.fields) toast(result.message, "negative");
      }
    });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Add a broker"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="broker-form" variant="primary" pending={pending}>
            Add broker
          </Button>
        </>
      }
    >
      <form id="broker-form" action={submit} noValidate>
        <FormField id="broker-name" label="Name" error={errors.name}>
          <input {...fieldAria("broker-name", undefined, errors.name)} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Hapi" maxLength={40} required />
        </FormField>
      </form>
    </Dialog>
  );
}
