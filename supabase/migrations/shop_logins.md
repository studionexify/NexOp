# Shop logins (applied to the live Supabase project on 2026-12-03)

Migrations applied: `shop_logins`, `shop_log_id`, `shop_portal_biz` (see `supabase_migrations` in the database for the exact SQL).

- `members.shop_id` + role `shop` (must have a shop_id).
- `can_read_kind` / `can_write_kind`: role `shop` reads and writes no records directly.
- `members` read: a shop sees only its own row. `record_history` and Nexder previews: hidden from shops.
- `shop_portal()`: the shop's own record (minus `notes`), our name/GSTIN/address, its own price for designs it has held (no cost, no other shop's price), its activity log.
- `shop_log(ev, visit, note)`: the shop's only write — `retailLog` record (opened / ok / problem).
- Edge function `admin-users` v8: creates `shop` logins (needs a saved shop); a shop login can't be switched to a team role or back.
