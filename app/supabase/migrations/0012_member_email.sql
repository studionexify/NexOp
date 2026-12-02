-- Contact email id for each login (the sign-in name stays the username).
alter table public.members add column if not exists email text;
