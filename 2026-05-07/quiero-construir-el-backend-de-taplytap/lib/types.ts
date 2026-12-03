export type QrStatus = "active" | "inactive" | "blocked";
export type BoostSubscriptionStatus = "inactive" | "active" | "canceled" | "past_due";
export type ProfileLinkType =
  | "instagram"
  | "whatsapp"
  | "bank_transfer"
  | "facebook"
  | "google_reviews"
  | "doctoralia"
  | "tiktok"
  | "website";
export type QrMode = "review" | "capture";
export type ProGiro = "restaurante" | "barberia" | "salon-spa" | "gimnasio" | "clinica" | "otro";
export type BenefitKind = "wifi" | "menu" | "cupon" | "otro";
export type ProPlanId = "basico" | "intermedio" | "pro";
export type OutboxKind = "welcome" | "birthday" | "inactive" | "campaign";
export type OutboxStatus = "queued" | "sending" | "sent" | "failed" | "skipped";
export type CampaignSegment = "todos" | "frecuentes" | "inactivos" | "cumple-mes";
export type CampaignStatus = "scheduled" | "queued" | "sent" | "cancelled";
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type QrCode = {
  id: string;
  code: string;
  status: QrStatus;
  public_url: string | null;
  destination_url: string | null;
  boost_enabled: boolean;
  place_id: string | null;
  business_name: string | null;
  contact_name: string | null;
  whatsapp: string | null;
  owner_email: string | null;
  owner_user_id: string | null;
  shopify_order_number: string | null;
  created_at: string;
  updated_at: string;
  activated_at: string | null;
  claimed_at: string | null;
  business_id: string | null;
  mode: QrMode;
};

export type ScanEvent = {
  id: string;
  qr_code_id: string | null;
  code: string;
  status_at_scan: QrStatus | "not_found";
  destination_url: string | null;
  user_agent: string | null;
  referrer: string | null;
  ip_hash: string | null;
  created_at: string;
};

export type BoostFeedback = {
  id: string;
  qr_code_id: string | null;
  code: string;
  rating: number;
  message: string;
  user_agent: string | null;
  ip_hash: string | null;
  created_at: string;
};

export type ProEarlyAccess = {
  id: string;
  business_name: string;
  whatsapp: string;
  plate_code: string | null;
  goal: string;
  plan: string;
  source: string;
  has_plate: boolean;
  utm: Record<string, string>;
  user_agent: string | null;
  ip_hash: string | null;
  created_at: string;
};

export type BoostSubscription = {
  id: string;
  user_id: string;
  status: BoostSubscriptionStatus;
  source: string | null;
  email: string | null;
  shopify_customer_id: string | null;
  shopify_order_id: string | null;
  shopify_subscription_id: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  current_period_end: string | null;
  created_at: string;
  updated_at: string;
};

export type ShopifyWebhookEvent = {
  id: string;
  topic: string;
  shop_domain: string | null;
  processed_at: string;
};

export type BoostSubscriptionPending = {
  id: string;
  email: string;
  status: BoostSubscriptionStatus;
  shopify_customer_id: string | null;
  shopify_order_id: string | null;
  payload: Json | null;
  created_at: string;
};

export type InstagramPlate = {
  id: string;
  code: string;
  status: QrStatus;
  public_url: string | null;
  destination_url: string | null;
  owner_user_id: string | null;
  owner_email: string | null;
  activation_code: string | null;
  business_name: string | null;
  instagram_handle: string | null;
  activated_at: string | null;
  created_at: string;
  updated_at: string;
};

