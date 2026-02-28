      -- ================================================================
      -- PATCH: Missing tables & columns for Asloguz
      -- Run in: Supabase Dashboard → SQL Editor
      -- ================================================================

      -- ─── 1. ADD MISSING COLUMNS TO orders ────────────────────────────
      ALTER TABLE public.orders
        ADD COLUMN IF NOT EXISTS client_price      DECIMAL(12,2),
        ADD COLUMN IF NOT EXISTS photo_urls        TEXT[],
        ADD COLUMN IF NOT EXISTS pickup_lat        DECIMAL(10,7),
        ADD COLUMN IF NOT EXISTS pickup_lng        DECIMAL(10,7),
        ADD COLUMN IF NOT EXISTS pickup_place_id   TEXT,
        ADD COLUMN IF NOT EXISTS delivery_lat      DECIMAL(10,7),
        ADD COLUMN IF NOT EXISTS delivery_lng      DECIMAL(10,7),
        ADD COLUMN IF NOT EXISTS delivery_place_id TEXT,
        ADD COLUMN IF NOT EXISTS currency          TEXT DEFAULT 'UZS',
        ADD COLUMN IF NOT EXISTS is_urgent         BOOLEAN DEFAULT false,
        ADD COLUMN IF NOT EXISTS promo_code_id     UUID,
        ADD COLUMN IF NOT EXISTS comment           TEXT;

      -- ─── 2. CARRIER PREFERENCES ──────────────────────────────────────
      CREATE TABLE IF NOT EXISTS public.carrier_preferences (
        id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        carrier_id            TEXT NOT NULL UNIQUE,
        preferred_routes      TEXT[] DEFAULT '{}',
        preferred_cargo_types TEXT[] DEFAULT '{}',
        max_weight            DECIMAL(10,2),
        min_price             DECIMAL(12,2),
        available            BOOLEAN DEFAULT true,
        auto_accept           BOOLEAN DEFAULT false,
        notification_radius_km INTEGER DEFAULT 100,
        created_at            TIMESTAMPTZ DEFAULT now() NOT NULL,
        updated_at            TIMESTAMPTZ DEFAULT now() NOT NULL
      );
      ALTER TABLE public.carrier_preferences DISABLE ROW LEVEL SECURITY;
      DROP TRIGGER IF EXISTS trg_carrier_prefs_updated_at ON public.carrier_preferences;
      CREATE TRIGGER trg_carrier_prefs_updated_at
        BEFORE UPDATE ON public.carrier_preferences
        FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

      -- ─── 3. KYC DOCUMENTS ────────────────────────────────────────────
      CREATE TABLE IF NOT EXISTS public.kyc_documents (
        id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id             TEXT NOT NULL UNIQUE,
        -- Паспорт / ID
        passport_front_url  TEXT,
        passport_back_url   TEXT,
        selfie_url          TEXT,
        -- Для перевозчиков
        driver_license_url  TEXT,
        vehicle_doc_url     TEXT,
        company_reg_url     TEXT,   -- свидетельство о регистрации
        -- Статус верификации
        status              TEXT DEFAULT 'pending',  -- pending, verified, rejected
        rejection_reason    TEXT,
        verified_at         TIMESTAMPTZ,
        verified_by         TEXT,
        -- Метаданные
        full_name           TEXT,
        birth_date          DATE,
        passport_number     TEXT,
        inn                 TEXT,  -- ИНН для юрлиц
        created_at          TIMESTAMPTZ DEFAULT now() NOT NULL,
        updated_at          TIMESTAMPTZ DEFAULT now() NOT NULL
      );
      ALTER TABLE public.kyc_documents DISABLE ROW LEVEL SECURITY;
      DROP TRIGGER IF EXISTS trg_kyc_docs_updated_at ON public.kyc_documents;
      CREATE TRIGGER trg_kyc_docs_updated_at
        BEFORE UPDATE ON public.kyc_documents
        FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

      -- ─── 4. PUSH SUBSCRIPTIONS ────────────────────────────────────────
      CREATE TABLE IF NOT EXISTS public.push_subscriptions (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id     TEXT NOT NULL,
        endpoint    TEXT NOT NULL,
        p256dh      TEXT NOT NULL,
        auth        TEXT NOT NULL,
        created_at  TIMESTAMPTZ DEFAULT now() NOT NULL,
        UNIQUE(user_id, endpoint)
      );
      ALTER TABLE public.push_subscriptions DISABLE ROW LEVEL SECURITY;

      -- ─── 5. PROMO USAGES ─────────────────────────────────────────────
      CREATE TABLE IF NOT EXISTS public.promo_usages (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id       TEXT NOT NULL,
        promo_code_id UUID REFERENCES public.promo_codes(id) ON DELETE CASCADE,
        order_id      UUID REFERENCES public.orders(id) ON DELETE SET NULL,
        discount_amount DECIMAL(12,2),
        used_at       TIMESTAMPTZ DEFAULT now() NOT NULL,
        UNIQUE(user_id, promo_code_id)
      );
      ALTER TABLE public.promo_usages DISABLE ROW LEVEL SECURITY;

      -- ─── 6. DOCUMENT TYPES for logistics_documents ──────────────────
      -- Добавляем enum значения если не существуют
      -- Логистические документы: накладная, счёт-фактура, договор, акт,
      --   страховка, таможня, путевой лист
      -- Документы водителя: права, паспорт, мед.справка, трудовой договор
      -- Документы ТС: свидетельство регистрации, техосмотр, страховка

      -- Добавляем колонку doc_type если не существует
      ALTER TABLE public.logistics_documents
        ADD COLUMN IF NOT EXISTS doc_subtype TEXT,   -- конкретный подтип документа
        ADD COLUMN IF NOT EXISTS entity_name TEXT,   -- название организации / ФИО
        ADD COLUMN IF NOT EXISTS doc_number  TEXT,   -- номер документа
        ADD COLUMN IF NOT EXISTS issued_date DATE,   -- дата выдачи
        ADD COLUMN IF NOT EXISTS expiry_date DATE,   -- срок действия
        ADD COLUMN IF NOT EXISTS issuing_authority TEXT, -- кем выдан
        ADD COLUMN IF NOT EXISTS is_required BOOLEAN DEFAULT true,
        ADD COLUMN IF NOT EXISTS notes      TEXT;

      -- ─── 7. DRIVER DOCUMENTS TABLE ───────────────────────────────────
      CREATE TABLE IF NOT EXISTS public.driver_documents (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        driver_id        UUID REFERENCES public.drivers(id) ON DELETE CASCADE,
        user_id          TEXT NOT NULL,          -- driver's user_id
        doc_type         TEXT NOT NULL,          -- 'driver_license', 'passport', 'medical_certificate', 'contract', 'tachograph_card'
        doc_number       TEXT,
        issued_date      DATE,
        expiry_date      DATE,
        issuing_authority TEXT,
        file_path        TEXT,                   -- path in storage bucket
        file_url         TEXT,                   -- public/signed URL
        status           TEXT DEFAULT 'missing', -- missing, uploaded, approved, rejected
        rejection_reason TEXT,
        is_required      BOOLEAN DEFAULT true,
        reviewed_by      TEXT,
        reviewed_at      TIMESTAMPTZ,
        created_at       TIMESTAMPTZ DEFAULT now() NOT NULL,
        updated_at       TIMESTAMPTZ DEFAULT now() NOT NULL
      );
      ALTER TABLE public.driver_documents DISABLE ROW LEVEL SECURITY;
      CREATE INDEX IF NOT EXISTS idx_driver_docs_driver_id ON public.driver_documents(driver_id);
      CREATE INDEX IF NOT EXISTS idx_driver_docs_user_id   ON public.driver_documents(user_id);
      DROP TRIGGER IF EXISTS trg_driver_docs_updated_at ON public.driver_documents;
      CREATE TRIGGER trg_driver_docs_updated_at
        BEFORE UPDATE ON public.driver_documents
        FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

      -- ─── 8. VEHICLE DOCUMENTS TABLE ──────────────────────────────────
      CREATE TABLE IF NOT EXISTS public.vehicle_documents (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        vehicle_id       UUID REFERENCES public.vehicles(id) ON DELETE CASCADE,
        carrier_user_id  TEXT NOT NULL,
        doc_type         TEXT NOT NULL,          -- 'registration', 'inspection', 'insurance', 'waybill'
        doc_number       TEXT,
        issued_date      DATE,
        expiry_date      DATE,
        issuing_authority TEXT,
        file_path        TEXT,
        file_url         TEXT,
        status           TEXT DEFAULT 'missing',
        rejection_reason TEXT,
        is_required      BOOLEAN DEFAULT true,
        reviewed_by      TEXT,
        reviewed_at      TIMESTAMPTZ,
        created_at       TIMESTAMPTZ DEFAULT now() NOT NULL,
        updated_at       TIMESTAMPTZ DEFAULT now() NOT NULL
      );
      ALTER TABLE public.vehicle_documents DISABLE ROW LEVEL SECURITY;
      CREATE INDEX IF NOT EXISTS idx_vehicle_docs_vehicle_id ON public.vehicle_documents(vehicle_id);
      DROP TRIGGER IF EXISTS trg_vehicle_docs_updated_at ON public.vehicle_documents;
      CREATE TRIGGER trg_vehicle_docs_updated_at
        BEFORE UPDATE ON public.vehicle_documents
        FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

      -- ─── 9. ORDER DOCUMENTS (накладные, акты, договоры) ──────────────
      -- logistics_documents уже существует — просто добавляем индексы и типы данных
      -- Убеждаемся что для каждого заказа можно добавить набор документов

      -- Добавляем предустановленные типы документов для порядков
      -- После создания заказа нужно вызвать функцию auto_create_order_docs()

      CREATE OR REPLACE FUNCTION public.auto_create_order_docs()
      RETURNS TRIGGER LANGUAGE plpgsql AS $$
      DECLARE
        doc_types TEXT[] := ARRAY[
          'waybill',          -- Накладная (ТТН)
          'invoice',          -- Счёт-фактура
          'contract',         -- Договор перевозки
          'acceptance_act'    -- Акт приёма-передачи
        ];
        dtype TEXT;
      BEGIN
        FOREACH dtype IN ARRAY doc_types LOOP
          INSERT INTO public.logistics_documents (
            order_id, doc_type, doc_category, status, is_required
          ) VALUES (
            NEW.id, dtype, 'cargo', 'missing', true
          )
          ON CONFLICT DO NOTHING;
        END LOOP;
        RETURN NEW;
      END;
      $$;

      DROP TRIGGER IF EXISTS trg_auto_order_docs ON public.orders;
      CREATE TRIGGER trg_auto_order_docs
        AFTER INSERT ON public.orders
        FOR EACH ROW EXECUTE FUNCTION public.auto_create_order_docs();

      -- ─── 10. AUTO-CREATE DRIVER DOCS when driver added ───────────────
      CREATE OR REPLACE FUNCTION public.auto_create_driver_docs()
      RETURNS TRIGGER LANGUAGE plpgsql AS $$
      DECLARE
        doc_types TEXT[] := ARRAY[
          'driver_license',          -- Водительское удостоверение
          'passport',         -- Паспорт
          'medical_certificate',          -- Медицинская справка
          'employment_contract', -- Трудовой договор
          'tachograph_card'   -- Карточка водителя (тахограф)
        ];
        dtype TEXT;
      BEGIN
        FOREACH dtype IN ARRAY doc_types LOOP
          INSERT INTO public.driver_documents (
            driver_id, user_id, doc_type, status, is_required
          ) VALUES (
            NEW.id, NEW.user_id, dtype, 'missing', true
          )
          ON CONFLICT DO NOTHING;
        END LOOP;
        RETURN NEW;
      END;
      $$;

      DROP TRIGGER IF EXISTS trg_auto_driver_docs ON public.drivers;
      CREATE TRIGGER trg_auto_driver_docs
        AFTER INSERT ON public.drivers
        FOR EACH ROW EXECUTE FUNCTION public.auto_create_driver_docs();

      -- ─── 11. AUTO-CREATE VEHICLE DOCS when vehicle added ─────────────
      CREATE OR REPLACE FUNCTION public.auto_create_vehicle_docs()
      RETURNS TRIGGER LANGUAGE plpgsql AS $$
      DECLARE
        doc_types TEXT[] := ARRAY[
          'registration',     -- Свидетельство о регистрации ТС
          'technical_inspection', -- Технический осмотр (ТО)
          'insurance',        -- Страховой полис (ОСАГО/КАСКО)
          'trip_waybill'        -- Путевой лист
        ];
        dtype TEXT;
      BEGIN
        FOREACH dtype IN ARRAY doc_types LOOP
          INSERT INTO public.vehicle_documents (
            vehicle_id, carrier_user_id, doc_type, status, is_required
          ) VALUES (
            NEW.id, NEW.carrier_user_id, dtype, 'missing', true
          )
          ON CONFLICT DO NOTHING;
        END LOOP;
        RETURN NEW;
      END;
      $$;

      DROP TRIGGER IF EXISTS trg_auto_vehicle_docs ON public.vehicles;
      CREATE TRIGGER trg_auto_vehicle_docs
        AFTER INSERT ON public.vehicles
        FOR EACH ROW EXECUTE FUNCTION public.auto_create_vehicle_docs();

      -- ─── 12. FAVORITE CARRIERS ───────────────────────────────────────
      CREATE TABLE IF NOT EXISTS public.favorite_carriers (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id   TEXT NOT NULL,          -- Firebase UID of client
        carrier_id  TEXT NOT NULL,          -- Firebase UID of carrier
        created_at  TIMESTAMPTZ DEFAULT now() NOT NULL,
        UNIQUE(client_id, carrier_id)
      );
      ALTER TABLE public.favorite_carriers DISABLE ROW LEVEL SECURITY;
      CREATE INDEX IF NOT EXISTS idx_fav_carriers_client ON public.favorite_carriers(client_id);
      CREATE INDEX IF NOT EXISTS idx_fav_carriers_carrier ON public.favorite_carriers(carrier_id);

      -- ─── 13. AI CONVERSATIONS ────────────────────────────────────────
      CREATE TABLE IF NOT EXISTS public.ai_conversations (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id     TEXT NOT NULL,          -- Firebase UID
        messages    JSONB NOT NULL DEFAULT '[]',
        created_at  TIMESTAMPTZ DEFAULT now() NOT NULL,
        updated_at  TIMESTAMPTZ DEFAULT now() NOT NULL,
        UNIQUE(user_id)                     -- one conversation per user (we use upsert)
      );
      ALTER TABLE public.ai_conversations DISABLE ROW LEVEL SECURITY;
      CREATE INDEX IF NOT EXISTS idx_ai_conv_user ON public.ai_conversations(user_id);
      DROP TRIGGER IF EXISTS trg_ai_conv_updated_at ON public.ai_conversations;
      CREATE TRIGGER trg_ai_conv_updated_at
        BEFORE UPDATE ON public.ai_conversations
        FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

      -- ─── 14. AI CHAT LOGS ────────────────────────────────────────────
      CREATE TABLE IF NOT EXISTS public.ai_chat_logs (
        id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id             TEXT NOT NULL,
        question            TEXT,
        response_time_ms    INTEGER,
        satisfaction_rating INTEGER,        -- 1-5 stars
        created_at          TIMESTAMPTZ DEFAULT now() NOT NULL
      );
      ALTER TABLE public.ai_chat_logs DISABLE ROW LEVEL SECURITY;

      -- ─── 15. REAL-TIME TRACKING TABLES ──────────────────────────────

      -- Live driver position (1 row per deal, upserted continuously)
      CREATE TABLE IF NOT EXISTS public.vehicle_locations (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        deal_id     TEXT NOT NULL UNIQUE,   -- one current position per deal
        driver_id   TEXT NOT NULL,
        lat         DECIMAL(10,7) NOT NULL,
        lng         DECIMAL(10,7) NOT NULL,
        speed       DECIMAL(6,2)  DEFAULT 0,    -- km/h
        heading     DECIMAL(6,2)  DEFAULT 0,    -- degrees 0-360
        accuracy    DECIMAL(8,2)  DEFAULT 0,    -- metres
        status      TEXT          DEFAULT 'driving',
        updated_at  TIMESTAMPTZ   DEFAULT now() NOT NULL
      );
      ALTER TABLE public.vehicle_locations DISABLE ROW LEVEL SECURITY;
      CREATE INDEX IF NOT EXISTS idx_veh_loc_deal     ON public.vehicle_locations(deal_id);
      CREATE INDEX IF NOT EXISTS idx_veh_loc_driver   ON public.vehicle_locations(driver_id);

      -- Full movement history (insert every 10 s while navigating)
      CREATE TABLE IF NOT EXISTS public.shipment_tracking_history (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        deal_id     TEXT NOT NULL,
        driver_id   TEXT NOT NULL,
        lat         DECIMAL(10,7) NOT NULL,
        lng         DECIMAL(10,7) NOT NULL,
        speed       DECIMAL(6,2)  DEFAULT 0,
        heading     DECIMAL(6,2)  DEFAULT 0,
        status      TEXT          DEFAULT 'driving',
        recorded_at TIMESTAMPTZ   DEFAULT now() NOT NULL
      );
      ALTER TABLE public.shipment_tracking_history DISABLE ROW LEVEL SECURITY;
      CREATE INDEX IF NOT EXISTS idx_track_hist_deal    ON public.shipment_tracking_history(deal_id);
      CREATE INDEX IF NOT EXISTS idx_track_hist_driver  ON public.shipment_tracking_history(driver_id);
      CREATE INDEX IF NOT EXISTS idx_track_hist_time    ON public.shipment_tracking_history(recorded_at DESC);

      -- Driver status changes log
      CREATE TABLE IF NOT EXISTS public.driver_status_log (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        deal_id     TEXT NOT NULL,
        driver_id   TEXT NOT NULL,
        status      TEXT NOT NULL,  -- driving, loading, resting, customs, break, problem, idle
        logged_at   TIMESTAMPTZ DEFAULT now() NOT NULL
      );
      ALTER TABLE public.driver_status_log DISABLE ROW LEVEL SECURITY;
      CREATE INDEX IF NOT EXISTS idx_status_log_deal ON public.driver_status_log(deal_id);

      -- Geofence events (auto-detected zone arrivals/departures)
      CREATE TABLE IF NOT EXISTS public.geofence_events (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        deal_id     TEXT NOT NULL,
        driver_id   TEXT NOT NULL,
        zone_id     TEXT NOT NULL,
        zone_name   TEXT NOT NULL,
        event_type  TEXT NOT NULL,  -- 'enter' | 'exit'
        lat         DECIMAL(10,7),
        lng         DECIMAL(10,7),
        occurred_at TIMESTAMPTZ DEFAULT now() NOT NULL
      );
      ALTER TABLE public.geofence_events DISABLE ROW LEVEL SECURITY;
      CREATE INDEX IF NOT EXISTS idx_geo_events_deal ON public.geofence_events(deal_id);

      GRANT ALL ON public.vehicle_locations           TO anon, authenticated;
      GRANT ALL ON public.shipment_tracking_history   TO anon, authenticated;
      GRANT ALL ON public.driver_status_log           TO anon, authenticated;
      GRANT ALL ON public.geofence_events             TO anon, authenticated;

      -- ─── 17. GRANT permissions (all tables) ──────────────────────────
      GRANT ALL ON public.carrier_preferences  TO anon, authenticated;
      GRANT ALL ON public.kyc_documents        TO anon, authenticated;
      GRANT ALL ON public.push_subscriptions   TO anon, authenticated;
      GRANT ALL ON public.promo_usages         TO anon, authenticated;
      GRANT ALL ON public.driver_documents     TO anon, authenticated;
      GRANT ALL ON public.vehicle_documents    TO anon, authenticated;
      GRANT ALL ON public.favorite_carriers    TO anon, authenticated;
      GRANT ALL ON public.ai_conversations     TO anon, authenticated;
      GRANT ALL ON public.ai_chat_logs         TO anon, authenticated;

      GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

      SELECT 'PATCH applied successfully ✅' AS result;
