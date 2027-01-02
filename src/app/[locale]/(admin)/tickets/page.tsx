import { getTranslations, getLocale } from "next-intl/server";
import { requireUser } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { getTenantCurrency } from "@/lib/tenant-currency";
import { placeLabel } from "@/lib/building-address";
import { date } from "@/lib/format";
import { getDateLocale } from "@/lib/date-locale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { DataTable, DataBody, DataRow, SortHead } from "@/components/data-table";
import { csvDate } from "@/lib/data-table";
import { Clock } from "lucide-react";
import { TicketDialog, TicketHistoryDialog, MaintenanceDialog } from "@/components/ticket-dialogs";
import { extraColumns } from "@/components/extra-columns";
import { DeleteButton } from "@/components/delete-button";
import { LinkedDocs } from "@/components/document-dialog";
import {
  deleteTicket,
  deleteMaintenance,
  advanceMaintenance,
  addTicketTime,
} from "@/server/actions/maintenance";

export default async function TicketsPage() {
  const user = await requireUser();
  const t = await getTranslations();
  const locale = await getLocale();
  const df = await getDateLocale(locale);
  const tenantId = user.tenantId;
  const currency = await getTenantCurrency(tenantId);

  const [tickets, contractors, maintenance, properties, units, users] = await Promise.all([
    prisma.ticket.findMany({
      where: { tenantId },
      include: {
        property: true, building: { select: { name: true } }, unit: true, contractor: true, assignee: true, _count: { select: { documents: true } },
        // Verlauf (#119): Oberfläche, Portal, REST-API und MCP
        updates: { orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, author: true, status: true, visitAt: true, message: true } },
      },
      orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
    }),
    prisma.contractor.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
    prisma.maintenanceContract.findMany({
      where: { tenantId },
      include: { property: true, building: { select: { name: true } }, contractor: true, _count: { select: { documents: true } } },
      orderBy: { nextDue: "asc" },
    }),
    prisma.property.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } }),
    prisma.unit.findMany({ where: { tenantId }, include: { building: { include: { property: true } } }, orderBy: { createdAt: "asc" } }),
    prisma.user.findMany({ where: { tenantId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const propertyOpts = properties.map((p) => ({ value: p.id, label: p.name }));
  const unitOpts = units.map((u) => ({ value: u.id, label: `${u.building.property.name} · ${u.label}` }));
  const contractorOpts = contractors.map((c) => ({ value: c.id, label: `${c.name} (${c.trade})` }));
  const userOpts = users.map((u) => ({ value: u.id, label: u.name }));

  const now = new Date();
  const prioVariant = (p: string) => (p === "HOCH" ? "destructive" : p === "MITTEL" ? "secondary" : "outline");
  const statusVariant = (s: string) =>
    s === "ERLEDIGT" ? "secondary" : s === "IN_ARBEIT" ? "default" : s === "WARTEND" ? "outline" : "outline";
  const fmtTime = (min: number) => `${Math.floor(min / 60)}h ${min % 60}m`;

  const more = extraColumns<(typeof tickets)[number]>([
    { col: "property", label: t("tickets.property"), kind: "text", value: (tk) => tk.property?.name },
    { col: "unit", label: t("tickets.unit"), kind: "text", value: (tk) => tk.unit?.label },
    { col: "contractor", label: t("unitFile.contractor"), kind: "text", value: (tk) => tk.contractor?.name },
    { col: "created", label: t("extraColumns.created"), kind: "date", value: (tk) => tk.createdAt },
  ], { locale, currency, df });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("tickets.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("tickets.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TicketDialog properties={propertyOpts} units={unitOpts} contractors={contractorOpts} users={userOpts} />
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {tickets.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">{t("tickets.empty")}</p>
          ) : (
            <DataTable name="tickets" off={more.off} csvName={t("tickets.title")} csvColumns={[t("fields.name"), t("tickets.property"), t("units.building"), t("tickets.unit"), t("tickets.category"), t("tickets.priority"), t("tickets.status"), t("tickets.dueDate"), t("tickets.assignee"), t("csv.minutes")]} defaultSort="status:asc" filters={[{ col: "status", label: t("tickets.status"), ordered: true, options: ["OFFEN", "IN_ARBEIT", "WARTEND", "ERLEDIGT"].map((k) => ({ value: k, label: t(`ticketStatus.${k}`) })) }, { col: "prio", label: t("tickets.priority"), options: ["HOCH", "MITTEL", "NIEDRIG"].map((k) => ({ value: k, label: t(`ticketPriority.${k}`) })) }, { col: "cat", label: t("tickets.category"), options: [...new Set(tickets.map((x) => x.category))].map((k) => ({ value: k, label: t(`ticketCategory.${k}`) })) }]}>
<Table>
              <TableHeader>
                <TableRow>
                  <SortHead fixed col="title">{t("fields.name")}</SortHead>
                  <SortHead col="cat">{t("tickets.category")}</SortHead>
                  <SortHead col="prio" firstDir="desc">{t("tickets.priority")}</SortHead>
                  <SortHead col="status">{t("tickets.status")}</SortHead>
                  <SortHead col="due">{t("tickets.dueDate")}</SortHead>
                  <SortHead col="assignee">{t("tickets.assignee")}</SortHead>
                  <SortHead col="time" firstDir="desc" className="text-right">{t("tickets.time")}</SortHead>
                  {more.heads}
                  <SortHead csv={false} className="w-32 text-right">{t("common.actions")}</SortHead>
                </TableRow>
              </TableHeader>
              <DataBody colSpan={8 + more.off.length}>
                {tickets.map((tk) => {
                  const overdue = tk.dueDate && tk.dueDate < now && tk.status !== "ERLEDIGT";
                  // Standard: offen → in Arbeit → wartend → erledigt, darin Priorität hoch zuerst, dann Fälligkeit
                  const stRank = ["OFFEN", "IN_ARBEIT", "WARTEND", "ERLEDIGT"].indexOf(tk.status);
                  const prRank = ["NIEDRIG", "MITTEL", "HOCH"].indexOf(tk.priority);
                  const dueKey = tk.dueDate ? tk.dueDate.toISOString().slice(0, 10) : "9999";
                  return (
                    <DataRow key={tk.id} sort={{ title: tk.title, cat: t(`ticketCategory.${tk.category}`), prio: prRank, status: `${stRank}|${2 - prRank}|${dueKey}`, due: tk.dueDate?.getTime() ?? null, assignee: tk.assignee?.name ?? null, time: tk.timeSpentMin, ...more.sort(tk) }} search={`${tk.title} ${tk.description ?? ""} ${t(`ticketCategory.${tk.category}`)} ${t(`ticketStatus.${tk.status}`)} ${tk.assignee?.name ?? ""}`} filter={{ status: tk.status, prio: tk.priority, cat: tk.category }}
                      csv={[
                        tk.title, tk.property?.name ?? "", tk.building?.name ?? "", tk.unit?.label ?? "", t(`ticketCategory.${tk.category}`), t(`ticketPriority.${tk.priority}`),
                        t(`ticketStatus.${tk.status}`), csvDate(tk.dueDate), tk.assignee?.name ?? "", String(tk.timeSpentMin),
                      ]}>
                      <TableCell className="font-medium">
                        {tk.title}
                        {tk.building && <span className="block text-xs font-normal text-muted-foreground">{placeLabel(tk)}</span>}
                      </TableCell>
                      <TableCell col="cat" className="text-muted-foreground">{t(`ticketCategory.${tk.category}`)}</TableCell>
                      <TableCell col="prio">
                        <Badge variant={prioVariant(tk.priority)}>{t(`ticketPriority.${tk.priority}`)}</Badge>
                      </TableCell>
                      <TableCell col="status">
                        <Badge variant={statusVariant(tk.status)}>{t(`ticketStatus.${tk.status}`)}</Badge>
                      </TableCell>
                      <TableCell col="due" className={overdue ? "font-medium text-destructive" : "text-muted-foreground"}>
                        {tk.dueDate ? date(tk.dueDate, df) : t("common.none")}
                      </TableCell>
                      <TableCell col="assignee" className="text-muted-foreground">
                        {tk.assignee?.name ?? t("tickets.unassigned")}
                      </TableCell>
                      <TableCell col="time" className="text-right text-muted-foreground">{fmtTime(tk.timeSpentMin)}</TableCell>
                      {more.cells(tk)}
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          {/* Fotos, Kostenvoranschläge, Rechnungen am Ticket (#99) */}
                          <LinkedDocs
                            link={`ticket:${tk.id}`}
                            count={tk._count.documents}
                            preset={{ propertyId: tk.propertyId, unitId: tk.unitId }}
                          />
                          <TicketHistoryDialog ticketId={tk.id} title={tk.title} hasReporter={!!tk.reporterId} updates={tk.updates} />
                          {/* Zeit erfassen: +15 min Schnellbuchung */}
                          <form action={addTicketTime}>
                            <input type="hidden" name="id" value={tk.id} />
                            <input type="hidden" name="minutes" value="15" />
                            <Button type="submit" variant="ghost" size="icon" aria-label={t("tickets.addTime")}>
                              <Clock className="size-4" />
                            </Button>
                          </form>
                          <TicketDialog
                            properties={propertyOpts}
                            units={unitOpts}
                            contractors={contractorOpts}
                            users={userOpts}
                            ticket={{
                              id: tk.id,
                              title: tk.title,
                              description: tk.description,
                              category: tk.category,
                              priority: tk.priority,
                              status: tk.status,
                              propertyId: tk.propertyId,
                              buildingId: tk.buildingId,
                              unitId: tk.unitId,
                              contractorId: tk.contractorId,
                              assigneeId: tk.assigneeId,
                              dueDate: tk.dueDate,
                              reminderDate: tk.reminderDate,
                              visitAt: tk.visitAt,
                              hasReporter: !!tk.reporterId,
                            }}
                          />
                          <DeleteButton action={deleteTicket} id={tk.id} />
                        </div>
                      </TableCell>
                    </DataRow>
                  );
                })}
              </DataBody>
            </Table>
</DataTable>
          )}
        </CardContent>
      </Card>

      {/* Wartung */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-base">{t("tickets.maintenance")}</CardTitle>
          <MaintenanceDialog properties={propertyOpts} contractors={contractorOpts} />
        </CardHeader>
        <CardContent className="space-y-2">
          {maintenance.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("tickets.noMaintenance")}</p>
          ) : (
            maintenance.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2">
                <div className="text-sm">
                  <span className="font-medium">{m.title}</span>
                  <div className="text-xs text-muted-foreground">
                    {placeLabel(m)} · {t("tickets.nextDue")}: {date(m.nextDue, df)}
                    {m.nextDue < now && (
                      <Badge variant="destructive" className="ml-2">
                        {t("tickets.overdue")}
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <form action={advanceMaintenance}>
                    <input type="hidden" name="id" value={m.id} />
                    <Button type="submit" variant="ghost" size="sm">
                      {t("tickets.markNext")}
                    </Button>
                  </form>
                  <LinkedDocs link={`maintenance:${m.id}`} count={m._count.documents} preset={{ propertyId: m.propertyId, category: "PROTOKOLL" }} />
                  <MaintenanceDialog properties={propertyOpts} contractors={contractorOpts} contract={m} />
                  <DeleteButton action={deleteMaintenance} id={m.id} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
