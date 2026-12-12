'use client';

import { useEffect, useRef, useState } from 'react';
import { Settings, Building2, Bell, Shield } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/store';
import { canManageStaff, roleLabel } from '@/constants/roles';
import { useTerminology } from '@/hooks';
import { BillingSettingsCard } from '@/components/settings/BillingSettingsCard';
import { IntakeSettingsCard } from '@/components/settings/IntakeSettingsCard';
import { HotelCheckinSettingsCard } from '@/components/settings/HotelCheckinSettingsCard';
import { TimezoneSettingsCard } from '@/components/settings/TimezoneSettingsCard';
import { ApprovedNetworksCard } from '@/components/settings/ApprovedNetworksCard';
import { ZocdocSettingsCard } from '@/components/integrations/ZocdocSettingsCard';
import { isClinicalIndustry } from '@/lib/clinical';
import {
  useSettingsProfile,
  useUpdateProfile,
  useUpdateOrganisation,
  useUpdateNotificationPrefs,
  useChangePassword,
  useMfaStatus,
} from '@/hooks/useSettings';
import { TwoFactorCard } from '@/components/settings/TwoFactorCard';
import { usePlatformMode } from '@/store/platform-scope-store';
import { passwordProblem, PASSWORD_HINT } from '@/lib/password-rules';

