-- Run this once in the Supabase SQL Editor to let bosses delete closed tasks.
drop policy if exists "tasks_delete_dismissed_boss_only" on public.tasks;

create policy "tasks_delete_dismissed_boss_only"
on public.tasks for delete to authenticated
using ((select public.is_boss()) and dismissed_at is not null);

grant delete on table public.tasks to authenticated;
