-- Keep the catalog Book title separate from the Reader's optional Story title.
alter table public.stories
  add column book_title text;

comment on column public.stories.book_title is
  'Catalog Book title used as the display fallback for Book Readings.';
