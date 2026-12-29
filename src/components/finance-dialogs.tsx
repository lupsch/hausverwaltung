import { Plus, CalendarPlus, Wallet, Upload, Pencil } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { CrudDialog } from "@/components/crud-dialog";
import { TextField, SelectField, MultiSelectField } from "@/components/form-fields";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/rbac";
import { chargeMonthOptions } from "@/lib/charge-month";
import {
  createAccount,
  updateAccount,
  createCharge,
  updateCharge,
  createPayment,
  createMandate,
  generateCharges,
  importCamt,
} from "@/server/actions/finances";

type Opt = { value: string; label: string };
const today = () => new Date().toISOString().slice(0, 10);

async function opts(ns: string, keys: string[]): Promise<Opt[]> {
  const t = await getTranslations(ns);
  return keys.map((k) => ({ value: k, label: t(k) }));
}

export async function AccountDialog({
  account,
}: {
  account?: { id: string; name: string; type: string; iban: string | null };
}) {
  const t = await getTranslations();
  const edit = !!account;
  // Kontoinhaber und Objekte (#322)
  const user = await requireUser();
  const [properties, extra] = await Promise.all([
    prisma.property.findMany({ where: { tenantId: user.tenantId }, select: { id: true, name: true } }),
    account
      ? prisma.account.findFirst({ where: { id: account.id, tenantId: user.tenantId }, select: { holder: true, properties: { select: { id: true } } } })
      : null,
  ]);
  return (
    <CrudDialog
      trigger={
        edit ? (
          <Button variant="ghost" size="icon" aria-label={t("common.edit")} title={t("common.edit")} data-row-edit="">
            <Pencil className="size-4" />
          </Button>
        ) : (
          <Button size="sm" variant="outline">
            <Plus className="size-4" />
            {t("finances.newAccount")}
          </Button>
        )
      }
      title={edit ? t("finances.editAccount") : t("finances.newAccount")}
      action={edit ? updateAccount : createAccount}
      submitLabel={edit ? t("common.save") : t("common.create")}
    >
      {edit && <input type="hidden" name="id" value={account!.id} />}
      <TextField name="name" label={t("fields.name")} defaultValue={account?.name} />
      <SelectField
        name="type"
        label={t("fields.type")}
        defaultValue={account?.type ?? "BANK"}
        options={await opts("accountType", ["BANK", "KAUTION", "RUECKLAGE", "SACHKONTO", "VERRECHNUNG"])}
      />
      <TextField name="iban" label={t("fields.iban")} required={false} defaultValue={account?.iban ?? undefined} />
      <TextField name="holder" label={t("finances.accountHolder")} required={false} defaultValue={extra?.holder ?? undefined} />
      {properties.length > 1 && (
        <MultiSelectField
          name="propertyIds"
          label={t("finances.accountProperties")}
          options={properties.map((p) => ({ value: p.id, label: p.name }))}
          defaultValues={extra?.properties.map((p) => p.id) ?? []}
        />
      )}
    </CrudDialog>
  );
}

export async function GenerateDialog({ month, locale }: { month: string; locale: string }) {
  const t = await getTranslations();
  return (
    <CrudDialog
      trigger={
        <Button size="sm">
          <CalendarPlus className="size-4" />
          {t("finances.generate")}
        </Button>
      }
      title={t("finances.generate")}
      action={generateCharges}
      submitLabel={t("finances.generate")}
    >
      <SelectField ordered name="month" label={t("finances.month")} options={chargeMonthOptions(month, locale)} defaultValue={month} />
    </CrudDialog>
  );
}

// Neu (manuell) oder bearbeiten (#132): beim Bearbeiten bleiben Vertrag und Art fest
export async function ChargeDialog({
  leases = [],
  charge,
}: {
  leases?: Opt[];
  charge?: { id: string; period: string; dueDate: string; amount: string; description: string | null };
}) {
  const t = await getTranslations();
  const edit = !!charge;
  return (
    <CrudDialog
      trigger={
        edit ? (
          <Button variant="ghost" size="icon" aria-label={t("common.edit")} title={t("common.edit")} data-row-edit="">
            <Pencil className="size-4" />
          </Button>
        ) : (
          <Button size="sm" variant="outline">
            <Plus className="size-4" />
            {t("finances.manualCharge")}
          </Button>
        )
      }
      title={edit ? t("finances.editCharge") : t("finances.manualCharge")}
      action={edit ? updateCharge : createCharge}
      submitLabel={edit ? t("common.save") : t("common.create")}
    >
      {edit ? (
        <input type="hidden" name="id" value={charge!.id} />
      ) : (
        <>
          <SelectField
            name="leaseId"
            label={t("leases.title")}
            options={[{ value: "", label: t("common.none") }, ...leases]}
          />
          <SelectField
            name="type"
            label={t("fields.type")}
            options={await opts("chargeType", ["MIETE", "NEBENKOSTEN", "HAUSGELD", "KAUTION", "SONSTIGES"])}
          />
        </>
      )}
      <div className="grid grid-cols-2 gap-4">
        <TextField name="period" label={t("finances.period")} type="date" defaultValue={charge?.period ?? today()} />
        <TextField name="dueDate" label={t("finances.due")} type="date" defaultValue={charge?.dueDate ?? today()} />
      </div>
      <TextField name="amount" label={t("fields.amount")} type="number" step="0.01" defaultValue={charge?.amount} />
      <TextField name="description" label={t("rentComponent.note")} required={false} defaultValue={charge?.description ?? undefined} />
    </CrudDialog>
  );
}

