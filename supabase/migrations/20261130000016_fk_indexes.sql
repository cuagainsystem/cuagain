-- Phase 9: indexes for foreign keys the Supabase performance advisor flagged.
-- Safe to run more than once. No data or access rules change.
create index if not exists activity_logs_actor_idx on public.activity_logs (actor_id);
create index if not exists claim_events_actor_idx on public.claim_events (actor_id);
create index if not exists claim_evidence_uploaded_by_idx on public.claim_evidence (uploaded_by);
create index if not exists claims_handover_confirmed_by_idx on public.claims (handover_confirmed_by);
create index if not exists claims_reviewer_idx on public.claims (reviewer_id);
create index if not exists community_messages_author_idx on public.community_messages (author_id);
create index if not exists community_messages_removed_by_idx on public.community_messages (removed_by);
create index if not exists conversations_report_idx on public.conversations (report_id);
create index if not exists embedding_usage_user_idx on public.embedding_usage (user_id);
create index if not exists feedback_user_idx on public.feedback (user_id);
create index if not exists item_images_uploaded_by_idx on public.item_images (uploaded_by);
create index if not exists message_requests_report_idx on public.message_requests (report_id);
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists profiles_avatar_idx on public.profiles (avatar_id);
create index if not exists reports_campus_location_idx on public.reports (campus_location);
create index if not exists watchlist_category_idx on public.watchlist (category_id);
