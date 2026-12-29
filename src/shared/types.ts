export type MealType = 'BREAKFAST' | 'LUNCH' | 'DINNER';

export type PollStatus = 'EATING' | 'SKIPPING';

export type SurplusStatus = 'AVAILABLE' | 'CLAIMED' | 'COLLECTED' | 'EXPIRED';

export interface PollRecord {
  id: string; // Deterministic: `${date}_${meal}_${rollNumber}`
  rollNumber: string;
  date: string; // YYYY-MM-DD
  meal: MealType;
  status: PollStatus;
  reason: string;
  isDemo: boolean;
  createdAt: string;
}

export interface MealMetrics {
  meal: MealType;
  totalStudents: number;
  eating: number;
  skipping: number;
  noResponse: number;
  safetyBuffer: number;
  recommendedCookingQty: number;
  estimatedFoodSavedKg: number;
  estimatedCostSavedInr: number;
  estimatedCo2AvoidedKg: number;
  demoCount: number;
  liveCount: number;
}

export interface DailySummary {
  date: string;
  totalStudents: number;
  meals: Record<MealType, MealMetrics>;
  totals: {
    totalResponses: number;
    totalEating: number;
    totalSkipping: number;
    estimatedFoodSavedKg: number;
    estimatedCostSavedInr: number;
    estimatedCo2AvoidedKg: number;
    demoResponses: number;
    liveResponses: number;
    hasDemoData: boolean;
  };
  updatedAt: string;
}

export interface AnonymizedSkipReason {
  meal: MealType;
  reason: string;
  isDemo: boolean;
  createdAt: string;
}

export interface AdminDashboardData {
  summary: DailySummary;
  skipReasons: AnonymizedSkipReason[];
  totalSkipReasonCount: number;
}

export interface SurplusItem {
  id: string;
  itemName: string;
  servingsLabel?: string;
  quantityKg: number;
  deadlineIso: string;
  pickupDisplayTime?: string;
  pickupLocation: string;
  status: SurplusStatus;
  notes: string;
  claimedBy: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GeminiInsightResult {
  date: string;
  meal: MealType | 'ALL';
  model: string;
  analyzedReasonsCount: number;
  includesDemoData: boolean;
  generatedAt: string;
  topReasons: Array<{
    theme: string;
    mentionShare: string;
    summary: string;
  }>;
  primaryDriver: {
    category: 'MENU' | 'SCHEDULE' | 'MIXED';
    menuSharePercent: number;
    scheduleSharePercent: number;
    explanation: string;
  };
  recommendations: Array<{
    title: string;
    action: string;
    expectedImpact: string;
  }>;
}

export interface AdminAuthStatus {
  authenticated: boolean;
  requiresSetup: boolean;
  usingEnvPin: boolean;
}

export interface PollReceipt {
  id: string;
  rollNumber: string;
  date: string;
  meal: MealType;
  status: PollStatus;
  reason: string;
  createdAt: string;
}