export default function SettingsPage() {
  const t = useTerminology();
  const industry = t.slug;
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  // Organisation settings belong to the whole hospital — admins only (the backend enforces this too).
  // Organisation settings belong to one organisation: a super admin or reseller opens it first.
  const platformMode = usePlatformMode();
  const canEditOrg = canManageStaff(user?.role) && !platformMode;
  // ?tab=organization opens a tab directly (the dashboard's timezone reminder links there).
  const [tab, setTab] = useState('general');
  // ?mfa=required: sent here because administrators must turn on two-factor first.
  const [mfaRequired, setMfaRequired] = useState(false);
  useEffect(() => {
    setMfaRequired(new URLSearchParams(window.location.search).get('mfa') === 'required');
  }, []);
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    if (wanted && (wanted !== 'organization' || canEditOrg)) setTab(wanted);
  }, [canEditOrg]);
  // Leaving an organisation while on its tab returns to General rather than an empty tab.
  useEffect(() => {
    if (!canEditOrg && tab === 'organization') setTab('general');
  }, [canEditOrg, tab]);

  // ── Profile ──────────────────────────────────────────────────────────────
  const profileQuery = useSettingsProfile();
  const updateProfile = useUpdateProfile();
  const [profile, setProfile] = useState({
    name:  user?.name  ?? '',
    email: user?.email ?? '',
    phone: user?.phone ?? '',
  });
  const profileDirty = useRef(false);

  // Prefer the server's copy of the profile over the one cached at login — unless the user
  // has already started editing, in which case their input wins.
  useEffect(() => {
    const raw = profileQuery.data as unknown as Record<string, any> | undefined;
    const remote = raw?.user ?? raw?.profile ?? raw;
    if (!remote || profileDirty.current) return;
    setProfile((p) => ({
      name:  remote.name  ?? p.name,
      email: remote.email ?? p.email,
      phone: remote.phone ?? p.phone,
    }));
  }, [profileQuery.data]);

  function editProfile(field: keyof typeof profile, value: string) {
    profileDirty.current = true;
    setProfile((p) => ({ ...p, [field]: value }));
  }

  function handleProfileSave() {
    if (!profile.name.trim()) return;
    updateProfile.mutate(profile, {
      onSuccess: () => {
        profileDirty.current = false;
        // Keep the header/avatar in sync without requiring a fresh login.
        if (user) setUser({ ...user, ...profile });
      },
    });
  }

  // ── Organisation ─────────────────────────────────────────────────────────
  const updateOrg = useUpdateOrganisation();
  const [org, setOrg] = useState({ name: '', email: '', phone: '', address: '' });

  function handleOrgSave() {
    updateOrg.mutate(org);
  }

  // ── Notification prefs ───────────────────────────────────────────────────
  const updateNotifPrefs = useUpdateNotificationPrefs();
  const [notifPrefs, setNotifPrefs] = useState({ email: true, push: true, sms: false });

  function handleNotifPrefsSave() {
    updateNotifPrefs.mutate(notifPrefs);
  }

  // ── Password ─────────────────────────────────────────────────────────────
  const changePassword = useChangePassword();
  // With two-factor on, the backend signs in again to change the password, so it needs a code too.
  const mfaOn = !!useMfaStatus().data?.mfaEnabled;
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirm: '', mfaCode: '' });
  const [pwError, setPwError] = useState('');

  function handlePasswordSave() {
    setPwError('');
    if (!pwForm.currentPassword || !pwForm.newPassword) {
      return setPwError('All password fields are required.');
    }
    const problem = passwordProblem(pwForm.newPassword);
    if (problem) {
      return setPwError(`New password: ${problem}`);
    }
    if (pwForm.newPassword === pwForm.currentPassword) {
      return setPwError('New password must be different from your current password.');
    }
    if (pwForm.newPassword !== pwForm.confirm) {
      return setPwError('New passwords do not match.');
    }
    if (mfaOn && !/^\d{6}$/.test(pwForm.mfaCode)) {
      return setPwError('Enter the 6-digit code from your authenticator app.');
    }
    changePassword.mutate(
      {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
        ...(mfaOn ? { mfaCode: pwForm.mfaCode } : {}),
      },
      { onSuccess: () => setPwForm({ currentPassword: '', newPassword: '', confirm: '', mfaCode: '' }) }
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
          <p className="text-muted-foreground">Manage your application settings and preferences</p>
        </div>
        {user?.role && <Badge variant="outline">{roleLabel(user.role, industry)}</Badge>}
      </div>

      <Tabs value={tab} onValueChange={setTab} className="space-y-6">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="general"><Settings className="mr-1.5 h-3.5 w-3.5" />General</TabsTrigger>
          {canEditOrg && <TabsTrigger value="organization"><Building2 className="mr-1.5 h-3.5 w-3.5" />Organization</TabsTrigger>}
          <TabsTrigger value="notifications"><Bell className="mr-1.5 h-3.5 w-3.5" />Notifications</TabsTrigger>
          <TabsTrigger value="security"><Shield className="mr-1.5 h-3.5 w-3.5" />Security</TabsTrigger>
        </TabsList>

        {/* ── General / Profile ── */}
        <TabsContent value="general" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Profile Settings</CardTitle>
              <CardDescription>Update your personal information</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="name">Full Name</Label>
                  <Input
                    id="name"
                    value={profile.name}
                    onChange={(e) => editProfile('name', e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={profile.email}
                    onChange={(e) => editProfile('email', e.target.value)}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone</Label>
                  <Input
                    id="phone"
                    placeholder="+1 (555) 000-0000"
                    value={profile.phone}
                    onChange={(e) => editProfile('phone', e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="role">Role</Label>
                  <Input id="role" value={user?.role ? roleLabel(user.role, industry) : ''} disabled />
                </div>
              </div>
              <Button onClick={handleProfileSave} loading={updateProfile.isPending} disabled={!profile.name.trim()}>
                {updateProfile.isPending ? 'Saving…' : 'Save Changes'}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Organization ── */}
        <TabsContent value="organization" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Organization Details</CardTitle>
              <CardDescription>Manage your organization information</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="org-industry">Industry</Label>
                <Input id="org-industry" value={t.label} disabled />
                <p className="text-xs text-muted-foreground">
                  Decides what this account calls {t.person.many.toLowerCase()}, {t.visit.many.toLowerCase()} and{' '}
                  {t.place.many.toLowerCase()}. Ask your account manager to change it.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="org-name">Organization Name</Label>
                <Input
                  id="org-name"
                  placeholder="EntryFlow Corp"
                  value={org.name}
                  onChange={(e) => setOrg((p) => ({ ...p, name: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="org-email">Organization Email</Label>
                <Input
                  id="org-email"
                  type="email"
                  placeholder="info@entryflow.com"
                  value={org.email}
                  onChange={(e) => setOrg((p) => ({ ...p, email: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="org-phone">Phone Number</Label>
                <Input
                  id="org-phone"
                  placeholder="+1 (555) 000-0000"
                  value={org.phone}
                  onChange={(e) => setOrg((p) => ({ ...p, phone: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="org-address">Address</Label>
                <Input
                  id="org-address"
                  placeholder="123 Business St, City, State 12345"
                  value={org.address}
                  onChange={(e) => setOrg((p) => ({ ...p, address: e.target.value }))}
                />
              </div>
              <Button onClick={handleOrgSave} loading={updateOrg.isPending}>
                {updateOrg.isPending ? 'Saving…' : 'Update Organization'}
              </Button>
            </CardContent>
          </Card>
          <TimezoneSettingsCard />
          <ApprovedNetworksCard />
          <BillingSettingsCard />
          {t.slug === 'healthcare' && <IntakeSettingsCard />}
          {t.slug === 'hospitality' && <HotelCheckinSettingsCard />}
          {isClinicalIndustry(t.slug) && <ZocdocSettingsCard />}
        </TabsContent>

        {/* ── Notification Preferences ── */}
        <TabsContent value="notifications" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Notification Preferences</CardTitle>
              <CardDescription>Configure how you receive notifications</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {([
                { key: 'email', label: 'Email Notifications',  desc: 'Receive notifications via email'           },
                { key: 'push',  label: 'Push Notifications',   desc: 'Receive browser push notifications'        },
                { key: 'sms',   label: 'SMS Notifications',    desc: 'Receive notifications via text message'    },
              ] as { key: keyof typeof notifPrefs; label: string; desc: string }[]).map((item, i) => (
                <div key={item.key}>
                  {i > 0 && <Separator className="mb-4" />}
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label htmlFor={`notif-${item.key}`}>{item.label}</Label>
                      <p className="text-sm text-muted-foreground">{item.desc}</p>
                    </div>
                    <Switch
                      id={`notif-${item.key}`}
                      checked={notifPrefs[item.key]}
                      onCheckedChange={(v) => setNotifPrefs((p) => ({ ...p, [item.key]: v }))}
                    />
                  </div>
                </div>
              ))}
              <Separator />
              <Button onClick={handleNotifPrefsSave} loading={updateNotifPrefs.isPending}>
                {updateNotifPrefs.isPending ? 'Saving…' : 'Save Preferences'}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Security / Password ── */}
        <TabsContent value="security" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Change Password</CardTitle>
              <CardDescription>Update your password to keep your account secure</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="pw-current">Current Password</Label>
                <PasswordInput
                  id="pw-current"
                  autoComplete="current-password"
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pw-new">New Password</Label>
                <PasswordInput
                  id="pw-new"
                  autoComplete="new-password"
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="pw-confirm">Confirm New Password</Label>
                <PasswordInput
                  id="pw-confirm"
                  autoComplete="new-password"
                  value={pwForm.confirm}
                  onChange={(e) => setPwForm((p) => ({ ...p, confirm: e.target.value }))}
                />
              </div>
              {mfaOn && (
                <div className="space-y-2">
                  <Label htmlFor="pw-mfa">Authenticator code</Label>
                  <Input
                    id="pw-mfa"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="123456"
                    className="max-w-[10rem] tracking-[0.3em]"
                    value={pwForm.mfaCode}
                    onChange={(e) => setPwForm((p) => ({ ...p, mfaCode: e.target.value.replace(/\D/g, '') }))}
                  />
                </div>
              )}
              <p className="text-xs text-muted-foreground">{PASSWORD_HINT}</p>
              {pwError && <p role="alert" className="text-sm text-destructive">{pwError}</p>}
              <Button onClick={handlePasswordSave} loading={changePassword.isPending}>
                {changePassword.isPending ? 'Updating…' : 'Update Password'}
              </Button>
            </CardContent>
          </Card>
          {mfaRequired && (
            <div role="alert" className="rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm">
              <p className="font-semibold">Two-factor authentication is required for administrator accounts.</p>
              <p className="mt-1 text-muted-foreground">
                Turn it on below to continue using EntryFlow. You will need an authenticator app such as Microsoft
                Authenticator or Google Authenticator.
              </p>
            </div>
          )}
          <TwoFactorCard />
        </TabsContent>
      </Tabs>
    </div>
  );
}