export type FacebookPlate = {
  id: string;
  code: string;
  status: QrStatus;
  public_url: string | null;
  destination_url: string | null;
  owner_user_id: string | null;
  owner_email: string | null;
  activation_code: string | null;
  business_name: string | null;
  facebook_handle: string | null;
  activated_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ProfilePlate = {
  id: string;
  code: string;
  status: QrStatus;
  public_url: string | null;
  owner_user_id: string | null;
  owner_email: string | null;
  business_name: string | null;
  description: string | null;
  profile_image_path: string | null;
  activated_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ProfileLink = {
  id: string;
  profile_plate_id: string;
  type: ProfileLinkType;
  label: string;
  source_value: string | null;
  url: string | null;
  bank_account_type: "card" | "clabe" | null;
  bank_name: string | null;
  account_holder: string | null;
  enabled: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type SupportAuditLog = {
  id: string;
  support_user_id: string | null;
  support_email: string | null;
  qr_code_id: string | null;
  code: string;
  action: string;
  previous_place_id: string | null;
  new_place_id: string | null;
  previous_destination_url: string | null;
  new_destination_url: string | null;
  previous_owner_user_id: string | null;
  new_owner_user_id: string | null;
  previous_owner_email: string | null;
  new_owner_email: string | null;
  created_at: string;
};

export type SupportPlateAuditLog = {
  id: string;
  actor_user_id: string | null;
  actor_email: string;
  plate_type: "google" | "instagram" | "facebook" | "profile";
  plate_id: string;
  code: string;
  action: "update";
  previous_data: Json;
  new_data: Json;
  created_at: string;
};

export type Business = {
  id: string;
  owner_user_id: string;
  name: string;
  giro: ProGiro;
  google_review_url: string | null;
  plan: ProPlanId | null;
  plan_set_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Benefit = {
  id: string;
  business_id: string;
  kind: BenefitKind;
  title: string;
  value: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type Contact = {
  id: string;
  business_id: string;
  name: string;
  whatsapp: string;
  email: string | null;
  birthday: string | null;
  opt_in: boolean;
  opt_in_at: string | null;
  visit_count: number;
  last_visit_at: string;
  first_qr_code_id: string | null;
  opted_out_at: string | null;
  created_at: string;
};

export type VisitFeedback = {
  id: string;
  business_id: string;
  contact_id: string | null;
  rating: number | null;
  message: string | null;
  created_at: string;
};

export type MessageSettings = {
  business_id: string;
  welcome_on: boolean;
  birthday_on: boolean;
  inactive_on: boolean;
  birthday_enqueued_on: string | null;
  inactive_enqueued_on: string | null;
  updated_at: string;
};

export type Campaign = {
  id: string;
  business_id: string;
  segment: CampaignSegment;
  text: string;
  status: CampaignStatus;
  scheduled_for: string;
  recipients_count: number | null;
  created_at: string;
};

export type OutboxMessage = {
  id: string;
  business_id: string;
  contact_id: string;
  kind: OutboxKind;
  campaign_id: string | null;
  template_name: string;
  template_params: Json;
  status: OutboxStatus;
  skip_reason: string | null;
  attempts: number;
  dedupe_key: string;
  scheduled_for: string;
  expires_at: string | null;
  claimed_at: string | null;
  sent_at: string | null;
  provider_message_id: string | null;
  last_error: string | null;
  created_at: string;
};

export type MessageUsage = {
  business_id: string;
  month: string;
  sent: number;
};

export type WebhookEvent = {
  provider_event_id: string;
  kind: string;
  received_at: string;
};

export type InboundAutoreply = {
  whatsapp: string;
  last_reply_at: string;
};

export type Database = {
  public: {
    Tables: {
      qr_codes: {
        Row: QrCode;
        Insert: Partial<Omit<QrCode, "id" | "created_at" | "updated_at">> & {
          code: string;
          status?: QrStatus;
        };
        Update: Partial<Omit<QrCode, "id" | "created_at" | "updated_at">>;
        Relationships: [];
      };
      scan_events: {
        Row: ScanEvent;
        Insert: Partial<Omit<ScanEvent, "id" | "created_at">> & {
          code: string;
          status_at_scan: QrStatus | "not_found";
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: "scan_events_qr_code_id_fkey";
            columns: ["qr_code_id"];
            isOneToOne: false;
            referencedRelation: "qr_codes";
            referencedColumns: ["id"];
          }
        ];
      };
      boost_feedback: {
        Row: BoostFeedback;
        Insert: Partial<Omit<BoostFeedback, "id" | "created_at">> & {
          code: string;
          rating: number;
          message: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: "boost_feedback_qr_code_id_fkey";
            columns: ["qr_code_id"];
            isOneToOne: false;
            referencedRelation: "qr_codes";
            referencedColumns: ["id"];
          }
        ];
      };
      pro_early_access: {
        Row: ProEarlyAccess;
        Insert: Partial<Omit<ProEarlyAccess, "id" | "created_at">> & {
          business_name: string;
          whatsapp: string;
          goal: string;
          plan: string;
          source: string;
          has_plate?: boolean;
        };
        Update: never;
        Relationships: [];
      };
      boost_subscriptions: {
        Row: BoostSubscription;
        Insert: Partial<Omit<BoostSubscription, "id" | "created_at">> & {
          user_id: string;
          status?: BoostSubscriptionStatus;
        };
        Update: Partial<Omit<BoostSubscription, "id" | "created_at">>;
        Relationships: [
          {
            foreignKeyName: "boost_subscriptions_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "users";
            referencedColumns: ["id"];
          }
        ];
      };
      shopify_webhook_events: {
        Row: ShopifyWebhookEvent;
        Insert: {
          id: string;
          topic: string;
          shop_domain?: string | null;
          processed_at?: string;
        };
        Update: Partial<Omit<ShopifyWebhookEvent, "id">>;
        Relationships: [];
      };
      boost_subscription_pending: {
        Row: BoostSubscriptionPending;
        Insert: Partial<Omit<BoostSubscriptionPending, "id" | "created_at">> & {
          email: string;
          status?: BoostSubscriptionStatus;
        };
        Update: Partial<Omit<BoostSubscriptionPending, "id" | "created_at">>;
        Relationships: [];
      };
      instagram_plates: {
        Row: InstagramPlate;
        Insert: Partial<Omit<InstagramPlate, "id" | "created_at" | "updated_at">> & {
          code: string;
          status?: QrStatus;
        };
        Update: Partial<Omit<InstagramPlate, "id" | "created_at" | "updated_at">>;
        Relationships: [];
      };
      facebook_plates: {
        Row: FacebookPlate;
        Insert: Partial<Omit<FacebookPlate, "id" | "created_at" | "updated_at">> & {
          code: string;
          status?: QrStatus;
        };
        Update: Partial<Omit<FacebookPlate, "id" | "created_at" | "updated_at">>;
        Relationships: [];
      };
      profile_plates: {
        Row: ProfilePlate;
        Insert: Partial<Omit<ProfilePlate, "id" | "created_at" | "updated_at">> & {
          code: string;
          status?: QrStatus;
        };
        Update: Partial<Omit<ProfilePlate, "id" | "created_at" | "updated_at">>;
        Relationships: [];
      };
      profile_links: {
        Row: ProfileLink;
        Insert: Partial<Omit<ProfileLink, "id" | "created_at" | "updated_at">> & {
          profile_plate_id: string;
          type: ProfileLinkType;
          label: string;
          url: string | null;
          source_value?: string | null;
        };
        Update: Partial<Omit<ProfileLink, "id" | "created_at" | "updated_at">>;
        Relationships: [
          {
            foreignKeyName: "profile_links_profile_plate_id_fkey";
            columns: ["profile_plate_id"];
            isOneToOne: false;
            referencedRelation: "profile_plates";
            referencedColumns: ["id"];
          }
        ];
      };
      support_audit_logs: {
        Row: SupportAuditLog;
        Insert: Partial<Omit<SupportAuditLog, "id" | "created_at">> & {
          code: string;
          action: string;
        };
        Update: never;
        Relationships: [
          {
            foreignKeyName: "support_audit_logs_qr_code_id_fkey";
            columns: ["qr_code_id"];
            isOneToOne: false;
            referencedRelation: "qr_codes";
            referencedColumns: ["id"];
          }
        ];
      };
      support_plate_audit_logs: {
        Row: SupportPlateAuditLog;
        Insert: Omit<SupportPlateAuditLog, "id" | "created_at">;
        Update: never;
        Relationships: [];
      };
      businesses: {
        Row: Business;
        Insert: Partial<Omit<Business, "id" | "created_at" | "updated_at">> & {
          owner_user_id: string;
          name: string;
        };
        Update: Partial<Omit<Business, "id" | "created_at" | "updated_at">>;
        Relationships: [];
      };
      benefits: {
        Row: Benefit;
        Insert: Partial<Omit<Benefit, "id" | "created_at" | "updated_at">> & {
          business_id: string;
          kind: BenefitKind;
          title: string;
          value: string;
        };
        Update: Partial<Omit<Benefit, "id" | "created_at" | "updated_at">>;
        Relationships: [
          {
            foreignKeyName: "benefits_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          }
        ];
      };
      contacts: {
        Row: Contact;
        Insert: Partial<Omit<Contact, "id" | "created_at">> & {
          business_id: string;
          name: string;
          whatsapp: string;
          opt_in: boolean;
        };
        Update: Partial<Omit<Contact, "id" | "created_at">>;
        Relationships: [
          {
            foreignKeyName: "contacts_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          }
        ];
      };
      visit_feedback: {
        Row: VisitFeedback;
        Insert: Partial<Omit<VisitFeedback, "id" | "created_at">> & {
          business_id: string;
        };
        Update: Partial<Omit<VisitFeedback, "id" | "created_at">>;
        Relationships: [
          {
            foreignKeyName: "visit_feedback_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          }
        ];
      };
      message_settings: {
        Row: MessageSettings;
        Insert: Partial<Omit<MessageSettings, "updated_at">> & { business_id: string };
        Update: Partial<Omit<MessageSettings, "updated_at">>;
        Relationships: [
          {
            foreignKeyName: "message_settings_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: true;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          }
        ];
      };
      campaigns: {
        Row: Campaign;
        Insert: Partial<Omit<Campaign, "id">> & {
          business_id: string;
          segment: CampaignSegment;
          text: string;
          status: CampaignStatus;
          scheduled_for: string;
        };
        Update: Partial<Omit<Campaign, "id" | "created_at">>;
        Relationships: [
          {
            foreignKeyName: "campaigns_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          }
        ];
      };
      outbox_messages: {
        Row: OutboxMessage;
        Insert: Partial<Omit<OutboxMessage, "id" | "created_at">> & {
          business_id: string;
          contact_id: string;
          kind: OutboxKind;
          template_name: string;
          dedupe_key: string;
        };
        Update: Partial<Omit<OutboxMessage, "id" | "created_at">>;
        Relationships: [
          {
            foreignKeyName: "outbox_messages_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          }
        ];
      };
      message_usage: {
        Row: MessageUsage;
        Insert: Partial<MessageUsage> & { business_id: string; month: string };
        Update: Partial<MessageUsage>;
        Relationships: [
          {
            foreignKeyName: "message_usage_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          }
        ];
      };
      webhook_events: {
        Row: WebhookEvent;
        Insert: Partial<WebhookEvent> & { provider_event_id: string; kind: string };
        Update: Partial<WebhookEvent>;
        Relationships: [];
      };
      inbound_autoreplies: {
        Row: InboundAutoreply;
        Insert: InboundAutoreply;
        Update: Partial<InboundAutoreply>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      pro_set_plate_mode: {
        Args: { p_user_id: string; p_code: string; p_mode: QrMode };
        Returns: { code: string; mode: QrMode; business_id: string | null }[];
      };
      pro_create_benefit: {
        Args: { p_user_id: string; p_kind: string; p_title: string; p_value: string; p_is_active: boolean };
        Returns: {
          id: string | null;
          kind: string | null;
          title: string | null;
          value: string | null;
          is_active: boolean | null;
          sort_order: number | null;
          limit_reached: boolean;
        }[];
      };
      pro_register_contact: {
        Args: {
          p_code: string;
          p_name: string;
          p_whatsapp: string;
          p_email: string | null;
          p_birthday: string | null;
        };
        Returns: { contact_id: string; business_id: string; is_new: boolean }[];
      };
      pro_record_visit: {
        Args: { p_code: string; p_contact_id: string };
        Returns: { visit_count: number; counted: boolean }[];
      };
      pro_plan_cap: {
        Args: { p_plan: string | null };
        Returns: number;
      };
      pro_plan_allows: {
        Args: { p_plan: string | null; p_kind: string };
        Returns: boolean;
      };
      pro_enqueue_message: {
        Args: {
          p_business_id: string;
          p_contact_id: string;
          p_kind: OutboxKind;
          p_campaign_id: string | null;
          p_template_name: string;
          p_template_params: Json;
          p_dedupe_key: string;
          p_scheduled_for: string;
          p_expires_at?: string | null;
        };
        Returns: boolean;
      };
      pro_claim_outbox: {
        Args: { p_limit: number; p_daily_cap: number; p_now: string };
        Returns: OutboxMessage[];
      };
      pro_mark_sent: {
        Args: { p_id: string; p_provider_message_id: string | null; p_now: string };
        Returns: boolean;
      };
      pro_mark_failed: {
        Args: { p_id: string; p_error: string; p_retry: boolean; p_now: string };
        Returns: string | null;
      };
      pro_opt_out: {
        Args: { p_business_id: string; p_whatsapp: string; p_now: string };
        Returns: number;
      };
      pro_begin_send: {
        Args: { p_id: string; p_now: string };
        Returns: { whatsapp: string }[];
      };
      pro_skip_claimed: {
        Args: { p_id: string; p_reason: string };
        Returns: boolean;
      };
      pro_release_claim: {
        Args: { p_id: string };
        Returns: boolean;
      };
      pro_record_webhook_event: {
        Args: { p_event_id: string; p_kind: string };
        Returns: boolean;
      };
      pro_touch_autoreply: {
        Args: { p_whatsapp: string; p_now: string };
        Returns: boolean;
      };
      pro_release_autoreply: {
        Args: { p_whatsapp: string };
        Returns: undefined;
      };
    };
    Enums: {
      qr_status: QrStatus;
    };
  };
};
