-- Run in the Supabase SQL editor after supabase-schema.sql and account-access-schema.sql.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'website-assets',
    'website-assets',
    true,
    3145728,
    array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "public can read website assets" on storage.objects;
create policy "public can read website assets"
    on storage.objects for select
    to public
    using (bucket_id = 'website-assets');

drop policy if exists "website publishers can upload website assets" on storage.objects;
create policy "website publishers can upload website assets"
    on storage.objects for insert
    to authenticated
    with check (
        bucket_id = 'website-assets'
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.has_permission('website.publish')
    );

drop policy if exists "website publishers can update website assets" on storage.objects;
create policy "website publishers can update website assets"
    on storage.objects for update
    to authenticated
    using (
        bucket_id = 'website-assets'
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.has_permission('website.publish')
    )
    with check (
        bucket_id = 'website-assets'
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.has_permission('website.publish')
    );

drop policy if exists "website publishers can delete website assets" on storage.objects;
create policy "website publishers can delete website assets"
    on storage.objects for delete
    to authenticated
    using (
        bucket_id = 'website-assets'
        and (storage.foldername(name))[1] = auth.uid()::text
        and public.has_permission('website.publish')
    );
