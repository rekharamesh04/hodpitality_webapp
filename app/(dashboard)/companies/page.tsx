'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Plus, MoreHorizontal, Eye, Pencil, Trash2, Briefcase, UserPlus, Mail, Building2, CalendarClock, Hash, Fingerprint,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription,
} from '@/components/ui/sheet';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { SearchInput } from '@/components/common/SearchInput';
import { Pagination } from '@/components/common/Pagination';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { TableSkeleton } from '@/components/common/SkeletonLoader';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useCompanies, useCreateCompany, useUpdateCompany, useDeleteCompany, type CompanyHasRecords } from '@/hooks/useCompanies';
import { useResellers } from '@/hooks/useResellers';
import { useCreateStaff } from '@/hooks/useStaff';
import { emailInUseMessage, findEmailOwner } from '@/lib/email-owner';
import { useAuthStore } from '@/store';
import { SignInAccessCard } from '@/components/staff/SignInAccessCard';
import { getInitials, formatDate, isValidEmail, getFriendlyErrorMessage } from '@/lib/utils';
import type { CreateCompanyPayload, UpdateCompanyPayload } from '@/services/company.service';
import type { Company } from '@/types';
import {
  NEW_COMPANY_INDUSTRY, industryLabel, isIndustryAvailable, normalizeIndustry, type IndustrySlug,
} from '@/constants/industry';
import { useIndustries } from '@/hooks';

function getCompanyId(c: Company): string {
  return c.id ?? (c.PK ? c.PK.replace('COMPANY#', '') : '') ?? '';
}

interface FormState {
  name: string;
  email: string;
  resellerId: string;
  industry: IndustrySlug;
}
function emptyForm(): FormState {
  // Not 'other': that is the fallback for an unclassified tenant, and it is
  // not selectable, so opening the form on it would show a disabled value.
  return { name: '', email: '', resellerId: '', industry: NEW_COMPANY_INDUSTRY };
}
function toFormState(c: Company): FormState {
  return {
    name: c.name ?? '',
    email: c.email ?? '',
    resellerId: c.reseller_id ?? '',
    industry: normalizeIndustry(c.industry),
  };
}
type FieldErrors = Partial<Record<'name' | 'email', string>>;
function validate(form: FormState): FieldErrors {
  const errors: FieldErrors = {};
  if (!form.name.trim()) errors.name = 'Company name is required';
  if (form.email.trim() && !isValidEmail(form.email.trim())) errors.email = 'Enter a valid email address';
  return errors;
}

export default function CompaniesPage() {
  const { user } = useAuthStore();
  const role = user?.role;
  const isAdmin = role === 'super_admin';
  const isResellerAdmin = role === 'reseller';
  const isCompanyAdmin = role === 'company_admin';
  const canView = isAdmin || isResellerAdmin || isCompanyAdmin;

  if (!canView) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Companies</h1>
          <p className="text-muted-foreground">Manage organizations and tenant accounts.</p>
        </div>
        <ErrorState
          title="Access denied"
          message="Company management is restricted to admins, reseller admins, and company admins. Contact your platform administrator if you believe this is a mistake."
        />
      </div>
    );
  }

  return <CompaniesPageInner isAdmin={isAdmin} isResellerAdmin={isResellerAdmin} isCompanyAdmin={isCompanyAdmin} />;
}

