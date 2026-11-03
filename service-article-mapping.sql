-- Apply once in the Supabase SQL editor before deploying service-button assignments.
-- Existing duplicate assignments must be resolved explicitly; no articles are deleted.
create unique index if not exists articles_one_published_service_destination
on public.articles (related_service_url)
where status = 'published' and related_service_url <> '';
