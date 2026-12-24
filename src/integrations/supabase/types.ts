export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "12.2.3"
  }
  public: {
    Tables: {
      account_deletions: {
        Row: {
          deleted_at: string
          feedback: string | null
          id: string
          metadata: Json | null
          reason: string | null
          user_id: string | null
          username: string | null
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          feedback?: string | null
          id?: string
          metadata?: Json | null
          reason?: string | null
          user_id?: string | null
          username?: string | null
        }
        Update: {
          deleted_at?: string
          feedback?: string | null
          id?: string
          metadata?: Json | null
          reason?: string | null
          user_id?: string | null
          username?: string | null
        }
        Relationships: []
      }
      admin_audit_logs: {
        Row: {
          action: string
          created_at: string | null
          id: string
          metadata: Json | null
          target_user_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          target_user_id?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          id?: string
          metadata?: Json | null
          target_user_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      donors: {
        Row: {
          amount_cents: number | null
          approved: boolean
          created_at: string
          display_name: string
          donation_id: string | null
          hidden: boolean | null
          id: string
          source: string
          thank_you_message: string | null
          tier: string | null
          tier_updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents?: number | null
          approved?: boolean
          created_at?: string
          display_name: string
          donation_id?: string | null
          hidden?: boolean | null
          id?: string
          source?: string
          thank_you_message?: string | null
          tier?: string | null
          tier_updated_at?: string | null
        }
        Update: {
          amount_cents?: number | null
          approved?: boolean
          created_at?: string
          display_name?: string
          donation_id?: string | null
          hidden?: boolean | null
          id?: string
          source?: string
          thank_you_message?: string | null
          tier?: string | null
          tier_updated_at?: string | null
        }
        Relationships: []
      }
      floor_shelf: {
        Row: {
          genres: string[] | null
          header_image: string | null
          id: number
          library_capsule: string | null
          metacritic_score: number | null
          name: string
          owners: number
          refreshed_at: string
          release_date: string | null
          sealed: number
          tags: string[] | null
        }
        ComputedFields: never
        Insert: {
          genres?: string[] | null
          header_image?: string | null
          id: number
          library_capsule?: string | null
          metacritic_score?: number | null
          name: string
          owners: number
          refreshed_at?: string
          release_date?: string | null
          sealed: number
          tags?: string[] | null
        }
        Update: {
          genres?: string[] | null
          header_image?: string | null
          id?: number
          library_capsule?: string | null
          metacritic_score?: number | null
          name?: string
          owners?: number
          refreshed_at?: string
          release_date?: string | null
          sealed?: number
          tags?: string[] | null
        }
        Relationships: []
      }
      game_dust_breakdowns: {
        Row: {
          age_score: number
          current_dust_score: number
          game_id: number
          game_name: string
          genre_score: number
          header_image: string | null
          id: string
          image_url: string | null
          last_calculated: string
          ownership_score: number
          playtime_factor: number
          playtime_minutes: number | null
          price_score: number
          quality_score: number
          release_date: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          age_score?: number
          current_dust_score?: number
          game_id: number
          game_name: string
          genre_score?: number
          header_image?: string | null
          id?: string
          image_url?: string | null
          last_calculated?: string
          ownership_score?: number
          playtime_factor?: number
          playtime_minutes?: number | null
          price_score?: number
          quality_score?: number
          release_date?: string | null
          user_id: string
        }
        Update: {
          age_score?: number
          current_dust_score?: number
          game_id?: number
          game_name?: string
          genre_score?: number
          header_image?: string | null
          id?: string
          image_url?: string | null
          last_calculated?: string
          ownership_score?: number
          playtime_factor?: number
          playtime_minutes?: number | null
          price_score?: number
          quality_score?: number
          release_date?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_dust_breakdowns_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      game_picks: {
        Row: {
          filters: Json | null
          game_id: number
          id: string
          minutes_at_pick: number | null
          picked_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          filters?: Json | null
          game_id: number
          id?: string
          minutes_at_pick?: number | null
          picked_at?: string
          user_id: string
        }
        Update: {
          filters?: Json | null
          game_id?: number
          id?: string
          minutes_at_pick?: number | null
          picked_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_picks_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_picks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_picks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "v_public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      game_prices: {
        Row: {
          app_id: number
          currency: string | null
          discount_percent: number | null
          final_price_cents: number | null
          initial_price_cents: number | null
          last_checked: string | null
          last_user_request: string | null
          priority_score: number | null
          user_request_count: number | null
        }
        ComputedFields: never
        Insert: {
          app_id: number
          currency?: string | null
          discount_percent?: number | null
          final_price_cents?: number | null
          initial_price_cents?: number | null
          last_checked?: string | null
          last_user_request?: string | null
          priority_score?: number | null
          user_request_count?: number | null
        }
        Update: {
          app_id?: number
          currency?: string | null
          discount_percent?: number | null
          final_price_cents?: number | null
          initial_price_cents?: number | null
          last_checked?: string | null
          last_user_request?: string | null
          priority_score?: number | null
          user_request_count?: number | null
        }
        Relationships: []
      }
      games: {
        Row: {
          categories: string[] | null
          created_at: string
          description: string | null
          developer: string[] | null
          genres: string[] | null
          header_image: string | null
          id: number
          image_url: string | null
          library_capsule: string | null
          library_capsule_checked_at: string | null
          metacritic_score: number | null
          min_requirements: Json | null
          name: string
          platforms: string[] | null
          price_cents: number | null
          publisher: string[] | null
          release_date: string | null
          steam_review_count: number | null
          steam_review_percent: number | null
          steam_review_score: number | null
          steam_reviews_checked_at: string | null
          tags: string[] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categories?: string[] | null
          created_at?: string
          description?: string | null
          developer?: string[] | null
          genres?: string[] | null
          header_image?: string | null
          id: number
          image_url?: string | null
          library_capsule?: string | null
          library_capsule_checked_at?: string | null
          metacritic_score?: number | null
          min_requirements?: Json | null
          name: string
          platforms?: string[] | null
          price_cents?: number | null
          publisher?: string[] | null
          release_date?: string | null
          steam_review_count?: number | null
          steam_review_percent?: number | null
          steam_review_score?: number | null
          steam_reviews_checked_at?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Update: {
          categories?: string[] | null
          created_at?: string
          description?: string | null
          developer?: string[] | null
          genres?: string[] | null
          header_image?: string | null
          id?: number
          image_url?: string | null
          library_capsule?: string | null
          library_capsule_checked_at?: string | null
          metacritic_score?: number | null
          min_requirements?: Json | null
          name?: string
          platforms?: string[] | null
          price_cents?: number | null
          publisher?: string[] | null
          release_date?: string | null
          steam_review_count?: number | null
          steam_review_percent?: number | null
          steam_review_score?: number | null
          steam_reviews_checked_at?: string | null
          tags?: string[] | null
          updated_at?: string
        }
        Relationships: []
      }
      leaderboard_calculation_locks: {
        Row: {
          expires_at: string
          id: string
          lock_key: string
          locked_at: string
          locked_by: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          id?: string
          lock_key: string
          locked_at?: string
          locked_by: string
        }
        Update: {
          expires_at?: string
          id?: string
          lock_key?: string
          locked_at?: string
          locked_by?: string
        }
        Relationships: []
      }
      leaderboard_snapshots: {
        Row: {
          clean_ranking: number | null
          clean_score: number
          dust_score: number
          id: string
          is_anonymous: boolean
          library_value_cents: number | null
          played_games: number
          previous_clean_ranking: number | null
          previous_ranking: number | null
          rank_change: number | null
          ranking: number | null
          snapshot_date: string
          total_games: number
          unplayed_games: number
          user_id: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          clean_ranking?: number | null
          clean_score: number
          dust_score: number
          id?: string
          is_anonymous?: boolean
          library_value_cents?: number | null
          played_games?: number
          previous_clean_ranking?: number | null
          previous_ranking?: number | null
          rank_change?: number | null
          ranking?: number | null
          snapshot_date?: string
          total_games?: number
          unplayed_games?: number
          user_id: string
          username?: string | null
        }
        Update: {
          clean_ranking?: number | null
          clean_score?: number
          dust_score?: number
          id?: string
          is_anonymous?: boolean
          library_value_cents?: number | null
          played_games?: number
          previous_clean_ranking?: number | null
          previous_ranking?: number | null
          rank_change?: number | null
          ranking?: number | null
          snapshot_date?: string
          total_games?: number
          unplayed_games?: number
          user_id?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leaderboard_snapshots_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leaderboard_snapshots_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "v_public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      library_shelf: {
        Row: {
          id: number
          letter: string
          name: string
          owners: number
          pos: number
          refreshed_at: string
          release_date: string | null
          sealed: number
          section: string
          steam_review_count: number | null
          steam_review_percent: number | null
          steam_review_score: number | null
        }
        ComputedFields: never
        Insert: {
          id: number
          letter: string
          name: string
          owners?: number
          pos: number
          refreshed_at?: string
          release_date?: string | null
          sealed?: number
          section: string
          steam_review_count?: number | null
          steam_review_percent?: number | null
          steam_review_score?: number | null
        }
        Update: {
          id?: number
          letter?: string
          name?: string
          owners?: number
          pos?: number
          refreshed_at?: string
          release_date?: string | null
          sealed?: number
          section?: string
          steam_review_count?: number | null
          steam_review_percent?: number | null
          steam_review_score?: number | null
        }
        Relationships: []
      }
      security_events: {
        Row: {
          actor_user_id: string | null
          event_type: string
          happened_at: string
          id: number
          metadata: Json | null
          target: string | null
        }
        ComputedFields: never
        Insert: {
          actor_user_id?: string | null
          event_type: string
          happened_at?: string
          id?: number
          metadata?: Json | null
          target?: string | null
        }
        Update: {
          actor_user_id?: string | null
          event_type?: string
          happened_at?: string
          id?: number
          metadata?: Json | null
          target?: string | null
        }
        Relationships: []
      }
      steam_app_metadata: {
        Row: {
          appid: number
          header_url: string | null
          icon_url: string | null
          logo_url: string | null
          name: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          appid: number
          header_url?: string | null
          icon_url?: string | null
          logo_url?: string | null
          name?: string | null
          updated_at?: string | null
        }
        Update: {
          appid?: number
          header_url?: string | null
          icon_url?: string | null
          logo_url?: string | null
          name?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      steam_app_queue: {
        Row: {
          app_id: number
          attempts: number | null
          created_at: string | null
          last_attempt: string | null
          name: string | null
          priority: number | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          app_id: number
          attempts?: number | null
          created_at?: string | null
          last_attempt?: string | null
          name?: string | null
          priority?: number | null
          status?: string | null
        }
        Update: {
          app_id?: number
          attempts?: number | null
          created_at?: string | null
          last_attempt?: string | null
          name?: string | null
          priority?: number | null
          status?: string | null
        }
        Relationships: []
      }
      steam_app_sync: {
        Row: {
          id: string
          last_sync: string | null
          processed_apps: number | null
          status: string | null
          total_apps: number | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          last_sync?: string | null
          processed_apps?: number | null
          status?: string | null
          total_apps?: number | null
        }
        Update: {
          id?: string
          last_sync?: string | null
          processed_apps?: number | null
          status?: string | null
          total_apps?: number | null
        }
        Relationships: []
      }
      steam_call_logs: {
        Row: {
          attempts: number
          created_at: string | null
          duration_ms: number
          endpoint: string
          err_code: string | null
          id: number
          status: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts: number
          created_at?: string | null
          duration_ms: number
          endpoint: string
          err_code?: string | null
          id?: number
          status: number
          user_id?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string | null
          duration_ms?: number
          endpoint?: string
          err_code?: string | null
          id?: number
          status?: number
          user_id?: string | null
        }
        Relationships: []
      }
      user_clean_score_breakdowns: {
        Row: {
          backlog_conversion_score: number
          clean_streak_days: number
          diversity_score: number
          id: string
          last_calculated: string
          recency_score: number
          recently_played_count: number
          session_depth_score: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          backlog_conversion_score?: number
          clean_streak_days?: number
          diversity_score?: number
          id?: string
          last_calculated?: string
          recency_score?: number
          recently_played_count?: number
          session_depth_score?: number
          user_id: string
        }
        Update: {
          backlog_conversion_score?: number
          clean_streak_days?: number
          diversity_score?: number
          id?: string
          last_calculated?: string
          recency_score?: number
          recently_played_count?: number
          session_depth_score?: number
          user_id?: string
        }
        Relationships: []
      }
      user_games: {
        Row: {
          acquisition_date: string | null
          created_at: string
          dust_score: number | null
          game_id: number
          hidden: boolean | null
          id: string
          last_played_date: string | null
          notes: string | null
          playtime_minutes: number | null
          removed_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acquisition_date?: string | null
          created_at?: string
          dust_score?: number | null
          game_id: number
          hidden?: boolean | null
          id?: string
          last_played_date?: string | null
          notes?: string | null
          playtime_minutes?: number | null
          removed_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          acquisition_date?: string | null
          created_at?: string
          dust_score?: number | null
          game_id?: number
          hidden?: boolean | null
          id?: string
          last_played_date?: string | null
          notes?: string | null
          playtime_minutes?: number | null
          removed_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_games_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_games_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_games_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "v_public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_genre_stats: {
        Row: {
          color_hex: string
          game_count: number
          genre_name: string
          id: string
          last_calculated: string
          percentage: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          color_hex?: string
          game_count?: number
          genre_name: string
          id?: string
          last_calculated?: string
          percentage?: number
          user_id: string
        }
        Update: {
          color_hex?: string
          game_count?: number
          genre_name?: string
          id?: string
          last_calculated?: string
          percentage?: number
          user_id?: string
        }
        Relationships: []
      }
      user_metrics: {
        Row: {
          average_dust_score: number | null
          calculation_version: number
          clean_score: number
          clean_score_tier: string | null
          clean_streak: number
          id: string
          last_calculated: string
          played_games: number
          recently_played_count: number | null
          total_dust_score: number
          total_games: number
          total_library_value_cents: number | null
          total_playtime_hours: number | null
          unplayed_games: number
          unplayed_value_cents: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          average_dust_score?: number | null
          calculation_version?: number
          clean_score?: number
          clean_score_tier?: string | null
          clean_streak?: number
          id?: string
          last_calculated?: string
          played_games?: number
          recently_played_count?: number | null
          total_dust_score?: number
          total_games?: number
          total_library_value_cents?: number | null
          total_playtime_hours?: number | null
          unplayed_games?: number
          unplayed_value_cents?: number | null
          user_id: string
        }
        Update: {
          average_dust_score?: number | null
          calculation_version?: number
          clean_score?: number
          clean_score_tier?: string | null
          clean_streak?: number
          id?: string
          last_calculated?: string
          played_games?: number
          recently_played_count?: number | null
          total_dust_score?: number
          total_games?: number
          total_library_value_cents?: number | null
          total_playtime_hours?: number | null
          unplayed_games?: number
          unplayed_value_cents?: number | null
          user_id?: string
        }
        Relationships: []
      }
      user_price_refresh_logs: {
        Row: {
          completed_at: string | null
          created_at: string
          error_message: string | null
          games_requested: number
          games_updated: number
          id: string
          refresh_type: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          games_requested?: number
          games_updated?: number
          id?: string
          refresh_type: string
          status: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          games_requested?: number
          games_updated?: number
          id?: string
          refresh_type?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          synced_at: string | null
          synced_from_metadata: boolean | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          synced_at?: string | null
          synced_from_metadata?: boolean | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          synced_at?: string | null
          synced_from_metadata?: boolean | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_user_roles_public_users"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_user_roles_public_users"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "v_public_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_shelf_life: {
        Row: {
          game_id: number
          id: string
          last_calculated: string
          playtime_minutes: number | null
          release_date: string | null
          shelf_life_rank: number
          user_id: string
          years_old: number | null
        }
        ComputedFields: never
        Insert: {
          game_id: number
          id?: string
          last_calculated?: string
          playtime_minutes?: number | null
          release_date?: string | null
          shelf_life_rank: number
          user_id: string
          years_old?: number | null
        }
        Update: {
          game_id?: number
          id?: string
          last_calculated?: string
          playtime_minutes?: number | null
          release_date?: string | null
          shelf_life_rank?: number
          user_id?: string
          years_old?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "user_shelf_life_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      user_spending_metrics: {
        Row: {
          confidence_score: number
          created_at: string
          currency: string
          free_games: number
          games_missing_price_data: number
          games_with_price_data: number
          id: string
          last_calculated: string
          paid_games: number
          total_games: number
          total_saved_cents: number | null
          total_spent_cents: number
          unplayed_games: number
          unplayed_saved_cents: number | null
          unplayed_spent_cents: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number
          created_at?: string
          currency?: string
          free_games?: number
          games_missing_price_data?: number
          games_with_price_data?: number
          id?: string
          last_calculated?: string
          paid_games?: number
          total_games?: number
          total_saved_cents?: number | null
          total_spent_cents?: number
          unplayed_games?: number
          unplayed_saved_cents?: number | null
          unplayed_spent_cents?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          confidence_score?: number
          created_at?: string
          currency?: string
          free_games?: number
          games_missing_price_data?: number
          games_with_price_data?: number
          id?: string
          last_calculated?: string
          paid_games?: number
          total_games?: number
          total_saved_cents?: number | null
          total_spent_cents?: number
          unplayed_games?: number
          unplayed_saved_cents?: number | null
          unplayed_spent_cents?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          background_animation_pack: string
          created_at: string
          id: string
          last_import_at: string | null
          last_sales_check_at: string | null
          last_sync: string | null
          last_username_change: string | null
          leaderboard_opted_out_explicitly: boolean | null
          leaderboard_prompt_shown: boolean | null
          leaderboard_visibility: string
          onboarding_complete: boolean | null
          profile_badge_1: string | null
          profile_badge_2: string | null
          profile_badge_3: string | null
          profile_main_stat: string
          profile_tagline: string | null
          profile_theme: string
          profile_username: string | null
          profile_visibility: string
          public_card: Json | null
          show_library_value_on_leaderboard: boolean
          show_mint_glow: boolean
          steam_avatar: string | null
          steam_created_at: string | null
          steam_id: string
          steam_name: string
          store_show_backlog: boolean
          store_show_playtime: boolean
          store_show_wishlist: boolean
          store_show_worth: boolean
          store_visited_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          background_animation_pack?: string
          created_at?: string
          id: string
          last_import_at?: string | null
          last_sales_check_at?: string | null
          last_sync?: string | null
          last_username_change?: string | null
          leaderboard_opted_out_explicitly?: boolean | null
          leaderboard_prompt_shown?: boolean | null
          leaderboard_visibility?: string
          onboarding_complete?: boolean | null
          profile_badge_1?: string | null
          profile_badge_2?: string | null
          profile_badge_3?: string | null
          profile_main_stat?: string
          profile_tagline?: string | null
          profile_theme?: string
          profile_username?: string | null
          profile_visibility?: string
          public_card?: Json | null
          show_library_value_on_leaderboard?: boolean
          show_mint_glow?: boolean
          steam_avatar?: string | null
          steam_created_at?: string | null
          steam_id: string
          steam_name: string
          store_show_backlog?: boolean
          store_show_playtime?: boolean
          store_show_wishlist?: boolean
          store_show_worth?: boolean
          store_visited_at?: string | null
          updated_at?: string
        }
        Update: {
          background_animation_pack?: string
          created_at?: string
          id?: string
          last_import_at?: string | null
          last_sales_check_at?: string | null
          last_sync?: string | null
          last_username_change?: string | null
          leaderboard_opted_out_explicitly?: boolean | null
          leaderboard_prompt_shown?: boolean | null
          leaderboard_visibility?: string
          onboarding_complete?: boolean | null
          profile_badge_1?: string | null
          profile_badge_2?: string | null
          profile_badge_3?: string | null
          profile_main_stat?: string
          profile_tagline?: string | null
          profile_theme?: string
          profile_username?: string | null
          profile_visibility?: string
          public_card?: Json | null
          show_library_value_on_leaderboard?: boolean
          show_mint_glow?: boolean
          steam_avatar?: string | null
          steam_created_at?: string | null
          steam_id?: string
          steam_name?: string
          store_show_backlog?: boolean
          store_show_playtime?: boolean
          store_show_wishlist?: boolean
          store_show_worth?: boolean
          store_visited_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      leaderboard_entries: {
        Row: {
          clean_ranking: number | null
          clean_score: number | null
          dust_score: number | null
          id: string | null
          is_anonymous: boolean | null
          library_value_cents: number | null
          previous_clean_ranking: number | null
          previous_ranking: number | null
          rank_change: number | null
          ranking: number | null
          snapshot_date: string | null
          user_id: string | null
          username: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      steam_errors_last_24h: {
        Row: {
          endpoint: string | null
          err_code: string | null
          hits: number | null
          status: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      steam_latency_last_24h: {
        Row: {
          avg_ms: number | null
          calls: number | null
          endpoint: string | null
          p50_ms: number | null
          p95_ms: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_public_profiles: {
        Row: {
          background_animation_pack: string | null
          created_at: string | null
          id: string | null
          leaderboard_visibility: string | null
          profile_badge_1: string | null
          profile_badge_2: string | null
          profile_badge_3: string | null
          profile_main_stat: string | null
          profile_tagline: string | null
          profile_theme: string | null
          profile_username: string | null
          profile_visibility: string | null
          public_card: Json | null
          show_mint_glow: boolean | null
          steam_avatar: string | null
          steam_id: string | null
          steam_name: string | null
        }
        ComputedFields: never
        Insert: {
          background_animation_pack?: string | null
          created_at?: string | null
          id?: string | null
          leaderboard_visibility?: never
          profile_badge_1?: string | null
          profile_badge_2?: string | null
          profile_badge_3?: string | null
          profile_main_stat?: string | null
          profile_tagline?: string | null
          profile_theme?: string | null
          profile_username?: string | null
          profile_visibility?: string | null
          public_card?: never
          show_mint_glow?: boolean | null
          steam_avatar?: string | null
          steam_id?: string | null
          steam_name?: string | null
        }
        Update: {
          background_animation_pack?: string | null
          created_at?: string | null
          id?: string | null
          leaderboard_visibility?: never
          profile_badge_1?: string | null
          profile_badge_2?: string | null
          profile_badge_3?: string | null
          profile_main_stat?: string | null
          profile_tagline?: string | null
          profile_theme?: string | null
          profile_username?: string | null
          profile_visibility?: string | null
          public_card?: never
          show_mint_glow?: boolean | null
          steam_avatar?: string | null
          steam_id?: string | null
          steam_name?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      apply_steam_playtime: {
        Args: { p_rows: Json; p_user_id: string }
        Returns: number
      }
      assign_role: {
        Args: {
          target_role: Database["public"]["Enums"]["app_role"]
          target_user_id: string
        }
        Returns: undefined
      }
      calculate_dust_score: {
        Args: {
          acquisition_date: string
          playtime_minutes: number
          release_date: string
        }
        Returns: number
      }
      calculate_enhanced_dust_score: {
        Args: {
          genres?: string[]
          metacritic_score?: number
          playtime_minutes: number
          price_cents?: number
          release_date: string
        }
        Returns: Json
      }
      calculate_user_metrics_with_clean_score: {
        Args: { p_user_id: string }
        Returns: Json
      }
      calculate_user_metrics_with_clean_score_internal: {
        Args: { p_user_id: string }
        Returns: Json
      }
      calculate_user_spending_metrics: {
        Args: { p_user_id: string }
        Returns: Json
      }
      can_user_refresh_prices: { Args: { p_user_id: string }; Returns: Json }
      delete_user_data: { Args: { p_user_id: string }; Returns: undefined }
      get_all_user_roles: {
        Args: Record<PropertyKey, never>
        Returns: {
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }[]
      }
      get_clean_game_price: {
        Args: { p_fallback_price_cents?: number; p_game_id: number }
        Returns: Json
      }
      get_dust_score_breakdown: {
        Args: {
          acquisition_date: string
          game_id: number
          playtime_minutes: number
          release_date: string
        }
        Returns: Json
      }
      get_floor_shelf: {
        Args: Record<PropertyKey, never>
        Returns: {
          genres: string[]
          header_image: string
          id: number
          library_capsule: string
          metacritic_score: number
          name: string
          owners: number
          release_date: string
          sealed: number
          tags: string[]
        }[]
      }
      get_floor_totals: {
        Args: Record<PropertyKey, never>
        Returns: {
          members: number
          sealed: number
          value_cents: number
        }[]
      }
      get_library_books: {
        Args: { p_count: number; p_from: number }
        Returns: {
          id: number
          members: number
          mostly_sealed: boolean
          name: string
          pos: number
          release_date: string
          section: string
          steam_review_count: number
          steam_review_percent: number
          steam_review_score: number
        }[]
      }
      get_library_counts: {
        Args: { p_ids: number[] }
        Returns: {
          id: number
          members: number
          most: string
          pos: number
          section: string
        }[]
      }
      get_library_picks: {
        Args: { p_kind: string; p_section?: string }
        Returns: {
          id: number
          members: number
          mostly_sealed: boolean
          name: string
          pos: number
          release_date: string
          section: string
          steam_review_count: number
          steam_review_percent: number
          steam_review_score: number
        }[]
      }
      get_library_shelves: {
        Args: Record<PropertyKey, never>
        Returns: {
          books: number
          first_pos: number
          letter: string
          refreshed_at: string
          section: string
        }[]
      }
      get_public_dustiest_game: {
        Args: { p_user_id: string }
        Returns: {
          current_dust_score: number
          game_name: string
          header_image: string
        }[]
      }
      get_public_top_genres: {
        Args: { p_user_id: string }
        Returns: {
          genre_name: string
        }[]
      }
      get_public_top_played_game: {
        Args: { p_user_id: string }
        Returns: {
          game_name: string
          playtime_minutes: number
        }[]
      }
      get_public_user_metrics: {
        Args: { p_user_id: string }
        Returns: {
          clean_band: number
          clean_score: number
          clean_score_tier: string
          clean_streak: number
          dust_band: number
          recently_played_count: number
          total_dust_score: number
          total_playtime_hours: number
        }[]
      }
      get_stale_prices_for_refresh: {
        Args: { batch_size?: number }
        Returns: {
          app_id: number
          days_since_check: number
          priority_score: number
          user_request_count: number
        }[]
      }
      get_total_game_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_user_game_dust_breakdown: {
        Args: { p_user_game_id: string }
        Returns: Json
      }
      get_user_library_stats: { Args: { p_user_id: string }; Returns: Json }
      get_visitor_store: { Args: { p_member: string }; Returns: Json }
      has_role: {
        Args: {
          check_role: Database["public"]["Enums"]["app_role"]
          check_user_id: string
        }
        Returns: boolean
      }
      increment: { Args: { value: number }; Returns: number }
      is_admin: { Args: { check_user_id?: string }; Returns: boolean }
      is_current_user_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_current_user_admin_legacy: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_extra_title: { Args: { p_name: string }; Returns: boolean }
      is_not_a_game: {
        Args: { p_name: string; p_tags: string[] }
        Returns: boolean
      }
      is_profile_public: { Args: { check_user_id: string }; Returns: boolean }
      is_software_tags: { Args: { p_tags: string[] }; Returns: boolean }
      library_section: { Args: { p_genres: string[] }; Returns: string }
      library_sort_name: { Args: { p_name: string }; Returns: string }
      list_price_cents: {
        Args: { p_catalog_price_cents: number; p_game_id: number }
        Returns: number
      }
      mark_onboarding_complete: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      prune_old_logs: { Args: Record<PropertyKey, never>; Returns: Json }
      recalculate_all_dust_scores: {
        Args: Record<PropertyKey, never>
        Returns: {
          message: string
          total_count: number
          updated_count: number
        }[]
      }
      recalculate_dust_scores_batch: {
        Args: { p_batch_size?: number; p_start_after_id?: string }
        Returns: {
          complete: boolean
          last_processed_id: string
          updated_count: number
        }[]
      }
      refresh_floor_shelf: { Args: Record<PropertyKey, never>; Returns: number }
      refresh_library_shelf: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      refresh_stale_saved_numbers: {
        Args: { p_limit?: number; p_max_age?: string }
        Returns: number
      }
      refresh_user_dust_breakdowns: {
        Args: { p_user_id: string }
        Returns: Json
      }
      refresh_user_dust_breakdowns_internal: {
        Args: { p_user_id: string }
        Returns: Json
      }
      refresh_user_genre_stats: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      refresh_user_shelf_life: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      rescore_dust_where_changed: {
        Args: { p_limit?: number }
        Returns: number
      }
      revoke_role: {
        Args: {
          target_role: Database["public"]["Enums"]["app_role"]
          target_user_id: string
        }
        Returns: undefined
      }
      save_pick: { Args: { p_game_id: number }; Returns: boolean }
      search_library: {
        Args: { p_query: string }
        Returns: {
          id: number
          members: number
          mostly_sealed: boolean
          name: string
          pos: number
          release_date: string
          section: string
          steam_review_count: number
          steam_review_percent: number
          steam_review_score: number
        }[]
      }
      take_leaderboard_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      track_user_price_request: {
        Args: { p_app_ids: number[] }
        Returns: undefined
      }
      update_leaderboard_clean_rankings: {
        Args: { snapshot_timestamp: string }
        Returns: undefined
      }
      update_leaderboard_dust_rankings: {
        Args: { snapshot_timestamp: string }
        Returns: undefined
      }
      upsert_user_spending_metrics: {
        Args: { p_user_id: string }
        Returns: Json
      }
      upsert_user_spending_metrics_internal: {
        Args: { p_user_id: string }
        Returns: Json
      }
      validate_and_clean_game_price: {
        Args: { price_cents: number }
        Returns: number
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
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
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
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
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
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
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
