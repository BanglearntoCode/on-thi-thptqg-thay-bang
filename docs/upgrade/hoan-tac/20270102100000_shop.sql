-- Hoàn tác 20270102100000_shop.sql: bỏ phần mua khóa bằng mã QR.
-- Quyền học đã mở qua đơn VẪN GIỮ (nằm ở public.access_rules, không bị đụng tới).
-- Có đơn đã trả thì dừng lại: xuất CSV doanh thu trước, rồi mới bỏ khối kiểm tra này.
do $$
begin
  if exists (select 1 from private.orders where status <> 'pending' and not is_test) then raise exception 'Đã có đơn trả tiền thật. Xuất CSV doanh thu trước khi hoàn tác'; end if;
end $$;

drop function public.shop_catalog(boolean), public.shop_info(), public.order_create(jsonb, boolean), public.order_get(text), public.order_list(), public.order_cancel(text), public.order_share(text),
  public.admin_shop(), public.admin_save_item(text, jsonb), public.admin_save_receiver(text, text, text, text), public.admin_save_shop_info(jsonb, boolean, boolean), public.admin_set_shop(boolean), public.admin_orders(text, text, integer),
  public.admin_attach_payment(text, bigint, text, text), public.admin_close_payment(text, bigint, text), public.admin_open_order(text, integer, text), public.admin_refund_order(text, boolean, text), public.admin_contacted_order(text, text),
  public.admin_revenue(), public.admin_shop_attention();
drop function private.payment_receive(text, bigint, boolean, jsonb, bigint, jsonb, boolean, timestamptz, text), private.open_order(uuid, integer), private.admin_order_view(private.orders), private.order_view(private.orders), private.order_receiver(), private.order_state(private.orders),
  private.shop_checks(), private.shop_log(text, uuid, text, text), private.need_reason(text), private.open_problem(text), private.new_order_code(), private.next_until(timestamptz, text, timestamptz), private.subject_until(uuid, uuid),
  private.item_on_sale(private.shop_items), private.item_choices(private.shop_items), private.item_subjects(private.shop_items), private.end_of_day(date);
drop table private.shop_events, private.payments, private.order_grants, private.order_items, private.orders, private.payment_pings, private.shop_settings, private.shop_items;
