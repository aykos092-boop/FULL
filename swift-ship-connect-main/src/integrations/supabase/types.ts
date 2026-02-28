// ─────────────────────────────────────────────────────────────────────────────
// Supabase Database Types — generated for new project eqrzodfukdnwsogjzmoz
// Schema: NEW_DATABASE_COMPLETE.sql
// Auth: Firebase UID (TEXT) | TG: 'tg_<phone>' (TEXT) — NO auth.users
// ─────────────────────────────────────────────────────────────────────────────

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      // ── profiles ────────────────────────────────────────────────────────────
      profiles: {
        Row: {
          id: string
          user_id: string
          full_name: string | null
          email: string | null
          phone: string | null
          avatar_url: string | null
          role: string | null
          carrier_type: Database["public"]["Enums"]["carrier_type"] | null
          vehicle_type: string | null
          company_name: string | null
          auth_method: string | null
          telegram_id: string | null
          username: string | null
          referral_code: string | null
          is_verified: boolean | null
          email_verified: boolean | null
          phone_verified: boolean | null
          email_verified_at: string | null
          phone_verified_at: string | null
          date_of_birth: string | null
          address: string | null
          subscription_plan: string | null
          balance: number | null
          account_status: string | null
          last_login_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          full_name?: string | null
          email?: string | null
          phone?: string | null
          avatar_url?: string | null
          role?: string | null
          carrier_type?: Database["public"]["Enums"]["carrier_type"] | null
          vehicle_type?: string | null
          company_name?: string | null
          auth_method?: string | null
          telegram_id?: string | null
          username?: string | null
          referral_code?: string | null
          is_verified?: boolean | null
          email_verified?: boolean | null
          phone_verified?: boolean | null
          email_verified_at?: string | null
          phone_verified_at?: string | null
          date_of_birth?: string | null
          address?: string | null
          subscription_plan?: string | null
          balance?: number | null
          account_status?: string | null
          last_login_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          full_name?: string | null
          email?: string | null
          phone?: string | null
          avatar_url?: string | null
          role?: string | null
          carrier_type?: Database["public"]["Enums"]["carrier_type"] | null
          vehicle_type?: string | null
          company_name?: string | null
          auth_method?: string | null
          telegram_id?: string | null
          username?: string | null
          referral_code?: string | null
          is_verified?: boolean | null
          email_verified?: boolean | null
          phone_verified?: boolean | null
          email_verified_at?: string | null
          phone_verified_at?: string | null
          date_of_birth?: string | null
          address?: string | null
          subscription_plan?: string | null
          balance?: number | null
          account_status?: string | null
          last_login_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── user_roles ───────────────────────────────────────────────────────────
      user_roles: {
        Row: {
          id: string
          user_id: string
          role: Database["public"]["Enums"]["app_role"]
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          role: Database["public"]["Enums"]["app_role"]
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          created_at?: string
        }
        Relationships: []
      }
      // ── otp_codes ────────────────────────────────────────────────────────────
      otp_codes: {
        Row: {
          id: string
          phone: string | null
          code: string
          type: string
          user_id: string | null
          reference_id: string | null
          otp_hash: string | null
          verified: boolean | null
          attempts: number | null
          max_attempts: number | null
          expires_at: string
          used_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          phone?: string | null
          code: string
          type: string
          user_id?: string | null
          reference_id?: string | null
          otp_hash?: string | null
          verified?: boolean | null
          attempts?: number | null
          max_attempts?: number | null
          expires_at: string
          used_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          phone?: string | null
          code?: string
          type?: string
          user_id?: string | null
          reference_id?: string | null
          otp_hash?: string | null
          verified?: boolean | null
          attempts?: number | null
          max_attempts?: number | null
          expires_at?: string
          used_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── orders ───────────────────────────────────────────────────────────────
      orders: {
        Row: {
          id: string
          client_id: string
          cargo_type: string
          weight: number | null
          length: number | null
          width: number | null
          height: number | null
          pickup_address: string
          delivery_address: string
          pickup_date: string
          description: string | null
          status: Database["public"]["Enums"]["order_status"]
          is_international: boolean | null
          price_estimate: number | null
          photo_urls: string[] | null
          client_price: number | null
          client_phone: string | null
          pickup_lat: number | null
          pickup_lng: number | null
          pickup_place_id: string | null
          delivery_lat: number | null
          delivery_lng: number | null
          delivery_place_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          client_id: string
          cargo_type: string
          weight?: number | null
          length?: number | null
          width?: number | null
          height?: number | null
          pickup_address: string
          delivery_address: string
          pickup_date: string
          description?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          is_international?: boolean | null
          price_estimate?: number | null
          photo_urls?: string[] | null
          client_price?: number | null
          client_phone?: string | null
          pickup_lat?: number | null
          pickup_lng?: number | null
          pickup_place_id?: string | null
          delivery_lat?: number | null
          delivery_lng?: number | null
          delivery_place_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          client_id?: string
          cargo_type?: string
          weight?: number | null
          length?: number | null
          width?: number | null
          height?: number | null
          pickup_address?: string
          delivery_address?: string
          pickup_date?: string
          description?: string | null
          status?: Database["public"]["Enums"]["order_status"]
          is_international?: boolean | null
          price_estimate?: number | null
          photo_urls?: string[] | null
          client_price?: number | null
          client_phone?: string | null
          pickup_lat?: number | null
          pickup_lng?: number | null
          pickup_place_id?: string | null
          delivery_lat?: number | null
          delivery_lng?: number | null
          delivery_place_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── responses ────────────────────────────────────────────────────────────
      responses: {
        Row: {
          id: string
          order_id: string | null
          carrier_id: string
          price: number
          delivery_time: string | null
          comment: string | null
          is_accepted: boolean | null
          carrier_phone: string | null
          created_at: string
        }
        Insert: {
          id?: string
          order_id?: string | null
          carrier_id: string
          price: number
          delivery_time?: string | null
          comment?: string | null
          is_accepted?: boolean | null
          carrier_phone?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          order_id?: string | null
          carrier_id?: string
          price?: number
          delivery_time?: string | null
          comment?: string | null
          is_accepted?: boolean | null
          carrier_phone?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "responses_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── deals ────────────────────────────────────────────────────────────────
      deals: {
        Row: {
          id: string
          order_id: string | null
          client_id: string
          carrier_id: string
          agreed_price: number
          status: Database["public"]["Enums"]["deal_status"]
          started_at: string | null
          completed_at: string | null
          proof_photo_url: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          order_id?: string | null
          client_id: string
          carrier_id: string
          agreed_price: number
          status?: Database["public"]["Enums"]["deal_status"]
          started_at?: string | null
          completed_at?: string | null
          proof_photo_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          order_id?: string | null
          client_id?: string
          carrier_id?: string
          agreed_price?: number
          status?: Database["public"]["Enums"]["deal_status"]
          started_at?: string | null
          completed_at?: string | null
          proof_photo_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deals_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── messages ─────────────────────────────────────────────────────────────
      messages: {
        Row: {
          id: string
          deal_id: string | null
          order_id: string | null
          sender_id: string
          content: string
          is_system: boolean | null
          file_url: string | null
          file_type: string | null
          created_at: string
        }
        Insert: {
          id?: string
          deal_id?: string | null
          order_id?: string | null
          sender_id: string
          content: string
          is_system?: boolean | null
          file_url?: string | null
          file_type?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          deal_id?: string | null
          order_id?: string | null
          sender_id?: string
          content?: string
          is_system?: boolean | null
          file_url?: string | null
          file_type?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── gps_locations ────────────────────────────────────────────────────────
      gps_locations: {
        Row: {
          id: string
          deal_id: string | null
          carrier_id: string
          latitude: number
          longitude: number
          recorded_at: string
        }
        Insert: {
          id?: string
          deal_id?: string | null
          carrier_id: string
          latitude: number
          longitude: number
          recorded_at?: string
        }
        Update: {
          id?: string
          deal_id?: string | null
          carrier_id?: string
          latitude?: number
          longitude?: number
          recorded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gps_locations_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── ratings ──────────────────────────────────────────────────────────────
      ratings: {
        Row: {
          id: string
          deal_id: string | null
          rater_id: string
          rated_id: string
          score: number
          comment: string | null
          created_at: string
        }
        Insert: {
          id?: string
          deal_id?: string | null
          rater_id: string
          rated_id: string
          score: number
          comment?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          deal_id?: string | null
          rater_id?: string
          rated_id?: string
          score?: number
          comment?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ratings_deal_id_fkey"
            columns: ["deal_id"]
            isOneToOne: false
            referencedRelation: "deals"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── support_chats ────────────────────────────────────────────────────────
      support_chats: {
        Row: {
          id: string
          user_id: string
          status: string
          subject: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          status?: string
          subject?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          status?: string
          subject?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── support_messages ─────────────────────────────────────────────────────
      support_messages: {
        Row: {
          id: string
          chat_id: string
          sender_id: string
          content: string
          file_url: string | null
          is_system: boolean
          created_at: string
        }
        Insert: {
          id?: string
          chat_id: string
          sender_id: string
          content: string
          file_url?: string | null
          is_system?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          chat_id?: string
          sender_id?: string
          content?: string
          file_url?: string | null
          is_system?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_messages_chat_id_fkey"
            columns: ["chat_id"]
            isOneToOne: false
            referencedRelation: "support_chats"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── ai_conversations ─────────────────────────────────────────────────────
      ai_conversations: {
        Row: {
          id: string
          user_id: string
          title: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          title?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          title?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── ai_messages ──────────────────────────────────────────────────────────
      ai_messages: {
        Row: {
          id: string
          conversation_id: string | null
          role: string
          content: string
          created_at: string
        }
        Insert: {
          id?: string
          conversation_id?: string | null
          role: string
          content: string
          created_at?: string
        }
        Update: {
          id?: string
          conversation_id?: string | null
          role?: string
          content?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── subscription_plans ───────────────────────────────────────────────────
      subscription_plans: {
        Row: {
          id: string
          name: string
          display_name: string
          description: string | null
          price_monthly: number
          price_yearly: number | null
          features: Json
          limits: Json
          is_active: boolean | null
          role: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          display_name: string
          description?: string | null
          price_monthly?: number
          price_yearly?: number | null
          features?: Json
          limits?: Json
          is_active?: boolean | null
          role?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          name?: string
          display_name?: string
          description?: string | null
          price_monthly?: number
          price_yearly?: number | null
          features?: Json
          limits?: Json
          is_active?: boolean | null
          role?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── user_subscriptions ───────────────────────────────────────────────────
      user_subscriptions: {
        Row: {
          id: string
          user_id: string
          plan_id: string | null
          status: string | null
          current_period_start: string | null
          current_period_end: string | null
          cancel_at_period_end: boolean | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          plan_id?: string | null
          status?: string | null
          current_period_start?: string | null
          current_period_end?: string | null
          cancel_at_period_end?: boolean | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          plan_id?: string | null
          status?: string | null
          current_period_start?: string | null
          current_period_end?: string | null
          cancel_at_period_end?: boolean | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── favorites ────────────────────────────────────────────────────────────
      favorites: {
        Row: {
          id: string
          user_id: string
          carrier_id: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          carrier_id: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          carrier_id?: string
          created_at?: string
        }
        Relationships: []
      }
      // ── promo_codes ──────────────────────────────────────────────────────────
      promo_codes: {
        Row: {
          id: string
          code: string
          discount_type: string
          discount_value: number
          min_order_value: number | null
          max_uses: number | null
          used_count: number | null
          expires_at: string | null
          is_active: boolean | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          code: string
          discount_type: string
          discount_value: number
          min_order_value?: number | null
          max_uses?: number | null
          used_count?: number | null
          expires_at?: string | null
          is_active?: boolean | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          code?: string
          discount_type?: string
          discount_value?: number
          min_order_value?: number | null
          max_uses?: number | null
          used_count?: number | null
          expires_at?: string | null
          is_active?: boolean | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── user_promo_codes ─────────────────────────────────────────────────────
      user_promo_codes: {
        Row: {
          id: string
          user_id: string
          promo_code_id: string | null
          order_id: string | null
          used_at: string
          discount_amount: number
        }
        Insert: {
          id?: string
          user_id: string
          promo_code_id?: string | null
          order_id?: string | null
          used_at?: string
          discount_amount: number
        }
        Update: {
          id?: string
          user_id?: string
          promo_code_id?: string | null
          order_id?: string | null
          used_at?: string
          discount_amount?: number
        }
        Relationships: []
      }
      // ── kyc_verifications ────────────────────────────────────────────────────
      kyc_verifications: {
        Row: {
          id: string
          user_id: string
          status: string | null
          documents: Json | null
          face_match_score: number | null
          verified_at: string | null
          rejection_reason: string | null
          admin_notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          status?: string | null
          documents?: Json | null
          face_match_score?: number | null
          verified_at?: string | null
          rejection_reason?: string | null
          admin_notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          status?: string | null
          documents?: Json | null
          face_match_score?: number | null
          verified_at?: string | null
          rejection_reason?: string | null
          admin_notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── loyalty_points ───────────────────────────────────────────────────────
      loyalty_points: {
        Row: {
          id: string
          user_id: string
          points: number
          total_earned: number | null
          total_spent: number | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          points?: number
          total_earned?: number | null
          total_spent?: number | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          points?: number
          total_earned?: number | null
          total_spent?: number | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── loyalty_transactions ─────────────────────────────────────────────────
      loyalty_transactions: {
        Row: {
          id: string
          user_id: string
          points_change: number
          transaction_type: string
          description: string | null
          reference_id: string | null
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          points_change: number
          transaction_type: string
          description?: string | null
          reference_id?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          points_change?: number
          transaction_type?: string
          description?: string | null
          reference_id?: string | null
          created_at?: string
        }
        Relationships: []
      }
      // ── notifications ────────────────────────────────────────────────────────
      notifications: {
        Row: {
          id: string
          user_id: string
          title: string
          message: string
          type: string
          read: boolean | null
          data: Json | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          title: string
          message: string
          type: string
          read?: boolean | null
          data?: Json | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          message?: string
          type?: string
          read?: boolean | null
          data?: Json | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── referrals ────────────────────────────────────────────────────────────
      referrals: {
        Row: {
          id: string
          referrer_id: string
          referred_id: string
          referral_code: string
          status: string | null
          bonus_paid: boolean | null
          created_at: string
        }
        Insert: {
          id?: string
          referrer_id: string
          referred_id: string
          referral_code: string
          status?: string | null
          bonus_paid?: boolean | null
          created_at?: string
        }
        Update: {
          id?: string
          referrer_id?: string
          referred_id?: string
          referral_code?: string
          status?: string | null
          bonus_paid?: boolean | null
          created_at?: string
        }
        Relationships: []
      }
      // ── drivers ──────────────────────────────────────────────────────────────
      drivers: {
        Row: {
          id: string
          user_id: string
          full_name: string
          license_number: string | null
          license_expiry: string | null
          passport_number: string | null
          passport_expiry: string | null
          is_verified: boolean | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          full_name: string
          license_number?: string | null
          license_expiry?: string | null
          passport_number?: string | null
          passport_expiry?: string | null
          is_verified?: boolean | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          full_name?: string
          license_number?: string | null
          license_expiry?: string | null
          passport_number?: string | null
          passport_expiry?: string | null
          is_verified?: boolean | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      // ── vehicles ─────────────────────────────────────────────────────────────
      vehicles: {
        Row: {
          id: string
          driver_id: string | null
          carrier_user_id: string
          plate_number: string
          model: string | null
          year: number | null
          vehicle_type: string | null
          payload_capacity: number | null
          is_active: boolean | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          driver_id?: string | null
          carrier_user_id: string
          plate_number: string
          model?: string | null
          year?: number | null
          vehicle_type?: string | null
          payload_capacity?: number | null
          is_active?: boolean | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          driver_id?: string | null
          carrier_user_id?: string
          plate_number?: string
          model?: string | null
          year?: number | null
          vehicle_type?: string | null
          payload_capacity?: number | null
          is_active?: boolean | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── logistics_documents ──────────────────────────────────────────────────
      logistics_documents: {
        Row: {
          id: string
          order_id: string | null
          driver_id: string | null
          vehicle_id: string | null
          doc_category: Database["public"]["Enums"]["doc_category"]
          doc_type: string
          label: string | null
          status: Database["public"]["Enums"]["doc_status"]
          file_path: string | null
          file_name: string | null
          file_size: number | null
          mime_type: string | null
          doc_hash: string | null
          uploaded_by: string | null
          uploaded_at: string | null
          reviewed_by: string | null
          reviewed_at: string | null
          admin_comment: string | null
          signed_at: string | null
          signed_by: string | null
          is_required: boolean | null
          gate_stage: string | null
          expires_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          order_id?: string | null
          driver_id?: string | null
          vehicle_id?: string | null
          doc_category: Database["public"]["Enums"]["doc_category"]
          doc_type: string
          label?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          file_path?: string | null
          file_name?: string | null
          file_size?: number | null
          mime_type?: string | null
          doc_hash?: string | null
          uploaded_by?: string | null
          uploaded_at?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          admin_comment?: string | null
          signed_at?: string | null
          signed_by?: string | null
          is_required?: boolean | null
          gate_stage?: string | null
          expires_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          order_id?: string | null
          driver_id?: string | null
          vehicle_id?: string | null
          doc_category?: Database["public"]["Enums"]["doc_category"]
          doc_type?: string
          label?: string | null
          status?: Database["public"]["Enums"]["doc_status"]
          file_path?: string | null
          file_name?: string | null
          file_size?: number | null
          mime_type?: string | null
          doc_hash?: string | null
          uploaded_by?: string | null
          uploaded_at?: string | null
          reviewed_by?: string | null
          reviewed_at?: string | null
          admin_comment?: string | null
          signed_at?: string | null
          signed_by?: string | null
          is_required?: boolean | null
          gate_stage?: string | null
          expires_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "logistics_documents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "logistics_documents_driver_id_fkey"
            columns: ["driver_id"]
            isOneToOne: false
            referencedRelation: "drivers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "logistics_documents_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── document_signatures ──────────────────────────────────────────────────
      document_signatures: {
        Row: {
          id: string
          document_id: string
          signer_id: string
          signer_role: string
          signer_name: string | null
          signer_phone: string | null
          doc_hash: string
          otp_verified_at: string
          otp_phone: string | null
          ip_address: string | null
          user_agent: string | null
          signature_data: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          document_id: string
          signer_id: string
          signer_role: string
          signer_name?: string | null
          signer_phone?: string | null
          doc_hash: string
          otp_verified_at: string
          otp_phone?: string | null
          ip_address?: string | null
          user_agent?: string | null
          signature_data?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          document_id?: string
          signer_id?: string
          signer_role?: string
          signer_name?: string | null
          signer_phone?: string | null
          doc_hash?: string
          otp_verified_at?: string
          otp_phone?: string | null
          ip_address?: string | null
          user_agent?: string | null
          signature_data?: Json | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_signatures_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "logistics_documents"
            referencedColumns: ["id"]
          }
        ]
      }
      // ── doc_audit_logs ───────────────────────────────────────────────────────
      doc_audit_logs: {
        Row: {
          id: string
          document_id: string | null
          actor_id: string
          actor_role: string
          action: string
          from_status: string | null
          to_status: string | null
          comment: string | null
          meta: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          document_id?: string | null
          actor_id: string
          actor_role: string
          action: string
          from_status?: string | null
          to_status?: string | null
          comment?: string | null
          meta?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          document_id?: string | null
          actor_id?: string
          actor_role?: string
          action?: string
          from_status?: string | null
          to_status?: string | null
          comment?: string | null
          meta?: Json | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "doc_audit_logs_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "logistics_documents"
            referencedColumns: ["id"]
          }
        ]
      }
    }
    Views: {
      active_deals: {
        Row: {
          id: string | null
          order_id: string | null
          client_id: string | null
          carrier_id: string | null
          agreed_price: number | null
          status: string | null
          started_at: string | null
          completed_at: string | null
          cargo_type: string | null
          pickup_address: string | null
          delivery_address: string | null
          weight: number | null
          client_name: string | null
          client_email: string | null
          carrier_name: string | null
          carrier_email: string | null
        }
        Relationships: []
      }
      carrier_statistics: {
        Row: {
          carrier_id: string | null
          total_deals: number | null
          completed_deals: number | null
          active_deals: number | null
          total_earnings: number | null
          avg_deal_price: number | null
          completion_rate: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: { _user_id: string; _role: Database["public"]["Enums"]["app_role"] }
        Returns: boolean
      }
      get_carrier_stats: {
        Args: { carrier_user_id: string }
        Returns: {
          total_deals: number
          completed_deals: number
          active_deals: number
          total_earnings: number
          avg_deal_price: number
          completion_rate: number
          avg_rating: number
        }[]
      }
      check_stage_gate: {
        Args: {
          p_order_id: string
          p_driver_id: string
          p_vehicle_id: string
          p_stage: string
          p_is_international?: boolean
        }
        Returns: { missing_category: string; missing_doc_type: string }[]
      }
      cleanup_old_gps_data: {
        Args: { days_to_keep?: number }
        Returns: number
      }
    }
    Enums: {
      app_role: "client" | "carrier" | "admin"
      order_status: "open" | "in_progress" | "completed" | "cancelled"
      deal_status: "pending" | "accepted" | "in_transit" | "delivered" | "cancelled"
      carrier_type: "driver" | "company"
      doc_status: "missing" | "uploaded" | "approved" | "rejected" | "signed"
      doc_category: "cargo" | "driver" | "vehicle"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DefaultSchema = Database[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? (Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      Database[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof Database },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof Database },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof Database }
  ? Database[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof Database },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof Database
  }
    ? keyof Database[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof Database }
  ? Database[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never
