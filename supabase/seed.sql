-- TEST DATA ONLY
-- Every account and name below is invented. No real family data or media.

insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at
)
values
  (
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'parent@example.com',
    '',
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"display_name":"Sample Parent"}',
    now(),
    now()
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'reader@example.com',
    '',
    now(),
    '{"provider":"email","providers":["email"]}',
    '{"display_name":"Sample Reader"}',
    now(),
    now()
  )
on conflict (id) do nothing;

insert into auth.identities (
  id,
  provider_id,
  user_id,
  identity_data,
  provider,
  created_at,
  updated_at
)
values
  (
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000001',
    '{"sub":"00000000-0000-4000-8000-000000000001","email":"parent@example.com"}',
    'email',
    now(),
    now()
  ),
  (
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000002',
    '{"sub":"00000000-0000-4000-8000-000000000002","email":"reader@example.com"}',
    'email',
    now(),
    now()
  )
on conflict (provider_id, provider) do nothing;

insert into public.profiles (user_id, display_name)
select id, btrim(raw_user_meta_data ->> 'display_name')
from auth.users
where id in (
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002'
)
  and nullif(btrim(raw_user_meta_data ->> 'display_name'), '') is not null
on conflict (user_id) do nothing;

insert into public.bookshelves (id, owner_id, child_name)
values
  (
    '00000000-0000-4000-8000-000000000010',
    '00000000-0000-4000-8000-000000000001',
    'Sample Child'
  ),
  (
    '00000000-0000-4000-8000-000000000011',
    '00000000-0000-4000-8000-000000000001',
    'Test Child B'
  ),
  (
    '00000000-0000-4000-8000-000000000013',
    '00000000-0000-4000-8000-000000000001',
    'Test Child C'
  ),
  (
    '00000000-0000-4000-8000-000000000014',
    '00000000-0000-4000-8000-000000000001',
    'Test Child Elsewhere'
  )
on conflict (id) do nothing;

insert into public.children (owner_id, bookshelf_id, name)
select owner_id, id, coalesce(nullif(btrim(child_name), ''), 'Your child')
from public.bookshelves
where id in (
  '00000000-0000-4000-8000-000000000010',
  '00000000-0000-4000-8000-000000000011',
  '00000000-0000-4000-8000-000000000013',
  '00000000-0000-4000-8000-000000000014'
)
on conflict (bookshelf_id) do nothing;

insert into public.bookshelf_members (bookshelf_id, user_id, role, status)
values
  (
    '00000000-0000-4000-8000-000000000010',
    '00000000-0000-4000-8000-000000000001',
    'parent',
    'active'
  ),
  (
    '00000000-0000-4000-8000-000000000010',
    '00000000-0000-4000-8000-000000000002',
    'reader',
    'active'
  ),
  (
    '00000000-0000-4000-8000-000000000011',
    '00000000-0000-4000-8000-000000000001',
    'parent',
    'active'
  ),
  (
    '00000000-0000-4000-8000-000000000011',
    '00000000-0000-4000-8000-000000000002',
    'reader',
    'active'
  ),
  (
    '00000000-0000-4000-8000-000000000013',
    '00000000-0000-4000-8000-000000000001',
    'parent',
    'active'
  ),
  (
    '00000000-0000-4000-8000-000000000013',
    '00000000-0000-4000-8000-000000000002',
    'reader',
    'active'
  ),
  (
    '00000000-0000-4000-8000-000000000014',
    '00000000-0000-4000-8000-000000000001',
    'parent',
    'active'
  )
on conflict (bookshelf_id, user_id) do nothing;

insert into public.stories (id, created_by, story_type, title)
values
  (
    '00000000-0000-4000-8000-000000000020',
    '00000000-0000-4000-8000-000000000002',
    'personal',
    null
  ),
  (
    '00000000-0000-4000-8000-000000000021',
    '00000000-0000-4000-8000-000000000001',
    'personal',
    'Synthetic Private Test Story'
  )
on conflict (id) do nothing;

insert into public.story_bookshelves (story_id, bookshelf_id)
values
  (
    '00000000-0000-4000-8000-000000000020',
    '00000000-0000-4000-8000-000000000010'
  ),
  (
    '00000000-0000-4000-8000-000000000021',
    '00000000-0000-4000-8000-000000000014'
  )
on conflict (story_id, bookshelf_id) do nothing;