function CompaniesPageInner({
  isAdmin, isResellerAdmin, isCompanyAdmin,
}: { isAdmin: boolean; isResellerAdmin: boolean; isCompanyAdmin: boolean }) {
  const canCreate = isAdmin || isResellerAdmin;
  const canSetIndustry = isAdmin || isResellerAdmin;
  const { options: industryOptions } = useIndustries();
  const canDelete = isAdmin || isResellerAdmin;
  const canInviteAdmin = isAdmin || isResellerAdmin;

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [viewing, setViewing] = useState<Company | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Company | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteCompany, setInviteCompany] = useState<Company | null>(null);
  const [inviteForm, setInviteForm] = useState({ name: '', email: '' });

  const { data: companies, isLoading, isError, error, refetch } = useCompanies();
  // Only admin can call GET /resellers — used to (a) resolve reseller_id → name for the
  // table/detail view and (b) populate the "assign to reseller" dropdown on create. One request,
  // not one per company.
  const { data: resellersData } = useResellers({ enabled: isAdmin });
  const resellerNameById = useMemo(() => {
    const map = new Map<string, string>();
    (resellersData ?? []).forEach((r) => map.set(r.id ?? r.PK?.replace('RESELLER#', '') ?? '', r.name));
    return map;
  }, [resellersData]);

  const createMutation = useCreateCompany();
  const updateMutation = useUpdateCompany();
  // A 409 means the company still holds records. That is a question for the
  // user, not an error: it is caught here and turned into a second prompt
  // that says what would go with it.
  const [hasRecords, setHasRecords] = useState<CompanyHasRecords | null>(null);
  const deleteMutation = useDeleteCompany({ onHasRecords: setHasRecords });
  const inviteStaff = useCreateStaff();

  const allCompanies = useMemo(() => companies ?? [], [companies]);
  const hasStatusData = useMemo(() => allCompanies.some((c) => !!c.status), [allCompanies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allCompanies;
    return allCompanies.filter((c) => c.name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q));
  }, [allCompanies, search]);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const pageItems = filtered.slice((page - 1) * limit, page * limit);

  function handleSearch(value: string) { setSearch(value); setPage(1); }

  function openCreate(industry?: IndustrySlug) {
    setEditing(null);
    setForm({ ...emptyForm(), ...(industry ? { industry } : {}) });
    setFieldErrors({});
    setFormOpen(true);
  }

  // `?action=add` (optionally `&industry=…`) opens the form — the platform overview's
  // "New organisation" buttons link here, from inside an industry's workspace.
  useEffect(() => {
    if (!canCreate) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('action') !== 'add') return;
    const industry = params.get('industry');
    openCreate(isIndustryAvailable(industry) ? (industry as IndustrySlug) : undefined);
    window.history.replaceState(null, '', window.location.pathname);
    // Read once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function openEdit(c: Company) {
    setEditing(c);
    setForm(toFormState(c));
    setFieldErrors({});
    setFormOpen(true);
  }
  function updateField<K extends keyof FormState>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    if (key in fieldErrors) setFieldErrors((e) => ({ ...e, [key]: undefined }) as FieldErrors);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (createMutation.isPending || updateMutation.isPending) return;
    const errors = validate(form);
    // One email, one login, one organisation: say so now rather than after the round trip.
    const owner = !errors.email && findEmailOwner(form.email, {
      companies: allCompanies, resellers: resellersData ?? [], exceptId: editing ? getCompanyId(editing) : undefined,
    });
    if (owner) errors.email = emailInUseMessage(owner);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    if (editing) {
      const payload: UpdateCompanyPayload = { name: form.name.trim(), email: form.email.trim() || undefined };
      // A company_admin cannot reclassify its own tenant, and the backend
      // refuses the attempt, so the field is only sent by someone who may set it.
      if (canSetIndustry && form.industry !== normalizeIndustry(editing.industry)) payload.industry = form.industry;
      updateMutation.mutate({ id: getCompanyId(editing), data: payload }, { onSuccess: () => setFormOpen(false) });
    } else {
      const payload: CreateCompanyPayload = { name: form.name.trim(), industry: form.industry };
      if (form.email.trim()) payload.email = form.email.trim();
      if (isAdmin && form.resellerId) payload.reseller_id = form.resellerId;
      createMutation.mutate(payload, { onSuccess: () => setFormOpen(false) });
    }
  }

  function handleDeleteConfirm() {
    if (!deleteTarget) return;
    deleteMutation.mutate(
      { id: getCompanyId(deleteTarget) },
      { onSuccess: () => setDeleteTarget(null) },
    );
  }

  function openInvite(c: Company) {
    setInviteCompany(c);
    setInviteForm({ name: '', email: '' });
    setInviteOpen(true);
  }
  function handleInviteSubmit() {
    if (!inviteCompany) return;
    inviteStaff.mutate(
      {
        name: inviteForm.name,
        email: inviteForm.email,
        role: 'company_admin',
        tenant_id: inviteCompany.tenant_id ?? getCompanyId(inviteCompany),
      },
      { onSuccess: () => setInviteOpen(false) }
    );
  }

  const isSubmitting = createMutation.isPending || updateMutation.isPending;
  const submitError = createMutation.error ?? updateMutation.error;
  // The backend's own check (it also sees staff and logins) lands on the email field.
  const emailInUse = (submitError as { response?: { data?: { code?: string } } } | null)?.response?.data?.code === 'EMAIL_IN_USE';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Companies</h1>
          <p className="text-muted-foreground">Manage organizations and tenant accounts.</p>
        </div>
        {canCreate && (
          <Button size="sm" onClick={() => openCreate()}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Add Company
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:max-w-md">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Total Companies</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{isLoading ? '—' : total}</p>
          </CardContent>
        </Card>
        {hasStatusData && (
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Active</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {isLoading ? '—' : allCompanies.filter((c) => c.status === 'active').length}
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      <Card className="overflow-hidden">
        {/* Toolbar: search sits on the list it filters */}
        <div className="border-b border-border bg-muted/40 p-3">
          <SearchInput placeholder="Search companies…" onSearch={handleSearch} className="max-w-sm" />
        </div>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6"><TableSkeleton rows={6} /></div>
          ) : isError ? (
            <div className="p-6">
              <ErrorState title="Unable to load companies" message={getFriendlyErrorMessage(error)} onRetry={() => refetch()} />
            </div>
          ) : pageItems.length === 0 ? (
            <div className="p-6">
              {search ? (
                <EmptyState icon={Briefcase} title="No companies found" description="Try a different search term." />
              ) : (
                <EmptyState
                  icon={Briefcase}
                  title="No companies yet"
                  description="Create your first company to get started."
                  action={canCreate ? { label: 'Add Company', onClick: () => openCreate() } : undefined}
                />
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Company</TableHead>
                    <TableHead className="hidden sm:table-cell">Email</TableHead>
                    <TableHead className="hidden lg:table-cell">Industry</TableHead>
                    {isAdmin && <TableHead className="hidden md:table-cell">Reseller</TableHead>}
                    {hasStatusData && <TableHead>Status</TableHead>}
                    <TableHead className="hidden md:table-cell">Created</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageItems.map((c) => {
                    const id = getCompanyId(c);
                    const resellerName = c.reseller_id ? resellerNameById.get(c.reseller_id) ?? c.reseller_id : '—';
                    return (
                      <TableRow key={id} className="cursor-pointer" onClick={() => setViewing(c)}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <Avatar className="h-8 w-8 shrink-0">
                              <AvatarFallback className="bg-primary/10 text-primary text-xs">
                                {c.name ? getInitials(c.name) : '?'}
                              </AvatarFallback>
                            </Avatar>
                            <p className="text-sm font-semibold truncate max-w-[200px]">{c.name || 'Unnamed'}</p>
                          </div>
                        </TableCell>
                        <TableCell className="hidden sm:table-cell text-sm truncate max-w-[200px]">{c.email || '—'}</TableCell>
                        <TableCell className="hidden lg:table-cell text-sm truncate max-w-[180px]">{industryLabel(c.industry)}</TableCell>
                        {isAdmin && (
                          <TableCell className="hidden md:table-cell text-sm truncate max-w-[160px]">{resellerName}</TableCell>
                        )}
                        {hasStatusData && (
                          <TableCell className="whitespace-nowrap"><StatusBadge status={c.status} /></TableCell>
                        )}
                        <TableCell className="hidden md:table-cell whitespace-nowrap text-sm text-muted-foreground">{formatDate(c.createdAt)}</TableCell>
                        <TableCell className="text-right" onClick={(evt) => evt.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${c.name}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem className="cursor-pointer" onClick={() => setViewing(c)}>
                                <Eye className="mr-2 h-4 w-4" /> View
                              </DropdownMenuItem>
                              <DropdownMenuItem className="cursor-pointer" onClick={() => openEdit(c)}>
                                <Pencil className="mr-2 h-4 w-4" /> Edit
                              </DropdownMenuItem>
                              {canInviteAdmin && (
                                <DropdownMenuItem className="cursor-pointer" onClick={() => openInvite(c)}>
                                  <UserPlus className="mr-2 h-4 w-4" /> Invite Admin
                                </DropdownMenuItem>
                              )}
                              {canDelete && (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem className="cursor-pointer text-destructive" onClick={() => setDeleteTarget(c)}>
                                    <Trash2 className="mr-2 h-4 w-4" /> Delete
                                  </DropdownMenuItem>
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
        {/* Paging sits on the panel's foot */}
        <div className="border-t border-border px-3 py-2.5 empty:hidden">
          {!isLoading && !isError && pageItems.length > 0 && (
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              pageSize={limit}
              total={total}
              onPageChange={setPage}
              onPageSizeChange={(l) => { setLimit(l); setPage(1); }}
            />
          )}
        </div>
      </Card>

      {/* Create / Edit */}
      <Dialog open={formOpen} onOpenChange={(v) => !isSubmitting && setFormOpen(v)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Company' : 'Add Company'}</DialogTitle>
            <DialogDescription>
              {editing ? 'Update this company’s details.' : 'Adds a company and, if an email is supplied, sends an admin invite.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} noValidate>
            <div className="grid gap-4 py-2">
              {submitError && (
                <Alert variant="destructive">
                  <AlertDescription>{getFriendlyErrorMessage(submitError, 'Unable to save company.')}</AlertDescription>
                </Alert>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="company-name">Company Name *</Label>
                <Input
                  id="company-name"
                  value={form.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder="Acme Hospitality"
                  aria-invalid={!!fieldErrors.name}
                  aria-describedby={fieldErrors.name ? 'company-name-error' : undefined}
                />
                {fieldErrors.name && <p id="company-name-error" className="text-xs text-destructive">{fieldErrors.name}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-email">Company Email</Label>
                <Input
                  id="company-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField('email', e.target.value)}
                  placeholder="admin@company.example"
                  aria-invalid={!!fieldErrors.email || emailInUse}
                  aria-describedby={fieldErrors.email ? 'company-email-error' : 'company-email-hint'}
                />
                {fieldErrors.email && <p id="company-email-error" className="text-xs text-destructive">{fieldErrors.email}</p>}
                {!editing && !fieldErrors.email && (
                  <p id="company-email-hint" className="text-xs text-muted-foreground">Sends a company admin invite to this address.</p>
                )}
              </div>
              {canSetIndustry && (
                <div className="space-y-1.5">
                  <Label htmlFor="company-industry">Industry</Label>
                  <Select value={form.industry} onValueChange={(v) => updateField('industry', v as IndustrySlug)}>
                    <SelectTrigger id="company-industry"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {industryOptions.map((o) => {
                        // An industry already saved on this company stays
                        // selectable even if it is not one of the built-out
                        // ones — otherwise editing anything else on an older
                        // company would silently force its industry to change.
                        const selectable = o.available || o.slug === form.industry;
                        return (
                          <SelectItem key={o.slug} value={o.slug} disabled={!selectable}>
                            <span className="flex w-full items-center justify-between gap-3">
                              {o.label}
                              {!o.available && (
                                <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                                  Coming soon
                                </span>
                              )}
                            </span>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Decides this company&rsquo;s daily workflow, its screens and what people, visits and places
                    are called. Choose Healthcare for a hospital or clinic.
                    {editing ? ' Changing it alters no records.' : ''}
                    {' '}Only industries with screens built for them can be chosen; the rest are
                    listed but not yet available.
                    {editing && !isIndustryAvailable(form.industry)
                      ? ' This company is on an industry that is not yet built out — it keeps working, but changing away from it cannot be undone here.'
                      : ''}
                  </p>
                </div>
              )}
              {!editing && isAdmin && (
                <div className="space-y-1.5">
                  <Label htmlFor="company-reseller">Assign to Reseller</Label>
                  <Select value={form.resellerId || undefined} onValueChange={(v) => updateField('resellerId', v)}>
                    <SelectTrigger id="company-reseller"><SelectValue placeholder="Unassigned (optional)" /></SelectTrigger>
                    <SelectContent>
                      {(resellersData ?? []).map((r) => (
                        <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)} disabled={isSubmitting}>Cancel</Button>
              <Button type="submit" loading={isSubmitting}>
                {isSubmitting ? 'Saving…' : editing ? 'Save Changes' : 'Create Company'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* View details */}
      <Sheet open={!!viewing} onOpenChange={(v) => !v && setViewing(null)}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{viewing?.name}</SheetTitle>
            <SheetDescription>Company details</SheetDescription>
          </SheetHeader>
          {viewing && (
            <div className="mt-6 space-y-5">
              <DetailRow icon={Mail} label="Email" value={viewing.email} />
              <DetailRow icon={Briefcase} label="Industry" value={industryLabel(viewing.industry)} />
              {isAdmin && (
                <DetailRow
                  icon={Building2}
                  label="Reseller"
                  value={viewing.reseller_id ? resellerNameById.get(viewing.reseller_id) ?? viewing.reseller_id : undefined}
                />
              )}
              {viewing.status && <DetailRow icon={Briefcase} label="Status" value={viewing.status} capitalize />}
              <DetailRow icon={CalendarClock} label="Created" value={formatDate(viewing.createdAt)} />

              {/* The company's own admin login has no staff row, so this is where it is looked after. */}
              {canInviteAdmin && viewing.email && (
                <>
                  <Separator />
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Admin sign-in</p>
                    <SignInAccessCard key={viewing.email} email={viewing.email} bare />
                  </div>
                </>
              )}

              <Separator />
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Technical Details</p>
                <div className="space-y-3">
                  <DetailRow icon={Hash} label="Company ID" value={getCompanyId(viewing)} mono />
                  <DetailRow icon={Fingerprint} label="Tenant ID" value={viewing.tenant_id} mono />
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Invite Admin */}
      <Dialog open={inviteOpen} onOpenChange={(v) => !inviteStaff.isPending && setInviteOpen(v)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Invite Admin</DialogTitle>
            <DialogDescription>Send a company admin invite for {inviteCompany?.name}.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="invite-name">Name</Label>
              <Input
                id="invite-name"
                value={inviteForm.name}
                onChange={(e) => setInviteForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="John Doe"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                type="email"
                value={inviteForm.email}
                onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="admin@company.example"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Role: <span className="font-medium text-foreground">Company Admin</span> · Tenant:{' '}
              <span className="font-mono text-foreground">{inviteCompany?.tenant_id ?? (inviteCompany ? getCompanyId(inviteCompany) : '')}</span>
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteOpen(false)} disabled={inviteStaff.isPending}>Cancel</Button>
            <Button
              onClick={handleInviteSubmit}
              loading={inviteStaff.isPending}
              disabled={!inviteForm.name.trim() || !isValidEmail(inviteForm.email.trim())}
            >
              {inviteStaff.isPending ? 'Sending…' : 'Send Invite'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
        title="Delete Company?"
        description="Are you sure you want to delete this company? This action cannot be undone."
        confirmLabel="Delete Company"
        confirmingLabel="Deleting…"
        destructive
        isConfirming={deleteMutation.isPending}
        onConfirm={handleDeleteConfirm}
      />

      {/* Asked only when the first delete came back saying the company is not empty. */}
      <ConfirmDialog
        open={!!hasRecords}
        onOpenChange={(v) => !v && setHasRecords(null)}
        title="Delete its records too?"
        description={
          hasRecords
            ? `${deleteTarget?.name ?? 'This company'} still has ${hasRecords.records} record${hasRecords.records === 1 ? '' : 's'}`
              + (Object.keys(hasRecords.breakdown).length
                  ? ` (${Object.entries(hasRecords.breakdown)
                        .map(([k, v]) => `${v} ${k.toLowerCase()}`)
                        .join(', ')})`
                  : '')
              + '. Deleting the company on its own would leave them stranded, so they will be removed with it. They are marked deleted rather than destroyed.'
            : ''
        }
        confirmLabel="Delete company and records"
        confirmingLabel="Deleting…"
        destructive
        isConfirming={deleteMutation.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMutation.mutate(
            { id: getCompanyId(deleteTarget), cascade: true },
            { onSuccess: () => { setHasRecords(null); setDeleteTarget(null); } },
          );
        }}
      />
    </div>
  );
}

function DetailRow({
  icon: Icon, label, value, mono, capitalize,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value?: string;
  mono?: boolean;
  capitalize?: boolean;
}) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
        <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className={`text-sm font-medium break-words ${mono ? 'font-mono text-xs' : ''} ${capitalize ? 'capitalize' : ''}`}>{value}</p>
      </div>
    </div>
  );
}
