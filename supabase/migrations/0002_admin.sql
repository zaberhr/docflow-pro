create or replace function public.set_account_status(target uuid, new_status text) returns void
language plpgsql security definer set search_path = '' as
$$ begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  if target = auth.uid() then raise exception 'You cannot change your own status'; end if;
  update public.profiles set account_status = new_status where id = target;
end $$;
revoke execute on function public.set_account_status(uuid, text) from public, anon;
grant execute on function public.set_account_status(uuid, text) to authenticated;