export async function PaymentDialog({
  chargeId,
  defaultAmount,
  accounts,
  existing = [],
}: {
  chargeId: string;
  defaultAmount: number;
  accounts: Opt[];
  /** nicht zugeordnete Eingänge, z. B. aus dem Bank-Sync (#106) */
  existing?: Opt[];
}) {
  const t = await getTranslations();
  return (
    <CrudDialog
      trigger={
        <Button variant="ghost" size="icon" aria-label={t("finances.recordPayment")} title={t("finances.recordPayment")}>
          <Wallet className="size-4" />
        </Button>
      }
      title={t("finances.recordPayment")}
      action={createPayment}
      submitLabel={t("common.create")}
    >
      <input type="hidden" name="chargeId" value={chargeId} />
      <input type="hidden" name="direction" value="EINGANG" />
      {existing.length > 0 && (
        <>
          <SelectField
            name="existingPaymentId"
            label={t("finances.existingPayment")}
            options={[{ value: "", label: t("finances.newPayment") }, ...existing]}
          />
          <p className="text-xs text-muted-foreground">{t("finances.existingPaymentHint")}</p>
        </>
      )}
      <TextField name="date" label={t("fields.date")} type="date" defaultValue={today()} />
      <TextField
        // offener Betrag ändert sich nach einer Zuordnung: Feld neu anlegen statt defaultValue zu ändern
        key={defaultAmount.toFixed(2)}
        name="amount"
        label={t("fields.amount")}
        type="number"
        step="0.01"
        defaultValue={defaultAmount > 0 ? defaultAmount.toFixed(2) : undefined}
      />
      <SelectField
        name="accountId"
        label={t("finances.account")}
        options={[{ value: "", label: t("common.none") }, ...accounts]}
      />
      <TextField name="reference" label={t("finances.reference")} required={false} />
    </CrudDialog>
  );
}

/** Umsatz von Hand (Bar, fehlender Auszug); danach öffnet er sich in der Seitenleiste zum Zuordnen. */
export async function NewPaymentDialog({ accounts }: { accounts: Opt[] }) {
  const t = await getTranslations();
  return (
    <CrudDialog
      trigger={
        <Button size="sm" variant="outline" data-testid="payment-new">
          <Plus className="size-4" />
          {t("finances.newTxn")}
        </Button>
      }
      title={t("finances.newTxn")}
      action={createPayment}
      submitLabel={t("common.create")}
    >
      <input type="hidden" name="open" value="1" />
      <div className="grid grid-cols-2 gap-3">
        <SelectField ordered
          name="direction"
          label={t("finances.direction")}
          options={[{ value: "AUSGANG", label: t("finances.transOut") }, { value: "EINGANG", label: t("finances.transIn") }]}
        />
        <TextField name="amount" label={t("fields.amount")} type="number" step="0.01" />
      </div>
      <TextField name="date" label={t("fields.date")} type="date" defaultValue={today()} />
      <SelectField name="accountId" label={t("finances.account")} options={[{ value: "", label: t("finances.cash") }, ...accounts]} />
      <TextField name="counterparty" label={t("finances.counterparty")} required={false} />
      <TextField name="reference" label={t("finances.reference")} required={false} />
      <TextField name="note" label={t("finances.note")} required={false} />
    </CrudDialog>
  );
}

export async function CamtDialog({ accounts }: { accounts: Opt[] }) {
  const t = await getTranslations();
  return (
    <CrudDialog
      trigger={
        <Button size="sm" variant="outline">
          <Upload className="size-4" />
          {t("finances.importCamt")}
        </Button>
      }
      title={t("finances.importCamt")}
      action={importCamt}
      submitLabel={t("finances.importCamt")}
    >
      <TextField name="file" label="camt.053 (.xml)" type="file" />
      <SelectField
        name="accountId"
        label={t("finances.account")}
        options={[{ value: "", label: t("common.none") }, ...accounts]}
      />
    </CrudDialog>
  );
}

export async function MandateDialog({ persons }: { persons: Opt[] }) {
  const t = await getTranslations();
  return (
    <CrudDialog
      trigger={
        <Button size="sm" variant="outline">
          <Plus className="size-4" />
          {t("finances.newMandate")}
        </Button>
      }
      title={t("finances.newMandate")}
      action={createMandate}
      submitLabel={t("common.create")}
    >
      <SelectField name="personId" label={t("leases.selectPerson")} options={persons} />
      <TextField name="iban" label={t("fields.iban")} />
      <TextField name="mandateRef" label={t("fields.mandateRef")} />
      <TextField name="signedDate" label={t("fields.signedDate")} type="date" defaultValue={today()} />
    </CrudDialog>
  );
}
