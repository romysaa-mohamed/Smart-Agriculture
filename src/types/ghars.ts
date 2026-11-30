export type UserRole = 'farmer' | 'engineer' | 'authority' | 'admin';

export type CropSeason = 'winter' | 'summer' | 'nili' | 'perennial';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  region: string;
  role: UserRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CropCatalogItem {
  id: string;
  nameAr: string;
  nameEn: string;
  season: CropSeason;
  growthDays: number;
  waterNeedMm: number;
  optimalMoistureMin: number;
  optimalMoistureMax: number;
  guidelinesAr: string;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Farm {
  id: string;
  ownerId: string;
  name: string;
  region: string;
  totalAreaFeddan: number;
  clientMutationId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Plot {
  id: string;
  farmId: string;
  ownerId: string;
  name: string;
  region: string;
  areaFeddan: number;
  cropId: string;
  cropName: string;
  plantingDate: string;
  season: CropSeason;
  soilMoisture: number;
  equipmentOnline: boolean;
  status: 'active' | 'harvested';
  clientMutationId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FarmActivity {
  id: string;
  plotId: string;
  ownerId: string;
  type: 'planting' | 'irrigation' | 'fertilization' | 'inspection' | 'harvest';
  title: string;
  notes?: string;
  scheduledDate: string;
  status: 'pending' | 'done' | 'postponed';
  isAutoTriggered: boolean;
  clientMutationId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  id: string;
  plotId: string;
  ownerId: string;
  category: 'seeds' | 'fertilizer' | 'labor' | 'irrigation' | 'equipment' | 'other';
  itemName: string;
  quantity: number;
  unit: string;
  amountEgp: number;
  date: string;
  clientMutationId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiseaseDiagnosis {
  id: string;
  plotId: string;
  ownerId: string;
  region: string;
  cropName: string;
  imageThumbDataUrl?: string;
  qualityScore: number;
  diseaseName: string;
  severity: 'none' | 'low' | 'medium' | 'high' | 'critical';
  confidence: number;
  guidanceAr: string;
  referredToEngineer: boolean;
  engineerStatus: 'none' | 'pending' | 'more_info' | 'confirmed' | 'corrected';
  engineerNotes?: string;
  reviewedBy?: string;
  clientMutationId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConsultationTicket {
  id: string;
  diagnosisId?: string;
  plotId: string;
  ownerId: string;
  region: string;
  cropName: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'awaiting_farmer' | 'answered' | 'closed';
  description: string;
  aiSummary?: string;
  engineerRecommendation?: string;
  requestedInfoNote?: string;
  followUpImageDataUrl?: string;
  assignedEngineerId?: string;
  clientMutationId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OutbreakAlert {
  id: string;
  region: string;
  cropName: string;
  diseaseName: string;
  caseCount: number;
  severity: 'medium' | 'high' | 'critical';
  status: 'draft' | 'engineer_confirmed' | 'rejected' | 'revision_requested' | 'approved';
  evidenceSummary: string;
  engineerNotes?: string;
  authorityGuidance?: string;
  createdBy: string;
  reviewedByEngineer?: string;
  approvedByAuthority?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HarvestRecord {
  id: string;
  plotId: string;
  ownerId: string;
  cropName: string;
  predictedYieldKg: number;
  actualYieldKg: number;
  lossKg: number;
  lossCause?: string;
  totalCostEgp: number;
  costPerKg: number;
  harvestDate: string;
  isPartial: boolean;
  clientMutationId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  targetUserId: string;
  targetRegion?: string;
  type: 'irrigation' | 'consultation' | 'outbreak' | 'harvest';
  title: string;
  message: string;
  read: boolean;
  createdAt?: unknown;
}

export interface ActivityLog {
  id: string;
  actorId: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  details?: string;
  createdAt?: unknown;
}

export interface RoleInvite {
  id: string;
  email: string;
  displayName: string;
  region: string;
  role: UserRole;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function emailToInviteId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export const EGYPT_REGIONS = [
  'الدلتا — الدقهلية',
  'الدلتا — الشرقية',
  'الدلتا — البحيرة',
  'الدلتا — المنوفية',
  'الدلتا — الغربية',
  'الدلتا — كفر الشيخ',
  'القاهرة والجيزة',
  'الإسماعيلية وسيناء',
  'الفيوم',
  'بني سويف',
  'المنيا',
  'أسيوط',
  'سوهاج',
  'قنا والأقصر',
  'أسوان',
  'الوادي الجديد',
];

export const DEFAULT_CROPS: Array<Omit<CropCatalogItem, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'wheat',
    nameAr: 'القمح',
    nameEn: 'Wheat',
    season: 'winter',
    growthDays: 155,
    waterNeedMm: 450,
    optimalMoistureMin: 40,
    optimalMoistureMax: 65,
    guidelinesAr: 'ينصح بالري على فترات منتظمة خاصة في مرحلة طرد السنابل وتجنب التغريق.',
  },
  {
    id: 'tomato',
    nameAr: 'الطماطم',
    nameEn: 'Tomato',
    season: 'summer',
    growthDays: 110,
    waterNeedMm: 600,
    optimalMoistureMin: 50,
    optimalMoistureMax: 75,
    guidelinesAr: 'مراقبة الرطوبة الأرضية بانتظام وتهوية الخطوط لتقليل اللفحة المبكرة والمتأخرة.',
  },
  {
    id: 'cotton',
    nameAr: 'القطن المصري',
    nameEn: 'Egyptian Cotton',
    season: 'summer',
    growthDays: 180,
    waterNeedMm: 700,
    optimalMoistureMin: 45,
    optimalMoistureMax: 70,
    guidelinesAr: 'تنظيم الري خلال فترة الإزهار وتكوين اللوز والالتزام بالفحص الدوري للأوراق.',
  },
  {
    id: 'maize',
    nameAr: 'الذرة الشامية',
    nameEn: 'Maize',
    season: 'summer',
    growthDays: 115,
    waterNeedMm: 550,
    optimalMoistureMin: 48,
    optimalMoistureMax: 72,
    guidelinesAr: 'الحرص على عدم تعطيش المحصول في مرحلة التفريع وتكوين الكيزان.',
  },
  {
    id: 'potato',
    nameAr: 'البطاطس',
    nameEn: 'Potato',
    season: 'winter',
    growthDays: 105,
    waterNeedMm: 500,
    optimalMoistureMin: 55,
    optimalMoistureMax: 75,
    guidelinesAr: 'تجنب زيادة الرطوبة حول الدرنات وفحص الأوراق السفلى مبكراً.',
  },
  {
    id: 'citrus',
    nameAr: 'الموالح (البرتقال)',
    nameEn: 'Citrus',
    season: 'perennial',
    growthDays: 365,
    waterNeedMm: 900,
    optimalMoistureMin: 45,
    optimalMoistureMax: 68,
    guidelinesAr: 'الالتزام بالتقليم والتهوية الجيدة بين الأشجار وتنظيم الري بالتنقيط.',
  },
  {
    id: 'generic_crop',
    nameAr: 'محصول آخر (عام)',
    nameEn: 'Generic Crop',
    season: 'summer',
    growthDays: 120,
    waterNeedMm: 500,
    optimalMoistureMin: 45,
    optimalMoistureMax: 70,
    guidelinesAr: 'إرشادات زراعية عامة للمحاصيل غير المدرجة في القائمة الرئيسية.',
  },
];

export const ROLE_LABELS: Record<UserRole, string> = {
  farmer: 'مزارع',
  engineer: 'مهندس زراعي',
  authority: 'جهة زراعية رقابية',
  admin: 'مدير النظام',
};

export const SEASON_LABELS: Record<CropSeason, string> = {
  winter: 'شتوي',
  summer: 'صيفي',
  nili: 'نيلي',
  perennial: 'مستديم',
};

export const SEVERITY_LABELS: Record<DiseaseDiagnosis['severity'], string> = {
  none: 'سليم',
  low: 'بسيطة',
  medium: 'متوسطة',
  high: 'عالية',
  critical: 'حرجة',
};
