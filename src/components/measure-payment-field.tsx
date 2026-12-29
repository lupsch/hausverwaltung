"use client";

import { createContext, useContext } from "react";
import { SelectField } from "@/components/form-fields";

type Option = { value: string; label: string };
const Payments = createContext<Option[]>([]);

/** Umsätze zur Auswahl, einmal je Seite statt in jedem Dialog jeder Maßnahme. */
export function MeasurePayments({ value, children }: { value: Option[]; children: React.ReactNode }) {
  return <Payments.Provider value={value}>{children}</Payments.Provider>;
}

export function MeasurePaymentField({ label, manual }: { label: string; manual: string }) {
  return <SelectField name="paymentId" label={label} defaultValue="" ordered options={[{ value: "", label: manual }, ...useContext(Payments)]} />;
}
