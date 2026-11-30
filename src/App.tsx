import React, { useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Home,
  Sprout,
  Camera,
  MessageSquare,
  Wheat,
  Mic,
  LogOut,
  Bell,
  ShieldAlert,
  Stethoscope,
  Settings,
  CheckCircle2,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './lib/firebase';
import {
  EGYPT_REGIONS,
  ROLE_LABELS,
  emailToInviteId,
  type ActivityLog,
  type AppNotification,
  type ConsultationTicket,
  type CropCatalogItem,
  type DiseaseDiagnosis,
  type ExpenseRecord,
  type Farm,
  type FarmActivity,
  type HarvestRecord,
  type OutbreakAlert,
  type Plot,
  type RoleInvite,
  type UserProfile,
  type UserRole,
} from './types/ghars';
import { syncOfflineQueue } from './lib/offlineQueue';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingAuthView } from './components/LandingAuthView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { FarmerWorkspace, type FarmerTab } from './components/FarmerWorkspace';
import { EngineerWorkspace } from './components/EngineerWorkspace';
import { AuthorityWorkspace } from './components/AuthorityWorkspace';
import { AdminWorkspace } from './components/AdminWorkspace';
import { VoiceAssistantDrawer } from './components/VoiceAssistantDrawer';

const BOOTSTRAP_ADMIN_EMAIL = 'romysaa.mohamed.qotb@gmail.com';

