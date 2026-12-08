export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      ai_usage: {
        Row: {
          created_at: string;
          est_cost_paise: number;
          id: number;
          input_tokens: number | null;
          model: string;
          ok: boolean;
          output_tokens: number | null;
          profile_id: string | null;
          task: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          est_cost_paise: number;
          id?: number;
          input_tokens?: number | null;
          model: string;
          ok: boolean;
          output_tokens?: number | null;
          profile_id?: string | null;
          task: string;
        };
        Update: {
          created_at?: string;
          est_cost_paise?: number;
          id?: number;
          input_tokens?: number | null;
          model?: string;
          ok?: boolean;
          output_tokens?: number | null;
          profile_id?: string | null;
          task?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ai_usage_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      approvals: {
        Row: {
          channel: Database["public"]["Enums"]["channel"];
          created_at: string;
          id: string;
          on_behalf: boolean;
          revision_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          channel: Database["public"]["Enums"]["channel"];
          created_at?: string;
          id?: string;
          on_behalf?: boolean;
          revision_id: string;
          user_id: string;
        };
        Update: {
          channel?: Database["public"]["Enums"]["channel"];
          created_at?: string;
          id?: string;
          on_behalf?: boolean;
          revision_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "approvals_revision_id_fkey";
            columns: ["revision_id"];
            isOneToOne: true;
            referencedRelation: "revisions";
            referencedColumns: ["id"];
          },
        ];
      };
      change_requests: {
        Row: {
          audio_path: string | null;
          base_revision_id: string;
          channel: Database["public"]["Enums"]["channel"];
          created_at: string;
          created_by: string | null;
          id: string;
          interpretation: Json | null;
          post_id: string;
          result_revision_id: string | null;
          status: string;
          text: string | null;
        };
        ComputedFields: never;
        Insert: {
          audio_path?: string | null;
          base_revision_id: string;
          channel: Database["public"]["Enums"]["channel"];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          interpretation?: Json | null;
          post_id: string;
          result_revision_id?: string | null;
          status?: string;
          text?: string | null;
        };
        Update: {
          audio_path?: string | null;
          base_revision_id?: string;
          channel?: Database["public"]["Enums"]["channel"];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          interpretation?: Json | null;
          post_id?: string;
          result_revision_id?: string | null;
          status?: string;
          text?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "change_requests_base_revision_id_fkey";
            columns: ["base_revision_id"];
            isOneToOne: false;
            referencedRelation: "revisions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "change_requests_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "change_requests_result_revision_id_fkey";
            columns: ["result_revision_id"];
            isOneToOne: false;
            referencedRelation: "revisions";
            referencedColumns: ["id"];
          },
        ];
      };
      clerk_identities: {
        Row: {
          clerk_user_id: string;
          created_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          clerk_user_id: string;
          created_at?: string;
          user_id: string;
        };
        Update: {
          clerk_user_id?: string;
          created_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      compliance_events: {
        Row: {
          created_at: string;
          details: NonNullable<Json>;
          event: string;
          id: number;
          revision_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          details?: NonNullable<Json>;
          event: string;
          id?: number;
          revision_id: string;
        };
        Update: {
          created_at?: string;
          details?: NonNullable<Json>;
          event?: string;
          id?: number;
          revision_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "compliance_events_revision_id_fkey";
            columns: ["revision_id"];
            isOneToOne: false;
            referencedRelation: "revisions";
            referencedColumns: ["id"];
          },
        ];
      };
      device_links: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string;
          id: string;
          profile_id: string;
          token_hash: string;
          used_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at: string;
          id?: string;
          profile_id: string;
          token_hash: string;
          used_at?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          id?: string;
          profile_id?: string;
          token_hash?: string;
          used_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "device_links_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      export_events: {
        Row: {
          channel: Database["public"]["Enums"]["channel"];
          client_event_id: string | null;
          created_at: string;
          error: string | null;
          id: string;
          kind: Database["public"]["Enums"]["export_kind"];
          ok: boolean;
          post_id: string;
          revision_id: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          channel: Database["public"]["Enums"]["channel"];
          client_event_id?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["export_kind"];
          ok: boolean;
          post_id: string;
          revision_id: string;
          user_id?: string | null;
        };
        Update: {
          channel?: Database["public"]["Enums"]["channel"];
          client_event_id?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["export_kind"];
          ok?: boolean;
          post_id?: string;
          revision_id?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "export_events_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "export_events_revision_id_fkey";
            columns: ["revision_id"];
            isOneToOne: false;
            referencedRelation: "revisions";
            referencedColumns: ["id"];
          },
        ];
      };
      jobs: {
        Row: {
          attempts: number;
          created_at: string;
          finished_at: string | null;
          id: number;
          key: string;
          last_error: string | null;
          locked_at: string | null;
          payload: NonNullable<Json>;
          run_after: string;
          status: string;
          type: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          created_at?: string;
          finished_at?: string | null;
          id?: number;
          key: string;
          last_error?: string | null;
          locked_at?: string | null;
          payload?: NonNullable<Json>;
          run_after?: string;
          status?: string;
          type: string;
        };
        Update: {
          attempts?: number;
          created_at?: string;
          finished_at?: string | null;
          id?: number;
          key?: string;
          last_error?: string | null;
          locked_at?: string | null;
          payload?: NonNullable<Json>;
          run_after?: string;
          status?: string;
          type?: string;
        };
        Relationships: [];
      };
      occasions: {
        Row: {
          caption_facts: NonNullable<Json>;
          category: Database["public"]["Enums"]["occasion_category"];
          created_at: string;
          hold_reason: string | null;
          id: string;
          name_en: string;
          name_hi: string;
          observed_on: string;
          rule_version: number;
          scope_region_ids: string[] | null;
          scope_state_codes: string[] | null;
          slug: string;
          sources: NonNullable<Json>;
          status: Database["public"]["Enums"]["occasion_status"];
          tone: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          caption_facts?: NonNullable<Json>;
          category: Database["public"]["Enums"]["occasion_category"];
          created_at?: string;
          hold_reason?: string | null;
          id?: string;
          name_en: string;
          name_hi: string;
          observed_on: string;
          rule_version?: number;
          scope_region_ids?: string[] | null;
          scope_state_codes?: string[] | null;
          slug: string;
          sources?: NonNullable<Json>;
          status?: Database["public"]["Enums"]["occasion_status"];
          tone?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          caption_facts?: NonNullable<Json>;
          category?: Database["public"]["Enums"]["occasion_category"];
          created_at?: string;
          hold_reason?: string | null;
          id?: string;
          name_en?: string;
          name_hi?: string;
          observed_on?: string;
          rule_version?: number;
          scope_region_ids?: string[] | null;
          scope_state_codes?: string[] | null;
          slug?: string;
          sources?: NonNullable<Json>;
          status?: Database["public"]["Enums"]["occasion_status"];
          tone?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [];
      };
      org_members: {
        Row: {
          created_at: string;
          org_id: string;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          org_id: string;
          role: Database["public"]["Enums"]["member_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          org_id?: string;
          role?: Database["public"]["Enums"]["member_role"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "org_members_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      organizations: {
        Row: {
          created_at: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      photos: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          height: number | null;
          id: string;
          profile_id: string;
          quality: number | null;
          sha256: string;
          source: Database["public"]["Enums"]["photo_source"];
          status: Database["public"]["Enums"]["photo_status"];
          storage_path: string;
          tags: NonNullable<Json>;
          width: number | null;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          height?: number | null;
          id?: string;
          profile_id: string;
          quality?: number | null;
          sha256: string;
          source: Database["public"]["Enums"]["photo_source"];
          status?: Database["public"]["Enums"]["photo_status"];
          storage_path: string;
          tags?: NonNullable<Json>;
          width?: number | null;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          height?: number | null;
          id?: string;
          profile_id?: string;
          quality?: number | null;
          sha256?: string;
          source?: Database["public"]["Enums"]["photo_source"];
          status?: Database["public"]["Enums"]["photo_status"];
          storage_path?: string;
          tags?: NonNullable<Json>;
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "photos_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      posts: {
        Row: {
          created_at: string;
          current_revision_id: string | null;
          id: string;
          kind: Database["public"]["Enums"]["post_kind"];
          local_date: string;
          occasion_id: string | null;
          profile_id: string;
          rank: number | null;
          recap_id: string | null;
          status: Database["public"]["Enums"]["post_status"];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          current_revision_id?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["post_kind"];
          local_date: string;
          occasion_id?: string | null;
          profile_id: string;
          rank?: number | null;
          recap_id?: string | null;
          status?: Database["public"]["Enums"]["post_status"];
        };
        Update: {
          created_at?: string;
          current_revision_id?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["post_kind"];
          local_date?: string;
          occasion_id?: string | null;
          profile_id?: string;
          rank?: number | null;
          recap_id?: string | null;
          status?: Database["public"]["Enums"]["post_status"];
        };
        Relationships: [
          {
            foreignKeyName: "posts_current_rev_fk";
            columns: ["current_revision_id"];
            isOneToOne: false;
            referencedRelation: "revisions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "posts_occasion_id_fkey";
            columns: ["occasion_id"];
            isOneToOne: false;
            referencedRelation: "occasions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "posts_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "posts_recap_fk";
            columns: ["recap_id"];
            isOneToOne: false;
            referencedRelation: "recaps";
            referencedColumns: ["id"];
          },
        ];
      };
      profile_members: {
        Row: {
          can_approve: boolean;
          created_at: string;
          profile_id: string;
          role: Database["public"]["Enums"]["profile_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          can_approve?: boolean;
          created_at?: string;
          profile_id: string;
          role: Database["public"]["Enums"]["profile_role"];
          user_id: string;
        };
        Update: {
          can_approve?: boolean;
          created_at?: string;
          profile_id?: string;
          role?: Database["public"]["Enums"]["profile_role"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profile_members_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profile_occasion_overrides: {
        Row: {
          include: boolean;
          occasion_id: string;
          profile_id: string;
        };
        ComputedFields: never;
        Insert: {
          include: boolean;
          occasion_id: string;
          profile_id: string;
        };
        Update: {
          include?: boolean;
          occasion_id?: string;
          profile_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profile_occasion_overrides_occasion_id_fkey";
            columns: ["occasion_id"];
            isOneToOne: false;
            referencedRelation: "occasions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profile_occasion_overrides_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          active: boolean;
          ai_budget_paise: number;
          brief_time: string;
          caption_langs: Database["public"]["Enums"]["lang"][];
          constituency_en: string | null;
          constituency_hi: string | null;
          created_at: string;
          designation_en: string | null;
          designation_hi: string | null;
          election_mode_from: string | null;
          election_mode_to: string | null;
          id: string;
          name_en: string;
          name_hi: string;
          occasion_categories: string[];
          onboarding_step: string;
          org_id: string;
          primary_lang: Database["public"]["Enums"]["lang"];
          profile_photo_id: string | null;
          region_ids: string[];
          style_profile: NonNullable<Json>;
          whatsapp_e164: string | null;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          ai_budget_paise?: number;
          brief_time?: string;
          caption_langs?: Database["public"]["Enums"]["lang"][];
          constituency_en?: string | null;
          constituency_hi?: string | null;
          created_at?: string;
          designation_en?: string | null;
          designation_hi?: string | null;
          election_mode_from?: string | null;
          election_mode_to?: string | null;
          id?: string;
          name_en: string;
          name_hi: string;
          occasion_categories?: string[];
          onboarding_step?: string;
          org_id: string;
          primary_lang?: Database["public"]["Enums"]["lang"];
          profile_photo_id?: string | null;
          region_ids: string[];
          style_profile?: NonNullable<Json>;
          whatsapp_e164?: string | null;
        };
        Update: {
          active?: boolean;
          ai_budget_paise?: number;
          brief_time?: string;
          caption_langs?: Database["public"]["Enums"]["lang"][];
          constituency_en?: string | null;
          constituency_hi?: string | null;
          created_at?: string;
          designation_en?: string | null;
          designation_hi?: string | null;
          election_mode_from?: string | null;
          election_mode_to?: string | null;
          id?: string;
          name_en?: string;
          name_hi?: string;
          occasion_categories?: string[];
          onboarding_step?: string;
          org_id?: string;
          primary_lang?: Database["public"]["Enums"]["lang"];
          profile_photo_id?: string | null;
          region_ids?: string[];
          style_profile?: NonNullable<Json>;
          whatsapp_e164?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_org_id_fkey";
            columns: ["org_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_profile_photo_id_fkey";
            columns: ["profile_photo_id"];
            isOneToOne: false;
            referencedRelation: "photos";
            referencedColumns: ["id"];
          },
        ];
      };
      publications: {
        Row: {
          created_at: string | null;
          destination: string;
          id: string;
          provider_post_id: string | null;
          revision_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          destination: string;
          id?: string;
          provider_post_id?: string | null;
          revision_id: string;
          status: string;
        };
        Update: {
          created_at?: string | null;
          destination?: string;
          id?: string;
          provider_post_id?: string | null;
          revision_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "publications_revision_id_fkey";
            columns: ["revision_id"];
            isOneToOne: false;
            referencedRelation: "revisions";
            referencedColumns: ["id"];
          },
        ];
      };
      push_subscriptions: {
        Row: {
          created_at: string;
          device_label: string | null;
          endpoint: string;
          id: string;
          keys: NonNullable<Json>;
          last_ok_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          device_label?: string | null;
          endpoint: string;
          id?: string;
          keys: NonNullable<Json>;
          last_ok_at?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          device_label?: string | null;
          endpoint?: string;
          id?: string;
          keys?: NonNullable<Json>;
          last_ok_at?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      recaps: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          photo_ids: string[];
          press_note: string | null;
          profile_id: string;
          selected_photo_ids: string[] | null;
          status: string;
          title: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          photo_ids: string[];
          press_note?: string | null;
          profile_id: string;
          selected_photo_ids?: string[] | null;
          status?: string;
          title?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          photo_ids?: string[];
          press_note?: string | null;
          profile_id?: string;
          selected_photo_ids?: string[] | null;
          status?: string;
          title?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "recaps_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      regions: {
        Row: {
          id: string;
          name_en: string;
          name_hi: string;
          state_code: string;
        };
        ComputedFields: never;
        Insert: {
          id: string;
          name_en: string;
          name_hi: string;
          state_code: string;
        };
        Update: {
          id?: string;
          name_en?: string;
          name_hi?: string;
          state_code?: string;
        };
        Relationships: [];
      };
      revisions: {
        Row: {
          ai_meta: NonNullable<Json>;
          caption: string;
          created_at: string;
          created_by: string | null;
          headline: string | null;
          id: string;
          label_ai_generated: boolean;
          lang: Database["public"]["Enums"]["lang"];
          n: number;
          parent_revision_id: string | null;
          photo_id: string | null;
          post_id: string;
          poster_paths: Json | null;
          render_inputs_hash: string | null;
          render_status: string;
          source: Database["public"]["Enums"]["revision_source"];
          template_id: string;
          template_version: number;
        };
        ComputedFields: never;
        Insert: {
          ai_meta?: NonNullable<Json>;
          caption: string;
          created_at?: string;
          created_by?: string | null;
          headline?: string | null;
          id?: string;
          label_ai_generated?: boolean;
          lang: Database["public"]["Enums"]["lang"];
          n: number;
          parent_revision_id?: string | null;
          photo_id?: string | null;
          post_id: string;
          poster_paths?: Json | null;
          render_inputs_hash?: string | null;
          render_status?: string;
          source: Database["public"]["Enums"]["revision_source"];
          template_id: string;
          template_version: number;
        };
        Update: {
          ai_meta?: NonNullable<Json>;
          caption?: string;
          created_at?: string;
          created_by?: string | null;
          headline?: string | null;
          id?: string;
          label_ai_generated?: boolean;
          lang?: Database["public"]["Enums"]["lang"];
          n?: number;
          parent_revision_id?: string | null;
          photo_id?: string | null;
          post_id?: string;
          poster_paths?: Json | null;
          render_inputs_hash?: string | null;
          render_status?: string;
          source?: Database["public"]["Enums"]["revision_source"];
          template_id?: string;
          template_version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "revisions_parent_revision_id_fkey";
            columns: ["parent_revision_id"];
            isOneToOne: false;
            referencedRelation: "revisions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "revisions_photo_id_fkey";
            columns: ["photo_id"];
            isOneToOne: false;
            referencedRelation: "photos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "revisions_post_id_fkey";
            columns: ["post_id"];
            isOneToOne: false;
            referencedRelation: "posts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "revisions_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "templates";
            referencedColumns: ["id"];
          },
        ];
      };
      templates: {
        Row: {
          active: boolean;
          background_ai_generated: boolean;
          categories: Database["public"]["Enums"]["occasion_category"][];
          formats: string[];
          id: string;
          occasion_slugs: string[] | null;
          spec: NonNullable<Json>;
          tone: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          background_ai_generated?: boolean;
          categories: Database["public"]["Enums"]["occasion_category"][];
          formats?: string[];
          id: string;
          occasion_slugs?: string[] | null;
          spec: NonNullable<Json>;
          tone: string;
          version?: number;
        };
        Update: {
          active?: boolean;
          background_ai_generated?: boolean;
          categories?: Database["public"]["Enums"]["occasion_category"][];
          formats?: string[];
          id?: string;
          occasion_slugs?: string[] | null;
          spec?: NonNullable<Json>;
          tone?: string;
          version?: number;
        };
        Relationships: [];
      };
      wa_contacts: {
        Row: {
          e164: string;
          last_inbound_at: string | null;
          opted_in_at: string | null;
          profile_id: string | null;
          state: string;
          state_context: NonNullable<Json>;
          state_expires_at: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          e164: string;
          last_inbound_at?: string | null;
          opted_in_at?: string | null;
          profile_id?: string | null;
          state?: string;
          state_context?: NonNullable<Json>;
          state_expires_at?: string | null;
          user_id?: string | null;
        };
        Update: {
          e164?: string;
          last_inbound_at?: string | null;
          opted_in_at?: string | null;
          profile_id?: string | null;
          state?: string;
          state_context?: NonNullable<Json>;
          state_expires_at?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "wa_contacts_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      wa_messages: {
        Row: {
          created_at: string;
          direction: string;
          e164: string;
          error: Json | null;
          id: string;
          payload: NonNullable<Json>;
          profile_id: string | null;
          purpose: string | null;
          ref_revision_id: string | null;
          status: string | null;
          type: string;
          wamid: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          direction: string;
          e164: string;
          error?: Json | null;
          id?: string;
          payload: NonNullable<Json>;
          profile_id?: string | null;
          purpose?: string | null;
          ref_revision_id?: string | null;
          status?: string | null;
          type: string;
          wamid?: string | null;
        };
        Update: {
          created_at?: string;
          direction?: string;
          e164?: string;
          error?: Json | null;
          id?: string;
          payload?: NonNullable<Json>;
          profile_id?: string | null;
          purpose?: string | null;
          ref_revision_id?: string | null;
          status?: string | null;
          type?: string;
          wamid?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "wa_messages_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wa_messages_ref_revision_id_fkey";
            columns: ["ref_revision_id"];
            isOneToOne: false;
            referencedRelation: "revisions";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      auth_user_id_by_email: { Args: { p_email: string }; Returns: string };
      can_approve: { Args: { p_profile: string }; Returns: boolean };
      can_approve_as: { Args: { p_profile: string; p_user: string }; Returns: boolean };
      claim_jobs: {
        Args: { p_key_prefix?: string; p_limit: number; p_now?: string; p_stale?: string };
        Returns: {
          attempts: number;
          created_at: string;
          finished_at: string | null;
          id: number;
          key: string;
          last_error: string | null;
          locked_at: string | null;
          payload: NonNullable<Json>;
          run_after: string;
          status: string;
          type: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "jobs";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      is_org_member: { Args: { p_org: string }; Returns: boolean };
      my_profiles: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          name_en: string;
          name_hi: string;
          role: Database["public"]["Enums"]["profile_role"];
        }[];
      };
      org_role_of: { Args: { p_org: string }; Returns: Database["public"]["Enums"]["member_role"] };
      post_profile: { Args: { p_post: string }; Returns: string };
      profile_access: {
        Args: { p_profile: string };
        Returns: Database["public"]["Enums"]["profile_role"];
      };
      profile_org: { Args: { p_profile: string }; Returns: string };
      revision_profile: { Args: { p_revision: string }; Returns: string };
      storage_path_profile: { Args: { p_name: string }; Returns: string };
    };
    Enums: {
      channel: "pwa" | "whatsapp" | "console" | "system";
      export_kind:
        "share_sheet" | "download" | "copy_caption" | "wa_forward_copy" | "user_marked_shared";
      lang: "hi" | "en";
      member_role: "org_admin" | "editor" | "approver" | "support";
      occasion_category:
        | "festival"
        | "national"
        | "commemoration"
        | "local"
        | "condolence"
        | "congratulation"
        | "vrat";
      occasion_status: "draft" | "verified" | "held" | "retired";
      photo_source: "console" | "pwa" | "whatsapp";
      photo_status: "pending" | "approved" | "retired";
      post_kind: "occasion" | "recap" | "request";
      post_status: "draft" | "approved" | "shared" | "skipped" | "published";
      profile_role: "owner" | "editor" | "approver";
      revision_source: "template" | "ai" | "user";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      channel: ["pwa", "whatsapp", "console", "system"],
      export_kind: [
        "share_sheet",
        "download",
        "copy_caption",
        "wa_forward_copy",
        "user_marked_shared",
      ],
      lang: ["hi", "en"],
      member_role: ["org_admin", "editor", "approver", "support"],
      occasion_category: [
        "festival",
        "national",
        "commemoration",
        "local",
        "condolence",
        "congratulation",
        "vrat",
      ],
      occasion_status: ["draft", "verified", "held", "retired"],
      photo_source: ["console", "pwa", "whatsapp"],
      photo_status: ["pending", "approved", "retired"],
      post_kind: ["occasion", "recap", "request"],
      post_status: ["draft", "approved", "shared", "skipped", "published"],
      profile_role: ["owner", "editor", "approver"],
      revision_source: ["template", "ai", "user"],
    },
  },
} as const;
