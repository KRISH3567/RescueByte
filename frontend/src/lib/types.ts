import type { AIAnalysisDto, ReviewDecisionDto } from "@/components/advisory-panel";

export interface ClaimDto {
  id: number;
  ngo_org_id: number;
  ngo_name: string;
  claimed_by_user_id: number;
  receiver_user_id: number | null;
  claim_intent: "ngo" | "buy_donate" | "personal" | "rescue_pass" | string;
  claimed_qty_kg: number;
  is_paid: boolean;
  unit_price_inr: number;
  total_amount_inr: number;
  payment_status: "NONE" | "PENDING" | "ESCROW_HELD" | "SETTLED" | "REFUNDED" | "FAILED" | string;
  pg_order_id: string | null;
  eta_minutes: number;
  status: string;
  claimed_at: string;
  claim_deadline: string;
  arrived_at: string | null;
  ended_at: string | null;
  end_reason: string | null;
}

export interface InspectionDto {
  id: number;
  volunteer_user_id: number;
  inspector_user_id?: number | null;
  visual_ok: boolean;
  odour_ok: boolean;
  packaging_handling_ok: boolean;
  label_complete_ok: boolean;
  temperature_c: number | null;
  temperature_ok: boolean;
  measured_weight_kg: number;
  fit_decision: "FIT_TO_EAT" | "UNFIT_REJECT";
  notes: string;
  has_evidence_photo: boolean;
  valid_until: string | null;
  voided_at: string | null;
  created_at: string;
}

export interface DeliveryDto {
  id: number;
  outcome: "COMPLETED" | "DELIVERY_FAILED";
  received_weight_kg: number | null;
  condition_notes: string | null;
  failure_reason: string | null;
  distributed_qty_kg: number | null;
  distribution_area: string | null;
  distributed_at: string | null;
  created_at: string;
}

export interface DonationDto {
  id: number;
  donor_org_id: number;
  donor_org_name: string;
  created_by_user_id: number;
  status: string;
  version: number;
  food_name: string;
  category: string;
  diet_type: "vegetarian" | "non-vegetarian" | "egg" | "vegan";
  storage_form: "PACKAGED" | "PREPARED";
  prepared_at: string;
  use_by_at: string;
  storage_method: "cold" | "hot" | "ambient";
  temperature_c: number | null;
  temperature_unknown: boolean;
  weight_kg: number;
  remaining_kg: number;
  slot_size_kg: number;
  retail_price: number;
  asking_price: number;
  ocr_mrp: number | null;
  currency: string;
  visibility: "ngo_only" | "all_buyers" | string;
  routing_mode: "walkin_micro" | "bulk_ngo" | string;
  auto_free_optin: boolean;
  decay_stage: number;
  disposal_route: string | null;
  price_flag_count: number;
  is_price_flagged: boolean;
  allergens: string;
  ingredients: string | null;
  manufacturer: string | null;
  batch_number: string | null;
  original_expiry_at: string | null;
  packaging_condition: string;
  pickup_address: string | null;
  pickup_area_hint: string;
  pickup_lat: number;
  pickup_lng: number;
  distance_km: number | null;
  pickup_window_start: string;
  pickup_deadline: string;
  has_photo: boolean;
  no_photo_reason: string | null;
  facts_locked_at: string | null;
  submitted_at: string | null;
  claimed_at: string | null;
  claim_deadline: string | null;
  inspected_at: string | null;
  inspection_valid_until: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  created_at: string;
  updated_at: string;
  latest_review: ReviewDecisionDto | null;
  latest_ai_analysis: AIAnalysisDto | null;
  active_claim: ClaimDto | null;
  latest_inspection: InspectionDto | null;
  delivery: DeliveryDto | null;
}

export interface WalletTxDto {
  id: number;
  claim_id: number | null;
  donation_id: number;
  dest_shop_org_id: number;
  payment_mode: string;
  pg_order_id: string | null;
  pg_payment_id: string | null;
  gross_amt: number;
  platform_fee: number;
  net_payout: number;
  status: string;
  batch_payout_id: string | null;
  refund_ref: string | null;
  escrow_released_at: string | null;
  paid_out_at: string | null;
  refunded_at: string | null;
  created_at: string;
}

export interface RescuePassDto {
  id: number;
  issuer_ngo_org_id: number;
  beneficiary_alias: string;
  qr_pass_uuid: string;
  daily_limit: number;
  funded_balance_inr: number;
  active_status: string;
  created_at: string;
}

export interface DashboardSummaryDto {
  rescued_weight_kg: number;
  estimated_servings: number;
  co2e_avoided_kg: number | null;
  inspection_pass_rate: number | null;
  rejection_rate: number | null;
  median_claim_to_delivery_min: number | null;
  active_claims: number;
  completed_rescues: number;
  ml_status: string;
  labels: Record<string, string>;
}

export interface ModelStatusDto {
  status: "READY_GEMINI" | "FALLBACK" | "ERROR";
  ai_provider_mode: string;
  active_provider: string;
  gemini_configured: boolean;
  gemini_model: string;
  ml_status: string;
  policy_version: string;
  demo_mode: boolean;
  payment_mode?: string;
}

export interface PublicListingDto {
  id: number;
  food_name: string;
  category: string;
  diet_type: string;
  storage_form: string;
  weight_kg: number;
  remaining_kg?: number;
  retail_price?: number;
  asking_price?: number;
  currency?: string;
  routing_mode?: string;
  visibility?: string;
  pickup_area_hint: string;
  pickup_deadline: string;
  use_by_at: string;
  has_photo: boolean;
  donor_org_name: string;
  status: string;
}

export interface PublicNgoOptionDto {
  id: number;
  name: string;
  area_hint: string;
  capacity_kg?: number;
  accepted_diet_types?: string[];
  operating_hours?: { open?: string; close?: string };
}

export interface PublicPhotoCheckDto {
  status: string;
  provider: string;
  model: string;
  food_labels: string[];
  short_description: string;
  visible_concern_flags: string[];
  requires_human_review: boolean;
  confidence: number | null;
  limitations: string;
  exif_stripped: boolean;
  advisory_note: string;
}

export interface PublicOverviewDto {
  summary: DashboardSummaryDto;
  verified_ngos_count: number;
  verified_ngos?: PublicNgoOptionDto[];
  available_listings: PublicListingDto[];
  model_status: ModelStatusDto;
}

export interface PublicContactResponseDto {
  ok: boolean;
  recipient: string;
  delivery_mode: string;
  delivered_via_smtp: boolean;
  mailto_url: string;
  note: string;
}

export interface EmailOwnerReportResponseDto {
  ok: boolean;
  recipient: string;
  report_date: string;
  delivery_mode: string;
  delivered_via_smtp: boolean;
  mailto_url: string;
  note: string;
}