function GharsAppInner() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [portalHintRole, setPortalHintRole] = useState<UserRole>('farmer');
  const [verifiedInviteRole, setVerifiedInviteRole] = useState<UserRole | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Onboarding fields
  const [obName, setObName] = useState('');
  const [obPhone, setObPhone] = useState('');
  const [obRegion, setObRegion] = useState(EGYPT_REGIONS[0]);

  // UI navigation
  const [farmerTab, setFarmerTab] = useState<FarmerTab>('overview');
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  // Live Firestore collections (strictly populated per role)
  const [cropsCatalog, setCropsCatalog] = useState<CropCatalogItem[]>([]);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [activities, setActivities] = useState<FarmActivity[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [diagnoses, setDiagnoses] = useState<DiseaseDiagnosis[]>([]);
  const [allDiagnoses, setAllDiagnoses] = useState<DiseaseDiagnosis[]>([]);
  const [consultations, setConsultations] = useState<ConsultationTicket[]>([]);
  const [outbreakAlerts, setOutbreakAlerts] = useState<OutbreakAlert[]>([]);
  const [harvests, setHarvests] = useState<HarvestRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [roleInvites, setRoleInvites] = useState<RoleInvite[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);

  const clearRoleData = () => {
    setCropsCatalog([]);
    setFarms([]);
    setPlots([]);
    setActivities([]);
    setExpenses([]);
    setDiagnoses([]);
    setAllDiagnoses([]);
    setConsultations([]);
    setOutbreakAlerts([]);
    setHarvests([]);
    setNotifications([]);
    setAllUsers([]);
    setRoleInvites([]);
    setActivityLogs([]);
  };

  // 1. Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (!user) {
        setProfile(null);
        setNeedsOnboarding(false);
        setVerifiedInviteRole(null);
        clearRoleData();
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const p = snap.data() as UserProfile;
          setProfile(p);
          setNeedsOnboarding(false);
          setVerifiedInviteRole(null);
        } else {
          let invitedRole: UserRole | null = null;
          let prefillName = user.displayName || 'مستخدم غرس';
          let prefillRegion = EGYPT_REGIONS[0];

          const isBootstrapAdmin =
            user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() && user.emailVerified;
          if (isBootstrapAdmin) {
            invitedRole = 'admin';
          } else if (user.email && user.emailVerified) {
            try {
              const inviteSnap = await getDoc(doc(db, 'roleInvites', emailToInviteId(user.email)));
              if (inviteSnap.exists()) {
                const inv = inviteSnap.data() as RoleInvite;
                if (inv.email.toLowerCase() === user.email.toLowerCase()) {
                  invitedRole = inv.role;
                  if (inv.displayName) prefillName = inv.displayName;
                  if (inv.region) prefillRegion = inv.region;
                }
              }
            } catch {
              // No pre-assigned invite found; defaults to farmer
            }
          }

          setVerifiedInviteRole(invitedRole);
          setObName(prefillName);
          setObRegion(prefillRegion);
          setNeedsOnboarding(true);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  // 2. Auto-sync offline queue when connectivity returns (Farmer only)
  useEffect(() => {
    if (!profile || profile.role !== 'farmer') return;
    const handleOnline = () => {
      syncOfflineQueue(profile.uid);
    };
    window.addEventListener('online', handleOnline);
    if (navigator.onLine) {
      syncOfflineQueue(profile.uid);
    }
    return () => window.removeEventListener('online', handleOnline);
  }, [profile]);

  // 3. Strict Role-Gated Firestore Listeners
  useEffect(() => {
    if (!authReady || !fbUser || !profile) return;

    const unsubs: Array<() => void> = [];
    const uid = fbUser.uid;
    const role = profile.role;

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('targetUserId', 'in', [uid, 'ALL'])),
        (snap) => setNotifications(snap.docs.map((d) => d.data() as AppNotification)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    if (role === 'farmer') {
      unsubs.push(
        onSnapshot(
          collection(db, 'cropsCatalog'),
          (snap) => setCropsCatalog(snap.docs.map((d) => d.data() as CropCatalogItem)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'cropsCatalog')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'farms'), where('ownerId', '==', uid)),
          (snap) => setFarms(snap.docs.map((d) => d.data() as Farm)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'farms')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'plots'), where('ownerId', '==', uid)),
          (snap) => setPlots(snap.docs.map((d) => d.data() as Plot)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'plots')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'activities'), where('ownerId', '==', uid)),
          (snap) => setActivities(snap.docs.map((d) => d.data() as FarmActivity)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'activities')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'expenses'), where('ownerId', '==', uid)),
          (snap) => setExpenses(snap.docs.map((d) => d.data() as ExpenseRecord)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'diagnoses'), where('ownerId', '==', uid)),
          (snap) => setDiagnoses(snap.docs.map((d) => d.data() as DiseaseDiagnosis)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'diagnoses')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'harvests'), where('ownerId', '==', uid)),
          (snap) => setHarvests(snap.docs.map((d) => d.data() as HarvestRecord)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'harvests')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'consultations'), where('ownerId', '==', uid)),
          (snap) => setConsultations(snap.docs.map((d) => d.data() as ConsultationTicket)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'consultations')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'outbreakAlerts'), where('status', '==', 'approved')),
          (snap) => setOutbreakAlerts(snap.docs.map((d) => d.data() as OutbreakAlert)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'outbreakAlerts')
        )
      );
    }

    if (role === 'engineer') {
      unsubs.push(
        onSnapshot(
          collection(db, 'consultations'),
          (snap) => setConsultations(snap.docs.map((d) => d.data() as ConsultationTicket)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'consultations')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'diagnoses'),
          (snap) => setAllDiagnoses(snap.docs.map((d) => d.data() as DiseaseDiagnosis)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'diagnoses')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'outbreakAlerts'),
          (snap) => setOutbreakAlerts(snap.docs.map((d) => d.data() as OutbreakAlert)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'outbreakAlerts')
        )
      );
    }

    if (role === 'authority') {
      unsubs.push(
        onSnapshot(
          collection(db, 'diagnoses'),
          (snap) => setAllDiagnoses(snap.docs.map((d) => d.data() as DiseaseDiagnosis)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'diagnoses')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'outbreakAlerts'),
          (snap) => setOutbreakAlerts(snap.docs.map((d) => d.data() as OutbreakAlert)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'outbreakAlerts')
        )
      );
    }

    if (role === 'admin') {
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => setAllUsers(snap.docs.map((d) => d.data() as UserProfile)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'roleInvites'),
          (snap) => setRoleInvites(snap.docs.map((d) => d.data() as RoleInvite)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'roleInvites')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'cropsCatalog'),
          (snap) => setCropsCatalog(snap.docs.map((d) => d.data() as CropCatalogItem)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'cropsCatalog')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'activityLogs'),
          (snap) => setActivityLogs(snap.docs.map((d) => d.data() as ActivityLog)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'diagnoses'),
          (snap) => setAllDiagnoses(snap.docs.map((d) => d.data() as DiseaseDiagnosis)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'diagnoses')
        )
      );
      unsubs.push(
        onSnapshot(
          collection(db, 'outbreakAlerts'),
          (snap) => setOutbreakAlerts(snap.docs.map((d) => d.data() as OutbreakAlert)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'outbreakAlerts')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, fbUser, profile]);

  const handleGoogleSignIn = async (selectedHint: UserRole) => {
    setPortalHintRole(selectedHint);
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbUser || !obName.trim()) return;

    const isAdminEmail =
      fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() && fbUser.emailVerified;
    let role: UserRole = isAdminEmail ? 'admin' : 'farmer';

    if (!isAdminEmail && fbUser.email && fbUser.emailVerified) {
      try {
        const inviteSnap = await getDoc(doc(db, 'roleInvites', emailToInviteId(fbUser.email)));
        if (inviteSnap.exists()) {
          const inv = inviteSnap.data() as RoleInvite;
          if (inv.email.toLowerCase() === fbUser.email.toLowerCase()) {
            role = inv.role;
          }
        }
      } catch {
        // Default to farmer if no invite
      }
    }

    const newProfile: UserProfile = {
      uid: fbUser.uid,
      displayName: obName.trim().slice(0, 100),
      email: fbUser.email || '',
      phone: obPhone.trim().slice(0, 30),
      region: obRegion,
      role,
    };

    try {
      await setDoc(doc(db, 'users', fbUser.uid), {
        ...newProfile,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setProfile(newProfile);
      setNeedsOnboarding(false);
      setVerifiedInviteRole(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${fbUser.uid}`);
    }
  };

  const handleMarkNotificationRead = async (notif: AppNotification) => {
    if (!profile || notif.read || notif.targetUserId !== profile.uid) return;
    try {
      await updateDoc(doc(db, 'notifications', notif.id), { read: true });
    } catch {
      // Non-blocking notification read ack
    }
  };

  const handleSignOut = async () => {
    clearRoleData();
    await signOut(auth);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#090F0C] flex items-center justify-center p-6" dir="rtl">
        <div className="text-center space-y-2">
          <div className="font-display text-3xl font-extrabold text-[#F2F5F3]">غرس</div>
          <p className="text-xs text-[#7D9185]">جاري التحضير...</p>
        </div>
      </div>
    );
  }

  if (!fbUser) {
    return (
      <LandingAuthView
        onSignIn={handleGoogleSignIn}
        isLoading={authLoading}
        authError={authError}
      />
    );
  }

  if (needsOnboarding) {
    const resolvedOnboardingRole: UserRole = verifiedInviteRole || 'farmer';
    const showMissingInviteNote =
      !verifiedInviteRole && (portalHintRole === 'engineer' || portalHintRole === 'authority' || portalHintRole === 'admin');

    return (
      <div className="min-h-screen bg-[#090F0C] flex items-center justify-center p-4" dir="rtl">
        <form
          onSubmit={handleCompleteOnboarding}
          className="w-full max-w-md bg-[#111A15] border border-[#1F3027] rounded-3xl p-6 sm:p-8 space-y-5"
        >
          <div className="space-y-1.5">
            <div className="font-display text-2xl font-extrabold text-[#F2F5F3]">إعداد حسابك في غرس</div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#4ADE80]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>الصلاحية المفعلة لهذا البريد: {ROLE_LABELS[resolvedOnboardingRole]}</span>
            </div>
            {showMissingInviteNote && (
              <p className="text-xs text-[#F5B74F] bg-[#291F0D] border border-[#4F3B17] rounded-xl p-3 leading-relaxed">
                بريدك ({fbUser.email}) غير مسجل مسبقاً كـ «{ROLE_LABELS[portalHintRole]}» في دعوات الإدارة، لذلك سيفتح الحساب كمزارع ويمكن لمدير النظام تحديث الصلاحية لاحقاً.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#B2C2B8] mb-1">الاسم</label>
              <input
                type="text"
                required
                value={obName}
                onChange={(e) => setObName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#2B4035] text-sm bg-[#16221C] text-[#F2F5F3]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#B2C2B8] mb-1">رقم الهاتف</label>
              <input
                type="tel"
                value={obPhone}
                onChange={(e) => setObPhone(e.target.value)}
                placeholder="01000000000"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#2B4035] text-sm tabular-nums bg-[#16221C] text-[#F2F5F3]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#B2C2B8] mb-1">المحافظة</label>
              <select
                value={obRegion}
                onChange={(e) => setObRegion(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#2B4035] text-sm bg-[#16221C] text-[#F2F5F3]"
              >
                {EGYPT_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-[#1B7F52] text-white text-sm font-semibold hover:bg-[#229662] transition-colors"
          >
            دخول إلى لوحة {ROLE_LABELS[resolvedOnboardingRole]}
          </button>
        </form>
      </div>
    );
  }

  if (!profile) return null;

  const farmerTabs: Array<{ id: FarmerTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'الرئيسية', icon: <Home className="w-5 h-5" /> },
    { id: 'farms', label: 'المزرعة', icon: <Sprout className="w-5 h-5" /> },
    { id: 'diagnose', label: 'الفحص', icon: <Camera className="w-5 h-5" /> },
    { id: 'consultations', label: 'استشارة', icon: <MessageSquare className="w-5 h-5" /> },
    { id: 'harvest', label: 'الحصاد', icon: <Wheat className="w-5 h-5" /> },
  ];

  const approvedAlerts = outbreakAlerts.filter((a) => a.status === 'approved');
  const unreadNotifs = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-[#090F0C] text-[#F2F5F3] flex flex-col lg:flex-row" dir="rtl">
      {/* Desktop Obsidian Sidebar Rail */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-[#0D1511] border-l border-[#1F3027] text-[#F2F5F3] p-5 justify-between shrink-0 sticky top-0 h-screen">
        <div className="space-y-6">
          <div className="space-y-1 pb-4 border-b border-[#1F3027]">
            <div className="font-display text-2xl font-extrabold tracking-tight text-[#F2F5F3]">غرس</div>
            <div className="text-xs text-[#7D9185] truncate">
              {profile.displayName} · {ROLE_LABELS[profile.role]}
            </div>
          </div>

          {profile.role === 'farmer' && (
            <nav className="space-y-1.5">
              {farmerTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFarmerTab(t.id)}
                  className={`w-full flex items-center gap-3 min-h-[44px] px-3.5 rounded-xl text-sm transition-colors ${
                    farmerTab === t.id
                      ? 'bg-[#1B7F52] text-white font-bold'
                      : 'text-[#B2C2B8] hover:bg-[#16221C] hover:text-[#F2F5F3] font-medium'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </nav>
          )}

          {profile.role === 'engineer' && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#16221C] border border-[#1F3027] text-[#F2F5F3] text-sm font-bold">
              <Stethoscope className="w-5 h-5 shrink-0 text-[#4ADE80]" />
              <span>بوابة المهندس الزراعي</span>
            </div>
          )}

          {profile.role === 'authority' && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#16221C] border border-[#1F3027] text-[#F2F5F3] text-sm font-bold">
              <ShieldAlert className="w-5 h-5 shrink-0 text-[#E09F3E]" />
              <span>بوابة الرقابة الزراعية</span>
            </div>
          )}

          {profile.role === 'admin' && (
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#16221C] border border-[#1F3027] text-[#F2F5F3] text-sm font-bold">
              <Settings className="w-5 h-5 shrink-0 text-[#4ADE80]" />
              <span>إدارة النظام</span>
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-4 border-t border-[#1F3027]">
          {profile.role === 'farmer' && (
            <button
              type="button"
              onClick={() => setVoiceOpen(true)}
              className="w-full min-h-[44px] px-4 rounded-xl bg-[#E09F3E] text-[#090F0C] text-sm font-bold hover:bg-[#ECA844] flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
            >
              <Mic className="w-4 h-4" />
              المساعد الصوتي
            </button>
          )}
          <PWAInstallButton variant="dark" />
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full min-h-[42px] px-4 rounded-xl border border-[#2B4035] text-[#B2C2B8] text-xs sm:text-sm font-medium hover:bg-[#16221C] hover:text-[#F2F5F3] flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
          >
            <LogOut className="w-4 h-4" />
            تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-10">
        {profile.role === 'farmer' && (
          <OfflineIndicator onSyncClick={() => syncOfflineQueue(profile.uid)} />
        )}

        {/* Compact Top Header */}
        <header className="sticky top-0 z-30 bg-[#090F0C]/90 backdrop-blur-md border-b border-[#1F3027] h-14 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="lg:hidden font-display text-lg font-extrabold text-[#F2F5F3] shrink-0">غرس</span>
            <span className="text-sm font-bold text-[#F2F5F3] truncate">
              {profile.role === 'farmer'
                ? farmerTabs.find((t) => t.id === farmerTab)?.label
                : ROLE_LABELS[profile.role]}
            </span>
            <span className="hidden sm:inline text-xs text-[#7D9185] truncate">
              · {profile.displayName} ({ROLE_LABELS[profile.role]})
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="lg:hidden">
              <PWAInstallButton variant="subtle" />
            </div>

            {profile.role === 'farmer' && (
              <button
                type="button"
                onClick={() => setVoiceOpen(true)}
                aria-label="المساعد الصوتي"
                className="lg:hidden min-h-[40px] px-3 rounded-xl bg-[#E09F3E] text-[#090F0C] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Mic className="w-4 h-4" />
                اسأل غرس
              </button>
            )}

            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label="الإشعارات"
              className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#2B4035] bg-[#111A15] text-[#F2F5F3] hover:bg-[#16221C]"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifs}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="تسجيل الخروج"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#2B4035] bg-[#111A15] text-[#F2F5F3] hover:bg-[#16221C]"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Notifications Popover */}
        {notifOpen && (
          <div className="mx-4 sm:mx-8 mt-4 bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#F2F5F3]">التنبيهات ({notifications.length})</h3>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="text-xs text-[#7D9185] hover:text-[#F2F5F3]"
              >
                إغلاق
              </button>
            </div>
            {notifications.length === 0 ? (
              <p className="text-xs text-[#7D9185]">لا توجد تنبيهات.</p>
            ) : (
              <div className="divide-y divide-[#1F3027] max-h-60 overflow-y-auto">
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleMarkNotificationRead(n)}
                    className={`w-full text-right py-2.5 text-xs space-y-0.5 block ${
                      n.read ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="font-bold text-[#F2F5F3]">{n.title}</div>
                    <div className="text-[#B2C2B8]">{n.message}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <main className="max-w-6xl w-full mx-auto px-4 sm:px-8 py-6">
          {profile.role === 'farmer' && (
            <FarmerWorkspace
              profile={profile}
              activeTab={farmerTab}
              setActiveTab={setFarmerTab}
              cropsCatalog={cropsCatalog}
              farms={farms}
              plots={plots}
              activities={activities}
              expenses={expenses}
              diagnoses={diagnoses}
              consultations={consultations}
              approvedAlerts={approvedAlerts}
              harvests={harvests}
            />
          )}

          {profile.role === 'engineer' && (
            <EngineerWorkspace
              profile={profile}
              consultations={consultations}
              diagnoses={allDiagnoses}
              outbreakAlerts={outbreakAlerts}
            />
          )}

          {profile.role === 'authority' && (
            <AuthorityWorkspace
              profile={profile}
              diagnoses={allDiagnoses}
              outbreakAlerts={outbreakAlerts}
            />
          )}

          {profile.role === 'admin' && (
            <AdminWorkspace
              profile={profile}
              users={allUsers}
              roleInvites={roleInvites}
              cropsCatalog={cropsCatalog}
              activityLogs={activityLogs}
              totalDiagnosesCount={allDiagnoses.length}
              totalAlertsCount={outbreakAlerts.length}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Dock (Farmer only) */}
      {profile.role === 'farmer' && (
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0D1511]/95 backdrop-blur-md border-t border-[#1F3027] pb-safe">
          <div className="grid grid-cols-5 h-16 items-center">
            {farmerTabs.map((t) => {
              const active = farmerTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFarmerTab(t.id)}
                  className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium transition-colors ${
                    active ? 'text-[#4ADE80] font-bold' : 'text-[#7D9185]'
                  }`}
                >
                  {t.icon}
                  <span className="mt-1 whitespace-nowrap">{t.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {profile.role === 'farmer' && (
        <VoiceAssistantDrawer
          isOpen={voiceOpen}
          onClose={() => setVoiceOpen(false)}
          region={profile.region}
          crops={plots.map((p) => p.cropName)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GharsAppInner />
    </ErrorBoundary>
  );
}
